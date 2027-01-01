import { CHECK_IN_RESULT, DAY_STATE } from '../constants/habitflow.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const toTime = (date) => Date.parse(`${date}T00:00:00Z`);
const toDate = (time) => new Date(time).toISOString().slice(0, 10);

/** The year of a YYYY-MM-DD date. */
export const yearOf = (date) => Number(date.slice(0, 4));
export const addDays = (date, count) => toDate(toTime(date) + count * DAY_MS);
/** ISO weekday of a YYYY-MM-DD date: 1 is Monday, 7 is Sunday. */
export const weekdayOf = (date) => new Date(toTime(date)).getUTCDay() || 7;

/** Every date of a calendar year, in order. */
export function datesOfYear(year) {
  const dates = [];
  for (let time = Date.UTC(year, 0, 1); new Date(time).getUTCFullYear() === year; time += DAY_MS) dates.push(toDate(time));
  return dates;
}

/** The weekdays that applied on a date, or null before the habit started. */
function weekdaysOn(schedules, date) {
  return schedules.findLast((entry) => entry.from <= date)?.weekdays ?? null;
}

export function isScheduled(habit, date) {
  return Boolean(weekdaysOn(habit.schedules, date)?.includes(weekdayOf(date)));
}

/**
 * The schedule history after the weekdays change. Days before `from` keep what they had.
 * @returns {{ from: string, weekdays: number[] }[]}
 */
export function changeWeekdays(schedules, weekdays, from) {
  const kept = schedules.filter((entry) => entry.from < from).map((entry) => ({ from: entry.from, weekdays: [...entry.weekdays] }));
  const days = [...weekdays].sort((a, b) => a - b);
  return String(kept.at(-1)?.weekdays) === String(days) ? kept : [...kept, { from, weekdays: days }];
}

/** The schedule history after the start date changes: it always begins on the start date. */
export function changeStart(schedules, startDate) {
  const first = schedules.findLast((entry) => entry.from <= startDate) ?? schedules[0];
  const later = schedules.filter((entry) => entry !== first && entry.from > startDate);
  return [first, ...later].map((entry, index) => ({ from: index === 0 ? startDate : entry.from, weekdays: [...entry.weekdays] }));
}

function resolveDay(habit, date, checkIn, today) {
  if (checkIn) return checkIn.result === CHECK_IN_RESULT.SUCCESSFUL ? DAY_STATE.SUCCESSFUL : DAY_STATE.UNSUCCESSFUL;
  if (date < habit.startDate) return DAY_STATE.NOT_TRACKED;
  if (!isScheduled(habit, date)) return DAY_STATE.NOT_SCHEDULED;
  if (date === today) return DAY_STATE.PENDING;
  return date < today ? DAY_STATE.UNRECORDED : DAY_STATE.UPCOMING;
}

/** Share of recorded days that were successful, 0 to 100. Null without any recorded day. */
const successRate = ({ successful, unsuccessful }) =>
  successful + unsuccessful === 0 ? null : (successful / (successful + unsuccessful)) * 100;

/**
 * One habit in one calendar year: the state of every day, and everything counted from it.
 *
 * Streaks run over scheduled days only. A non-scheduled day is skipped. An unsuccessful day ends a
 * streak, and so does a day that is over without a check-in, until that check-in is added. Today
 * does not end one while it is still open. Nothing from another year is ever included.
 * @param {object} habit
 * @param {object[]} checkIns - this habit's check-ins of that year
 * @param {number} year
 * @param {string} today - YYYY-MM-DD on the user's calendar
 */
export function buildHabitYear(habit, checkIns, year, today) {
  const byDate = new Map(checkIns.map((checkIn) => [checkIn.date, checkIn]));
  const months = Array.from({ length: 12 }, () => ({ successful: 0, unsuccessful: 0, unrecorded: 0 }));
  const reasons = {};
  let days = '';
  let currentStreak = 0;
  let longestStreak = 0;

  for (const date of datesOfYear(year)) {
    const checkIn = byDate.get(date);
    const state = resolveDay(habit, date, checkIn, today);
    const month = months[Number(date.slice(5, 7)) - 1];
    days += state;
    if (checkIn?.reason) reasons[date] = checkIn.reason;

    if (state === DAY_STATE.SUCCESSFUL) {
      month.successful += 1;
      currentStreak += 1;
      longestStreak = Math.max(longestStreak, currentStreak);
    } else if (state === DAY_STATE.UNSUCCESSFUL) {
      month.unsuccessful += 1;
      currentStreak = 0;
    } else if (state === DAY_STATE.UNRECORDED) {
      month.unrecorded += 1;
      currentStreak = 0;
    }
  }

  const sum = (key) => months.reduce((total, month) => total + month[key], 0);
  const totals = { successful: sum('successful'), unsuccessful: sum('unsuccessful'), unrecorded: sum('unrecorded') };
  return {
    id: habit._id.toString(),
    name: habit.name,
    description: habit.description || '',
    type: habit.type,
    startDate: habit.startDate,
    weekdays: [...habit.schedules.at(-1).weekdays],
    lastYear: habit.lastYear ?? null,
    year,
    days,
    reasons,
    stats: { ...totals, successRate: successRate(totals), currentStreak, longestStreak },
    months: months.map((month, index) => ({ month: index + 1, ...month, successRate: successRate(month) }))
  };
}
