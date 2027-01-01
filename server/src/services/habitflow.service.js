import { CHECK_IN_RESULT } from '../constants/habitflow.js';
import { Habit } from '../models/habit.model.js';
import { HabitCheckIn } from '../models/habit-check-in.model.js';
import { AppError } from '../utils/app-error.js';
import { addDays, buildHabitYear, changeStart, changeWeekdays, isScheduled, yearOf } from '../utils/habit-tracking.js';
import { createOnce, isDuplicateKey } from './spendwise-shared.js';

const invalid = (field, message) => AppError.badRequest('Validation failed', [{ field, message }]);
const max = (...dates) => dates.reduce((latest, date) => (date > latest ? date : latest));

const CHECK_IN_FIELDS = { habitId: 1, date: 1, result: 1, reason: 1 };

/** Closed years cannot be changed, so a habit starts in the current year, or is planned for the next. */
function assertStartDate(startDate, today) {
  const year = yearOf(today);
  if (yearOf(startDate) < year) throw invalid('startDate', `Earlier years are closed. Choose January 1, ${year} or later`);
  if (yearOf(startDate) > year + 1) throw invalid('startDate', `Choose a date before ${year + 2}`);
}

/** True when the habit has a place in that year. A habit planned for next year shows in this one. */
function belongsTo(habit, year, today) {
  if (habit.lastYear !== null && year > habit.lastYear) return false;
  return yearOf(habit.startDate) <= year || (year === yearOf(today) && habit.startDate > today);
}

export class HabitflowService {
  static async findHabit(scope, id) {
    const habit = await Habit.findOne({ ...scope, _id: id });
    if (!habit) throw AppError.notFound('Habit not found');
    return habit;
  }

  /** A habit that can still be changed. */
  static async findActiveHabit(scope, id) {
    const habit = await HabitflowService.findHabit(scope, id);
    if (habit.lastYear !== null) throw AppError.forbidden('This habit has ended. Its history is read-only');
    return habit;
  }

  /** One habit in the current year. Every change returns this, so the client never recalculates. */
  static async describe(habit, today) {
    const year = yearOf(today);
    const checkIns = await HabitCheckIn.find({ habitId: habit._id, date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } }, CHECK_IN_FIELDS).lean();
    return buildHabitYear(habit, checkIns, year, today);
  }

  /** Every habit of one calendar year. A new year needs no setup: it simply has no check-ins yet. */
  static async getYear(scope, requestedYear, today) {
    const currentYear = yearOf(today);
    const year = requestedYear ?? currentYear;
    if (year > currentYear) throw invalid('year', `${year} has not started yet`);

    const [habits, checkIns] = await Promise.all([
      Habit.find(scope).sort({ createdAt: 1, _id: 1 }).lean(),
      HabitCheckIn.find({ ...scope, year }, CHECK_IN_FIELDS).lean()
    ]);
    const byHabit = new Map(habits.map((habit) => [habit._id.toString(), []]));
    for (const checkIn of checkIns) byHabit.get(checkIn.habitId.toString())?.push(checkIn);

    return {
      year,
      currentYear,
      firstYear: Math.min(currentYear, ...habits.map((habit) => yearOf(habit.startDate))),
      canEdit: year === currentYear,
      habits: habits
        .filter((habit) => belongsTo(habit, year, today))
        .map((habit) => buildHabitYear(habit, byHabit.get(habit._id.toString()), year, today))
    };
  }

  static async createHabit(scope, { weekdays, ...values }, today) {
    assertStartDate(values.startDate, today);
    const habit = await createOnce(Habit, scope, { ...values, schedules: changeWeekdays([], weekdays, values.startDate) });
    return HabitflowService.describe(habit, today);
  }

  static async updateHabit(scope, id, { weekdays, startDate, type, ...values }, today) {
    const habit = await HabitflowService.findActiveHabit(scope, id);
    const [first, last] = await Promise.all(
      [1, -1].map((order) => HabitCheckIn.findOne({ habitId: habit._id }, { date: 1 }).sort({ date: order }).lean())
    );

    if (type !== undefined && type !== habit.type) {
      // "Done" and "Did it" would swap meaning on everything recorded so far
      if (first) throw invalid('type', 'The type cannot change once a check-in is recorded');
      habit.type = type;
    }
    if (startDate !== undefined && startDate !== habit.startDate) {
      if (yearOf(habit.startDate) < yearOf(today)) throw invalid('startDate', 'The start date is in a closed year and cannot change');
      assertStartDate(startDate, today);
      if (first && startDate > first.date) throw invalid('startDate', `The first check-in is on ${first.date}, so the start cannot be later`);
      habit.startDate = startDate;
      habit.schedules = changeStart(habit.schedules, startDate);
    }
    if (weekdays !== undefined) {
      // New days apply from now on, and never to a day that is already recorded. A habit without
      // any check-in is still being set up, so there they apply from its start.
      const isNew = !first && yearOf(habit.startDate) >= yearOf(today);
      const from = isNew ? habit.startDate : max(habit.startDate, today, last ? addDays(last.date, 1) : today);
      habit.schedules = changeWeekdays(habit.schedules, weekdays, from);
    }
    habit.set(values);
    await habit.save();
    return HabitflowService.describe(habit, today);
  }

  /**
   * Deletes a habit. With closed years behind it, `history: 'keep'` removes only the current year
   * and leaves those years readable; `'delete'` removes everything.
   */
  static async deleteHabit(scope, id, history, today) {
    const habit = await HabitflowService.findHabit(scope, id);
    const year = yearOf(today);
    if (history === 'keep' && habit.lastYear !== null) throw AppError.badRequest('This habit has already ended');

    if (history === 'keep' && yearOf(habit.startDate) < year) {
      habit.lastYear = year - 1;
      await habit.save();
      await HabitCheckIn.deleteMany({ habitId: habit._id, year });
      return { id, isHistoryKept: true };
    }
    // Check-ins first: if the second step fails the habit is still there and can be deleted again
    await HabitCheckIn.deleteMany({ habitId: habit._id });
    await Habit.deleteOne({ ...scope, _id: habit._id });
    return { id, isHistoryKept: false };
  }

  // --- Check-ins ---

  static async findHabitForDay(scope, id, date, today) {
    const habit = await HabitflowService.findActiveHabit(scope, id);
    if (yearOf(date) < yearOf(today)) throw AppError.forbidden(`${yearOf(date)} has ended, so its check-ins can no longer be changed`);
    return habit;
  }

  /** Records a day, or corrects it. Saving the same date again updates its one check-in. */
  static async saveCheckIn(scope, id, date, { result, reason }, today) {
    const habit = await HabitflowService.findHabitForDay(scope, id, date, today);
    if (date > today) throw invalid('date', 'This day has not come yet');
    if (date < habit.startDate) throw invalid('date', `This habit starts on ${habit.startDate}`);
    if (!isScheduled(habit, date)) throw invalid('date', 'This habit is not scheduled on that day');

    const key = { habitId: habit._id, date };
    const change = {
      $set: { result, reason: result === CHECK_IN_RESULT.UNSUCCESSFUL ? reason : '' },
      $setOnInsert: { ...scope, year: yearOf(date) }
    };
    const save = () => HabitCheckIn.updateOne(key, change, { upsert: true, runValidators: true });
    try {
      await save();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      await save(); // two first saves at the same moment: the other one created it
    }
    return HabitflowService.describe(habit, today);
  }

  /** Takes a check-in back. The day is unrecorded again. */
  static async clearCheckIn(scope, id, date, today) {
    const habit = await HabitflowService.findHabitForDay(scope, id, date, today);
    await HabitCheckIn.deleteOne({ habitId: habit._id, date });
    return HabitflowService.describe(habit, today);
  }
}
