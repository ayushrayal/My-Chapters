import { formatDisplayDate, getLocalDateString, parseLocalDate } from '../../../utils/date-utils.js';
import { formatTime, monthRange, plural } from '../../spendwise/utils/format.js';

/** What each level is called, and what can be added inside it. A goal has no `level` of its own. */
const LEVELS = {
  GOAL: { name: 'goal', child: 'task' },
  TASK: { name: 'task', child: 'subtask' },
  SUBTASK: { name: 'subtask', child: 'mini-task' },
  MINI_TASK: { name: 'mini-task', child: null }
};
export const levelOf = (node) => LEVELS[node.level || 'GOAL'];

/** Whole percent. 100 is shown only when everything is done, and 0 only when nothing is. */
export function formatPercent({ progress, isCompleted = progress === 100 }) {
  if (isCompleted) return '100%';
  if (progress <= 0) return '0%';
  return `${Math.min(99, Math.max(1, Math.round(progress)))}%`;
}

export const formatShort = (date) => formatDisplayDate(date, { month: 'short', day: 'numeric' });

const daysBetween = (from, to) => Math.round((parseLocalDate(to) - parseLocalDate(from)) / 86400000);

/** The date line under a title: when it was done, or when it is due. Null without any date. */
export function describeDates(node, today) {
  if (node.isCompleted) return { tone: 'done', text: `Done ${formatShort(node.completedDate)}, ${formatTime(node.completedTime)}` };
  if (!node.targetDate) return null;
  const days = daysBetween(today, node.targetDate);
  if (days < 0) return { tone: 'late', text: `Was due ${formatShort(node.targetDate)}` };
  if (days === 0) return { tone: 'soon', text: 'Due today' };
  if (days <= 7) return { tone: 'soon', text: `Due ${formatShort(node.targetDate)}, in ${plural(days, 'day')}` };
  return { tone: 'later', text: `Due ${formatShort(node.targetDate)}` };
}

export const countInside = (node) => node.children.reduce((sum, child) => sum + 1 + countInside(child), 0);

/** The goal or item that directly contains `id`. */
export function findParent(node, id) {
  if (node.children.some((child) => child.id === id)) return node;
  for (const child of node.children) {
    const parent = findParent(child, id);
    if (parent) return parent;
  }
  return null;
}

/** Ids of everything that can be expanded. */
export const expandableIds = (nodes) =>
  nodes.flatMap((node) => (node.children.length > 0 ? [node.id, ...expandableIds(node.children)] : []));

// --- Filters ---

export const NO_FILTERS = { goals: 'ALL', tasks: 'ALL', dates: 'ANY', basis: 'CREATED', from: '', to: '' };

const TASK_STATUSES = {
  ACTIVE: ['ACTIVE', 'PENDING'],
  COMPLETED: ['COMPLETED'],
  INCOMPLETE: ['INCOMPLETE']
};

/** The dates a filter covers, or null when it does not limit anything. */
function resolveRange({ dates, basis, from, to }, today) {
  if (dates === 'ANY' || (dates === 'CUSTOM' && !from && !to)) return null;
  if (dates === 'CUSTOM') return { basis, from: from || '0000', to: to || '9999' };
  const { startDate, endDate } = monthRange(today.slice(0, 7));
  return { basis: dates === 'CREATED_MONTH' ? 'CREATED' : 'COMPLETED', from: startDate, to: endDate };
}

/** True when the filters look inside goals, so matching items have to be shown expanded. */
export const isNarrowed = (filters, today) => filters.tasks !== 'ALL' || resolveRange(filters, today) !== null;

/**
 * Applies the filters to the year's goals.
 * A task filter or a date finds Tasks, Subtasks and Mini-tasks, and keeps the levels above each
 * match so it is clear where it belongs. What to show inside a goal or item is in
 * `visibleChildren`; `children` stays complete, because it decides how the item behaves.
 */
export function filterGoals(goals, filters, today) {
  const range = resolveRange(filters, today);
  const isInRange = (node) => {
    if (!range) return true;
    const day = range.basis === 'CREATED' ? getLocalDateString(new Date(node.createdAt)) : node.completedDate;
    return Boolean(day) && day >= range.from && day <= range.to;
  };
  const statuses = TASK_STATUSES[filters.tasks];

  const narrow = (node) => {
    const isMatch = isInRange(node) && (!statuses || (Boolean(node.level) && statuses.includes(node.status)));
    const visibleChildren = node.children.map(narrow).filter(Boolean);
    return isMatch || visibleChildren.length > 0 ? { ...node, visibleChildren } : null;
  };

  // An overdue goal is still being worked on, so it stays with the active ones
  const matching = goals.filter((goal) => filters.goals === 'ALL' || goal.isCompleted === (filters.goals === 'COMPLETED'));
  return isNarrowed(filters, today) ? matching.map(narrow).filter(Boolean) : matching;
}
