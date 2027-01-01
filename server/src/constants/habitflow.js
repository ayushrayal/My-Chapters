export const HABIT_TYPE = Object.freeze({
  BUILD: 'BUILD', // a habit to develop: done is a success
  QUIT: 'QUIT' // a habit to stop: avoiding it is a success
});

export const HABIT_TYPE_VALUES = Object.freeze(Object.values(HABIT_TYPE));

/** Stored the same way for both types. The wording (Done, Avoided, ...) belongs to the client. */
export const CHECK_IN_RESULT = Object.freeze({
  SUCCESSFUL: 'SUCCESSFUL',
  UNSUCCESSFUL: 'UNSUCCESSFUL'
});

export const CHECK_IN_RESULT_VALUES = Object.freeze(Object.values(CHECK_IN_RESULT));

/** What one day of a habit's year is. A whole year is sent as one string with a letter per day. */
export const DAY_STATE = Object.freeze({
  SUCCESSFUL: 'S',
  UNSUCCESSFUL: 'F',
  UNRECORDED: 'U', // scheduled, already over, nothing recorded. Never a failure.
  PENDING: 'P', // scheduled today, nothing recorded yet
  UPCOMING: 'C', // scheduled, still to come
  NOT_SCHEDULED: 'N',
  NOT_TRACKED: 'X' // before the habit started
});

/** ISO weekdays: 1 is Monday, 7 is Sunday. */
export const EVERY_DAY = Object.freeze([1, 2, 3, 4, 5, 6, 7]);

export const MIN_HABIT_YEAR = 2000;
export const MAX_HABIT_YEAR = 2100;
