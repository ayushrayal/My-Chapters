import { describe, expect, it } from 'vitest';
import { dateAt, dayIndex, describeState, describeWeekdays, firstRecorded, formatRate, gridOf, needsCheckIn, recordedDates, unrecordedDates } from '../utils/habits.js';

describe('HabitFlow helpers', () => {
  it('finds a date in the year and back, also in a leap year', () => {
    expect([dayIndex('2027-01-01'), dayIndex('2027-12-31'), dayIndex('2028-12-31')]).toEqual([0, 364, 365]);
    expect(dateAt(2028, 59)).toBe('2028-02-29');
    for (const date of ['2027-03-28', '2027-10-31', '2028-03-01']) expect(dateAt(Number(date.slice(0, 4)), dayIndex(date))).toBe(date);
  });

  it('puts days under their weekday, with Monday on top', () => {
    const grid = gridOf(2027); // starts on a Friday
    expect([grid.offset, grid.columns]).toEqual([4, 53]);
    expect(grid.months.map(({ name }) => name).join(' ')).toBe('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec');
    expect(grid.months[1].column).toBe(6); // February 1 is the Monday of the sixth week
    expect(gridOf(2040).columns).toBe(54); // a leap year that starts on a Sunday
  });

  it('words results by the type of the habit', () => {
    expect(['S', 'F'].map((state) => describeState('BUILD', state))).toEqual(['Done', 'Not Done']);
    expect(['S', 'F'].map((state) => describeState('QUIT', state))).toEqual(['Avoided', 'Did It']);
    expect(describeState('QUIT', 'U')).toBe('Unrecorded');
    expect([...'SFPUCNX'].filter(needsCheckIn).join('')).toBe('PU');
  });

  it('shows 0% and 100% only when they are exact', () => {
    expect([null, 0, 0.3, 66.67, 99.7, 100].map(formatRate)).toEqual(['–', '0%', '1%', '67%', '99%', '100%']);
  });

  it('names weekdays, and lists the days to fill in once, newest first', () => {
    expect(describeWeekdays([1, 3, 5])).toBe('Mon, Wed, Fri');
    expect(describeWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
    expect(unrecordedDates([{ days: 'SUUP' }, { days: 'XUSP' }], 2027)).toEqual(['2027-01-03', '2027-01-02']);
    expect(firstRecorded({ year: 2027, days: 'XUFS' })).toBe('2027-01-03');
    expect(firstRecorded({ year: 2027, days: 'XUP' })).toBe(null);
    expect(recordedDates({ year: 2027, days: 'SUFNS' })).toEqual(['2027-01-05', '2027-01-03', '2027-01-01']);
  });
});
