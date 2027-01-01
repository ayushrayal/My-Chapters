import { describe, expect, it } from 'vitest';
import { daysIn, firstPart, isReplaceable, monthsOf, moveEnd, movePart, moveStart, needsTrimming, timelineFrom } from '../utils/clips.js';

describe('Three Second Video - choosing a part', () => {
  it('only asks to trim what is longer than three seconds', () => {
    expect([1.2, 3, 3.1].map(needsTrimming)).toEqual([false, false, false]);
    expect([3.5, 60].map(needsTrimming)).toEqual([true, true]);
  });

  it('starts with the first three seconds, or the whole of a shorter video', () => {
    expect(firstPart(20)).toEqual({ start: 0, end: 3 });
    expect(firstPart(1.4)).toEqual({ start: 0, end: 1.4 });
  });

  it('never gets longer than three seconds: the other handle comes along', () => {
    expect(moveEnd({ start: 2, end: 5 }, 9, 20)).toEqual({ start: 6, end: 9 });
    expect(moveStart({ start: 6, end: 9 }, 1, 20)).toEqual({ start: 1, end: 4 });
  });

  it('can be shorter, but not below half a second', () => {
    expect(moveEnd({ start: 2, end: 5 }, 3.5, 20)).toEqual({ start: 2, end: 3.5 });
    expect(moveStart({ start: 2, end: 5 }, 4.9, 20)).toEqual({ start: 4.9, end: 5.4 });
  });

  it('stays inside the video', () => {
    expect(movePart({ start: 2, end: 5 }, -4, 20)).toEqual({ start: 0, end: 3 });
    expect(movePart({ start: 2, end: 5 }, 99, 20)).toEqual({ start: 17, end: 20 });
    expect(moveStart({ start: 2, end: 5 }, 99, 20)).toEqual({ start: 19.5, end: 20 });
    expect(moveEnd({ start: 2, end: 5 }, 99, 20)).toEqual({ start: 17, end: 20 });
  });

  it('shows a window of a long video and all of a short one', () => {
    expect(timelineFrom(0, 8)).toEqual({ start: 0, length: 8 });
    expect(timelineFrom(50, 60)).toEqual({ start: 45, length: 15 });
    expect(timelineFrom(-5, 60)).toEqual({ start: 0, length: 15 });
  });
});

describe('Three Second Video - calendar', () => {
  it('has every day of a year, also of a leap year', () => {
    const count = (year) => monthsOf(year).reduce((total, month) => total + month.dates.length, 0);
    expect([count(2027), count(2028), daysIn(2027), daysIn(2028)]).toEqual([365, 366, 365, 366]);
    expect(monthsOf(2028)[1].dates.at(-1)).toBe('2028-02-29');
    expect(monthsOf(2027)[0]).toMatchObject({ name: 'January', offset: 4 }); // a Friday
  });

  it('locks a video on screen when its 24 hours are over, without asking the server', () => {
    const clip = { canReplace: true, replaceableUntil: '2027-01-02T10:00:00Z' };
    expect(isReplaceable(clip, Date.parse('2027-01-02T09:59:59Z'))).toBe(true);
    expect(isReplaceable(clip, Date.parse('2027-01-02T10:00:00Z'))).toBe(false);
    expect(isReplaceable({ canReplace: false, replaceableUntil: null })).toBe(false);
  });
});
