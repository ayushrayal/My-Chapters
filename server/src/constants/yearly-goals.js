/** Levels below a Main Goal. A Mini-task is the last one and can never contain anything. */
export const GOAL_ITEM_LEVEL = Object.freeze({
  TASK: 'TASK',
  SUBTASK: 'SUBTASK',
  MINI_TASK: 'MINI_TASK'
});

export const GOAL_ITEM_LEVEL_VALUES = Object.freeze(Object.values(GOAL_ITEM_LEVEL));

/** The only level each item may contain. Mini-tasks are missing on purpose. */
export const CHILD_LEVEL = Object.freeze({
  [GOAL_ITEM_LEVEL.TASK]: GOAL_ITEM_LEVEL.SUBTASK,
  [GOAL_ITEM_LEVEL.SUBTASK]: GOAL_ITEM_LEVEL.MINI_TASK
});

export const GOAL_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE', // unfinished, no target date
  PENDING: 'PENDING', // unfinished, target date is today or later
  INCOMPLETE: 'INCOMPLETE', // unfinished, target date has passed or the year has ended
  COMPLETED: 'COMPLETED'
});

// After a year ends, work finished in that year can still be recorded up to this day of January
export const COMPLETION_GRACE_DAYS = 3;

export const MIN_GOAL_YEAR = 2000;
export const MAX_GOAL_YEAR = 2100;
