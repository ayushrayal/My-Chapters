import { CHILD_LEVEL, GOAL_ITEM_LEVEL } from '../constants/yearly-goals.js';
import { YearlyGoal } from '../models/yearly-goal.model.js';
import { YearlyGoalItem } from '../models/yearly-goal-item.model.js';
import { AppError } from '../utils/app-error.js';
import { buildGoalTree, getYearAccess, summarizeYear, yearOf } from '../utils/goal-progress.js';
import { createOnce } from './spendwise-shared.js';

const invalid = (field, message) => AppError.badRequest('Validation failed', [{ field, message }]);

function assertCanEdit(year, today) {
  if (!getYearAccess(year, today).canEdit) {
    throw AppError.forbidden(`${year} has ended, so its goals and tasks can no longer be changed`);
  }
}

function assertInYear(date, year, field, label) {
  if (date && yearOf(date) !== year) throw invalid(field, `${label} must be in ${year}`);
}

const CLEAR_COMPLETION = { $set: { completedDate: null, completedTime: null } };

export class YearlyGoalsService {
  static async findGoal(scope, id) {
    const goal = await YearlyGoal.findOne({ ...scope, _id: id });
    if (!goal) throw AppError.notFound('Goal not found');
    return goal;
  }

  static async findItem(scope, id) {
    const item = await YearlyGoalItem.findOne({ ...scope, _id: id });
    if (!item) throw AppError.notFound('Task not found');
    return item;
  }

  /** The goal with its whole tree. Every change returns this, so progress is never guessed by the client. */
  static async getGoal(scope, id, today) {
    const [goal, items] = await Promise.all([
      YearlyGoalsService.findGoal(scope, id),
      YearlyGoalItem.find({ ...scope, goalId: id }).sort({ createdAt: 1, _id: 1 }).lean()
    ]);
    return buildGoalTree(goal, items, today);
  }

  /** Years that can be opened: every year with goals, and always the current one. Newest first. */
  static async listYears(scope, today) {
    const currentYear = yearOf(today);
    const years = new Set(await YearlyGoal.distinct('year', scope));
    years.add(currentYear);
    return { currentYear, years: [...years].filter((year) => year <= currentYear).sort((a, b) => b - a) };
  }

  /** One year's workspace. A year needs no setup: with no goals saved for it, it is simply empty. */
  static async getWorkspace(scope, requestedYear, today) {
    const year = requestedYear ?? yearOf(today);
    const access = getYearAccess(year, today);
    if (!access.hasStarted) throw invalid('year', `${year} has not started yet`);

    const [goals, items] = await Promise.all([
      YearlyGoal.find({ ...scope, year }).sort({ createdAt: 1, _id: 1 }).lean(),
      YearlyGoalItem.find({ ...scope, year }).sort({ createdAt: 1, _id: 1 }).lean()
    ]);
    const itemsByGoal = new Map(goals.map((goal) => [goal._id.toString(), []]));
    for (const item of items) itemsByGoal.get(item.goalId.toString())?.push(item);
    const trees = goals.map((goal) => buildGoalTree(goal, itemsByGoal.get(goal._id.toString()), today));

    return {
      year,
      currentYear: access.currentYear,
      canEdit: access.canEdit,
      canComplete: access.canComplete,
      completionDeadline: access.completionDeadline,
      overview: summarizeYear(trees),
      goals: trees
    };
  }

  // --- Goals ---

  /** Goals can only be added to the current year. */
  static async createGoal(scope, values, today) {
    const year = yearOf(today);
    assertInYear(values.targetDate, year, 'targetDate', 'Target date');
    const goal = await createOnce(YearlyGoal, scope, { ...values, year });
    return YearlyGoalsService.getGoal(scope, goal._id, today);
  }

  static async updateGoal(scope, id, values, today) {
    const goal = await YearlyGoalsService.findGoal(scope, id);
    assertCanEdit(goal.year, today);
    assertInYear(values.targetDate, goal.year, 'targetDate', 'Target date');
    goal.set(values);
    await goal.save();
    return YearlyGoalsService.getGoal(scope, id, today);
  }

  static async deleteGoal(scope, id, today) {
    const goal = await YearlyGoalsService.findGoal(scope, id);
    assertCanEdit(goal.year, today);
    // Items first: if the second step fails the goal is still there and can be deleted again
    const { deletedCount } = await YearlyGoalItem.deleteMany({ ...scope, goalId: goal._id });
    await YearlyGoal.deleteOne({ ...scope, _id: goal._id });
    return { id, deletedItems: deletedCount };
  }

  /** Optional, and only for a goal that has been achieved. An empty text removes it. */
  static async saveReflection(scope, id, reflection, today) {
    const goal = await YearlyGoalsService.findGoal(scope, id);
    assertCanEdit(goal.year, today);
    const tree = await YearlyGoalsService.getGoal(scope, id, today);
    if (reflection && !tree.isCompleted) throw AppError.badRequest('A reflection can be added once the goal is completed');
    goal.reflection = reflection;
    await goal.save();
    return { ...tree, reflection: goal.reflection };
  }

  // --- Tasks, Subtasks and Mini-tasks ---

  static async addTask(scope, goalId, values, today) {
    const goal = await YearlyGoalsService.findGoal(scope, goalId);
    assertCanEdit(goal.year, today);
    assertInYear(values.targetDate, goal.year, 'targetDate', 'Target date');
    await createOnce(YearlyGoalItem, scope, {
      ...values,
      year: goal.year,
      goalId: goal._id,
      parentId: null,
      level: GOAL_ITEM_LEVEL.TASK
    });
    return YearlyGoalsService.getGoal(scope, goal._id, today);
  }

  /** Adds a Subtask to a Task, or a Mini-task to a Subtask. The parent decides which. */
  static async addChild(scope, parentId, values, today) {
    const parent = await YearlyGoalsService.findItem(scope, parentId);
    assertCanEdit(parent.year, today);
    const level = CHILD_LEVEL[parent.level];
    if (!level) throw AppError.badRequest('A mini-task cannot contain other items');
    assertInYear(values.targetDate, parent.year, 'targetDate', 'Target date');
    await createOnce(YearlyGoalItem, scope, {
      ...values,
      year: parent.year,
      goalId: parent.goalId,
      parentId: parent._id,
      level
    });
    // From now on the parent is completed by its children, not by a mark of its own
    await YearlyGoalItem.updateOne({ ...scope, _id: parent._id }, CLEAR_COMPLETION);
    return YearlyGoalsService.getGoal(scope, parent.goalId, today);
  }

  static async updateItem(scope, id, values, today) {
    const item = await YearlyGoalsService.findItem(scope, id);
    assertCanEdit(item.year, today);
    assertInYear(values.targetDate, item.year, 'targetDate', 'Target date');
    item.set(values);
    await item.save();
    return YearlyGoalsService.getGoal(scope, item.goalId, today);
  }

  /** Deletes an item with everything inside it. */
  static async deleteItem(scope, id, today) {
    const item = await YearlyGoalsService.findItem(scope, id);
    assertCanEdit(item.year, today);
    const childIds = await YearlyGoalItem.distinct('_id', { ...scope, parentId: item._id });
    // Deepest first, so a failure part-way leaves a tree that can be deleted again
    await YearlyGoalItem.deleteMany({ ...scope, parentId: { $in: childIds } });
    await YearlyGoalItem.deleteMany({ ...scope, parentId: item._id });
    await YearlyGoalItem.deleteOne({ ...scope, _id: item._id });
    // If this was the last child, the parent starts again as an ordinary unfinished item
    if (item.parentId) await YearlyGoalItem.updateOne({ ...scope, _id: item.parentId }, CLEAR_COMPLETION);
    return YearlyGoalsService.getGoal(scope, item.goalId, today);
  }

  static async assertNoChildren(scope, item) {
    if (await YearlyGoalItem.exists({ ...scope, parentId: item._id })) {
      throw AppError.badRequest('This is completed automatically once everything inside it is done');
    }
  }

  /** Marks an item without children complete, on the day and at the time it was really finished. */
  static async completeItem(scope, id, { date, time }, today) {
    const item = await YearlyGoalsService.findItem(scope, id);
    if (!getYearAccess(item.year, today).canComplete) {
      throw AppError.forbidden(`${item.year} has ended, so its goals and tasks can no longer be changed`);
    }
    assertInYear(date, item.year, 'date', 'Completion date');
    if (date > today) throw invalid('date', 'Completion date cannot be in the future');
    await YearlyGoalsService.assertNoChildren(scope, item);

    const saved = await YearlyGoalItem.updateOne(
      { ...scope, _id: item._id, completedDate: null },
      { $set: { completedDate: date, completedTime: time } },
      { runValidators: true }
    );
    // Repeating the same save is harmless; a different date must not silently replace the first
    if (saved.matchedCount === 0) {
      const current = await YearlyGoalsService.findItem(scope, id);
      if (current.completedDate !== date || current.completedTime !== time) {
        throw AppError.conflict('This is already completed. Reopen it to change the date.');
      }
    }
    return YearlyGoalsService.getGoal(scope, item.goalId, today);
  }

  /** Removes the completion. Everything above it is recalculated and reopened with it. */
  static async reopenItem(scope, id, today) {
    const item = await YearlyGoalsService.findItem(scope, id);
    assertCanEdit(item.year, today);
    await YearlyGoalsService.assertNoChildren(scope, item);
    await YearlyGoalItem.updateOne({ ...scope, _id: item._id }, CLEAR_COMPLETION);
    return YearlyGoalsService.getGoal(scope, item.goalId, today);
  }
}
