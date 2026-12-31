import { COMPLETION_GRACE_DAYS, GOAL_STATUS } from '../constants/yearly-goals.js';

/** The year of a YYYY-MM-DD date. */
export const yearOf = (date) => Number(date.slice(0, 4));

/**
 * What can still be done in a year's workspace on a given day.
 * - The current year is fully editable.
 * - For the first days of January, work finished last year can still be marked complete.
 * - Everything else is read-only.
 * @param {number} year
 * @param {string} today - YYYY-MM-DD on the user's calendar
 */
export function getYearAccess(year, today) {
  const currentYear = yearOf(today);
  const lastGraceDay = `${year + 1}-01-${String(COMPLETION_GRACE_DAYS).padStart(2, '0')}`;
  const canEdit = year === currentYear;
  const isInGrace = year === currentYear - 1 && today <= lastGraceDay;
  return {
    year,
    currentYear,
    hasStarted: year <= currentYear,
    canEdit,
    canComplete: canEdit || isInGrace,
    completionDeadline: isInGrace ? lastGraceDay : null
  };
}

/**
 * Active: no target date. Pending: due today or later. Incomplete: the target date has passed, or
 * the year ended before it was finished.
 */
export function resolveStatus({ isCompleted, targetDate, year }, today) {
  if (isCompleted) return GOAL_STATUS.COMPLETED;
  if (year < yearOf(today)) return GOAL_STATUS.INCOMPLETE;
  if (!targetDate) return GOAL_STATUS.ACTIVE;
  return targetDate < today ? GOAL_STATUS.INCOMPLETE : GOAL_STATUS.PENDING;
}

const average = (nodes) => nodes.reduce((sum, node) => sum + node.progress, 0) / nodes.length;
const completedAt = (node) => `${node.completedDate}T${node.completedTime}`;

/**
 * Progress of something that has children: each direct child is worth an equal share, whatever is
 * inside it. Completion is decided by the children themselves, never by comparing a sum of
 * fractions with 100. It is completed at the moment its last child was.
 */
function fromChildren(children) {
  const isCompleted = children.every((child) => child.isCompleted);
  const last = isCompleted
    ? children.reduce((latest, child) => (completedAt(child) > completedAt(latest) ? child : latest))
    : null;
  return {
    isCompleted,
    progress: isCompleted ? 100 : average(children),
    completedDate: last?.completedDate ?? null,
    completedTime: last?.completedTime ?? null
  };
}

function fromSelf(item) {
  const isCompleted = Boolean(item.completedDate);
  return {
    isCompleted,
    progress: isCompleted ? 100 : 0,
    completedDate: item.completedDate ?? null,
    completedTime: item.completedTime ?? null
  };
}

const describe = (record) => ({
  id: record._id.toString(),
  title: record.title,
  description: record.description || '',
  targetDate: record.targetDate || null,
  createdAt: record.createdAt
});

/**
 * Turns a goal and its flat list of items into the full tree with progress at every level.
 * @param {object} goal
 * @param {object[]} items - every item of this goal, in display order
 * @param {string} today - YYYY-MM-DD
 */
export function buildGoalTree(goal, items, today) {
  const byParent = new Map();
  for (const item of items) {
    const key = item.parentId ? item.parentId.toString() : null;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(item);
  }

  const buildItem = (item) => {
    const children = (byParent.get(item._id.toString()) || []).map(buildItem);
    const result = children.length > 0 ? fromChildren(children) : fromSelf(item);
    return {
      ...describe(item),
      level: item.level,
      ...result,
      status: resolveStatus({ ...result, targetDate: item.targetDate, year: goal.year }, today),
      children
    };
  };

  const tasks = (byParent.get(null) || []).map(buildItem);
  // A goal with nothing in it has not been achieved
  const result = tasks.length > 0 ? fromChildren(tasks) : fromSelf({});
  return {
    ...describe(goal),
    year: goal.year,
    reflection: goal.reflection || '',
    ...result,
    status: resolveStatus({ ...result, targetDate: goal.targetDate, year: goal.year }, today),
    children: tasks
  };
}

/** The year at a glance. Overall progress gives every Main Goal an equal share. */
export function summarizeYear(goals) {
  const tasks = goals.flatMap((goal) => goal.children);
  const completedGoals = goals.filter((goal) => goal.isCompleted).length;
  return {
    totalGoals: goals.length,
    completedGoals,
    activeGoals: goals.length - completedGoals,
    totalTasks: tasks.length,
    completedTasks: tasks.filter((task) => task.isCompleted).length,
    progress: goals.length === 0 ? 0 : completedGoals === goals.length ? 100 : average(goals)
  };
}
