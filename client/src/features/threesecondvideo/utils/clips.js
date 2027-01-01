import { formatDisplayDate, getDateRangeArray, padZero } from '../../../utils/date-utils.js';

/** Seconds. The server has the same limits. */
export const MAX_CLIP_SECONDS = 3;
export const MIN_CLIP_SECONDS = 0.5;
// Cameras stop a moment late. The server cuts at exactly three seconds, so this needs no trimming.
const TRIM_TOLERANCE_SECONDS = 0.15;
/** Seconds of a long video that the timeline shows at once, so that three of them can be grabbed. */
export const TIMELINE_SECONDS = 15;

export const FRAMES = [
  { value: 'LANDSCAPE', label: 'Landscape 16:9' },
  { value: 'PORTRAIT', label: 'Portrait 9:16' }
];

const clamp = (value, min, max) => Math.min(Math.max(min, max), Math.max(min, value));
const round = (seconds) => Math.round(seconds * 100) / 100;

export const needsTrimming = (duration) => duration > MAX_CLIP_SECONDS + TRIM_TOLERANCE_SECONDS;

/** A part of a video is `{ start, end }` in seconds: at least half a second, at most three. */
export const firstPart = (duration) => ({ start: 0, end: round(Math.min(MAX_CLIP_SECONDS, duration)) });

/** Moves the start. The end comes along where the part would get too long or too short. */
export function moveStart({ end }, time, duration) {
  const start = round(clamp(time, 0, duration - MIN_CLIP_SECONDS));
  return { start, end: round(clamp(end, start + MIN_CLIP_SECONDS, Math.min(duration, start + MAX_CLIP_SECONDS))) };
}

/** Moves the end. The start comes along where the part would get too long or too short. */
export function moveEnd({ start }, time, duration) {
  const end = round(clamp(time, MIN_CLIP_SECONDS, duration));
  return { start: round(clamp(start, Math.max(0, end - MAX_CLIP_SECONDS), end - MIN_CLIP_SECONDS)), end };
}

/** Moves the whole part and keeps its length. */
export function movePart({ start, end }, time, duration) {
  const length = end - start;
  const next = round(clamp(time, 0, duration - length));
  return { start: next, end: round(next + length) };
}

/** What the timeline shows: everything, or a window of a long video with the chosen part in it. */
export function timelineFrom(from, duration) {
  const length = Math.min(duration, TIMELINE_SECONDS);
  const start = clamp(from, 0, duration - length);
  return { start, length };
}

export const isReplaceable = (clip, now = Date.now()) => clip.canReplace && new Date(clip.replaceableUntil).getTime() > now;

/** The twelve months of a year, each with its dates and the weekday it starts on (0 is Monday). */
export function monthsOf(year) {
  return Array.from({ length: 12 }, (_, month) => {
    const first = `${year}-${padZero(month + 1)}-01`;
    const last = `${year}-${padZero(month + 1)}-${padZero(new Date(year, month + 1, 0).getDate())}`;
    return {
      name: formatDisplayDate(first, { month: 'long' }),
      offset: (new Date(year, month, 1, 12).getDay() + 6) % 7,
      dates: getDateRangeArray(first, last)
    };
  });
}

export const daysIn = (year) => (new Date(year, 1, 29).getMonth() === 1 ? 366 : 365);
export const longDate = (date) => formatDisplayDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDate = (date) => formatDisplayDate(date, { month: 'short', day: 'numeric' });

export const formatMoment = (value) =>
  new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const formatSeconds = (seconds) => `${Number(seconds.toFixed(1))} s`;

export function formatLength(seconds) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${padZero(whole % 60)}`;
}

export const formatSize = (bytes) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
