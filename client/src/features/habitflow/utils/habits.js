import { formatDisplayDate, padZero } from '../../../utils/date-utils.js';

/** A habit's year arrives as one string with a letter per day, starting on January 1. */
export const DAY = {
  SUCCESSFUL: 'S',
  UNSUCCESSFUL: 'F',
  UNRECORDED: 'U', // over, without a check-in. Never a failure.
  PENDING: 'P', // today, still open
  UPCOMING: 'C',
  NOT_SCHEDULED: 'N',
  NOT_TRACKED: 'X' // before the start date
};

/** Everything that is worded differently for habits to build and habits to quit. */
export const HABIT_TYPES = {
  BUILD: {
    label: 'Build',
    hint: 'Something I want to do',
    results: { SUCCESSFUL: 'Done', UNSUCCESSFUL: 'Not Done' },
    totals: { successful: 'Days done', unsuccessful: 'Days not done' },
    question: "Why didn't you do it?",
    namePlaceholder: 'Daily Walking'
  },
  QUIT: {
    label: 'Quit',
    hint: 'Something I want to stop',
    results: { SUCCESSFUL: 'Avoided', UNSUCCESSFUL: 'Did It' },
    totals: { successful: 'Days avoided', unsuccessful: 'Days I did it' },
    question: 'Why did you do it?',
    namePlaceholder: 'Avoid Smoking'
  }
};

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const DAY_MS = 24 * 60 * 60 * 1000;
const toTime = (date) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));

export const yearOf = (date) => Number(date.slice(0, 4));
/** Position of a date in its year: 0 is January 1. */
export const dayIndex = (date) => Math.round((toTime(date) - Date.UTC(yearOf(date), 0, 1)) / DAY_MS);
export const dateAt = (year, index) => new Date(Date.UTC(year, 0, 1 + index)).toISOString().slice(0, 10);

/** What a date is for a habit. `date` must be in the year the habit was loaded for. */
export const stateOn = (habit, date) => habit.days[dayIndex(date)];

export const isRecorded = (state) => state === DAY.SUCCESSFUL || state === DAY.UNSUCCESSFUL;
/** True for a day that can still get its one check-in: scheduled, arrived, and without one so far. */
export const needsCheckIn = (state) => state === DAY.PENDING || state === DAY.UNRECORDED;

/** A day's state in words, in the language of the habit's type. */
export function describeState(type, state) {
  const { results } = HABIT_TYPES[type];
  return {
    [DAY.SUCCESSFUL]: results.SUCCESSFUL,
    [DAY.UNSUCCESSFUL]: results.UNSUCCESSFUL,
    [DAY.UNRECORDED]: 'Unrecorded',
    [DAY.PENDING]: 'Open today',
    [DAY.UPCOMING]: 'Still to come',
    [DAY.NOT_SCHEDULED]: 'Not scheduled',
    [DAY.NOT_TRACKED]: 'Before the start date'
  }[state];
}

/** [1, 3, 5] -> "Mon, Wed, Fri" */
export const describeWeekdays = (weekdays) =>
  weekdays.length === 7 ? 'Every day' : weekdays.map((day) => WEEKDAYS[day - 1].slice(0, 3)).join(', ');

/** Whole percent. 100 is shown only when every recorded day was successful, and 0 only when none was. */
export function formatRate(rate) {
  if (rate === null) return '–';
  if (rate === 0 || rate === 100) return `${rate}%`;
  return `${Math.min(99, Math.max(1, Math.round(rate)))}%`;
}

/** Dates of this year on which some habit has no check-in, newest first. */
export function unrecordedDates(habits, year) {
  const indexes = new Set();
  for (const { days } of habits) {
    for (let index = days.indexOf(DAY.UNRECORDED); index !== -1; index = days.indexOf(DAY.UNRECORDED, index + 1)) indexes.add(index);
  }
  return [...indexes].sort((a, b) => b - a).map((index) => dateAt(year, index));
}

/** Dates of a habit's year with a saved check-in, newest first. */
export const recordedDates = ({ days, year }) =>
  [...days].flatMap((state, index) => (isRecorded(state) ? [dateAt(year, index)] : [])).reverse();

/** The date of a habit's first check-in this year, or null. */
export function firstRecorded(habit) {
  const index = habit.days.search(/[SF]/);
  return index === -1 ? null : dateAt(habit.year, index);
}

/** Where a year's days go in a grid with a column per week and Monday on top. */
export function gridOf(year) {
  const offset = (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7;
  const count = dayIndex(`${year}-12-31`) + 1;
  return {
    offset,
    columns: Math.ceil((offset + count) / 7),
    months: Array.from({ length: 12 }, (_, month) => {
      const date = `${year}-${padZero(month + 1)}-01`;
      return { name: formatDisplayDate(date, { month: 'short' }), column: Math.floor((offset + dayIndex(date)) / 7) + 1 };
    })
  };
}
