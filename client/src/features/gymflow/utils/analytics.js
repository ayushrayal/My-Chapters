import { isBodyweightType } from './measurement.js';

const MONTH_DAY = { month: 'short', day: 'numeric' };

/** "Dec 27", with the year when asked for. Dates are plain YYYY-MM-DD calendar days. */
export function formatDay(dateStr, { year = false, weekday = false } = {}) {
  if (!dateStr) return '';
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', {
    ...(weekday ? { weekday: 'short' } : {}),
    ...MONTH_DAY,
    ...(year ? { year: 'numeric' } : {})
  });
}

export function formatNumber(value, maxDecimals = 1) {
  return (Number(value) || 0).toLocaleString(undefined, { maximumFractionDigits: maxDecimals });
}

/** Shows a dash for a value that was never recorded. */
export function formatRecorded(value, unit = '', maxDecimals = 1) {
  return Number(value) > 0 ? `${formatNumber(value, maxDecimals)}${unit ? ` ${unit}` : ''}` : '–';
}

/**
 * Labels for the filters the server applied. "Last N completed sessions" replaces the date range.
 */
export function describeScope(scope = {}) {
  const period = scope.sessionCount
    ? 'Any date'
    : scope.startDate && scope.endDate
    ? `${formatDay(scope.startDate, { year: true })} – ${formatDay(scope.endDate, { year: true })}`
    : 'All dates';
  const sessions = scope.sessionCount ? `Last ${scope.sessionCount} completed sessions` : 'All sessions';
  const filters = [
    scope.parentWorkoutName && `Parent: ${scope.parentWorkoutName}`,
    scope.routine && `Routine: ${scope.routine}`,
    scope.bodyPart && `Body part: ${scope.bodyPart}`
  ].filter(Boolean);
  return { period, sessions, filters };
}

/**
 * Groups the analytics set rows (already filtered by the server) into workout sessions of one exercise.
 * Sessions come back oldest first; sets keep the order in which they were recorded.
 */
export function groupExerciseSessions(rows = [], { exerciseName, bodyPart } = {}) {
  const sessions = new Map();
  for (const row of rows) {
    if (row.exerciseName !== exerciseName) continue;
    if (bodyPart && row.bodyPart !== bodyPart) continue;
    // One workout per day; the same exercise under two body parts, or recorded another way, gets its own table
    const key = [row.date, row.bodyPart, row.measurementType].join('|');
    if (!sessions.has(key)) {
      sessions.set(key, {
        key,
        date: row.date,
        routine: row.templateName,
        bodyPart: row.bodyPart,
        measurementType: row.measurementType || 'WEIGHT_REPS',
        isFinished: row.isFinished !== false,
        sets: []
      });
    }
    sessions.get(key).sets.push(row);
  }
  return Array.from(sessions.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function sortByDate(items, order) {
  return order === 'oldest' ? items : [...items].reverse();
}

/** Highest recorded value of a field; safe for thousands of sets. */
function best(sets, field) {
  return sets.reduce((max, s) => Math.max(max, Number(s[field]) || 0), 0);
}

/** What to compare between the first and the latest session, for each way of measuring. */
function progressMetric(type, hasLoad) {
  if (type === 'DURATION') return { field: 'durationMinutes', unit: 'mins', label: 'Longest set' };
  if (!isBodyweightType(type)) return { field: 'weightKg', unit: 'kg', label: 'Top weight' };
  return hasLoad
    ? { field: 'extraWeightKg', unit: 'kg', label: 'Top added load' }
    : { field: 'reps', unit: 'reps', label: 'Most reps in a set' };
}

/** Summary tiles and first-to-latest comparison for the sessions being shown. */
export function summarizeExercise(sessions) {
  const type = sessions.at(-1)?.measurementType || 'WEIGHT_REPS';
  const sets = sessions.filter((s) => s.measurementType === type).flatMap((s) => s.sets);
  const sum = (field, list = sets) => list.reduce((total, s) => total + (Number(s[field]) || 0), 0);
  const mean = (field, list = sets) => (list.length ? sum(field, list) / list.length : 0);
  const load = best(sets, 'extraWeightKg');

  let tiles;
  if (type === 'DURATION') {
    tiles = [
      { label: 'Longest set', value: formatRecorded(best(sets, 'durationMinutes'), 'mins', 2) },
      { label: 'Average / set', value: formatRecorded(mean('durationMinutes'), 'mins', 2) },
      { label: 'Total time', value: formatRecorded(sum('durationMinutes'), 'mins') },
      { label: 'Sets', value: formatNumber(sets.length) }
    ];
  } else if (isBodyweightType(type)) {
    tiles = [
      { label: 'Max reps / set', value: formatNumber(best(sets, 'reps')) },
      { label: 'Average reps / set', value: formatNumber(mean('reps')) },
      load > 0
        ? { label: 'Max added load', value: `+${formatNumber(load)} kg` }
        : { label: 'Sets', value: formatNumber(sets.length) },
      { label: 'Total reps', value: formatNumber(sum('reps')) }
    ];
  } else {
    const weighted = sets.filter((s) => Number(s.weightKg) > 0);
    tiles = [
      { label: 'Max weight', value: formatRecorded(best(sets, 'weightKg'), 'kg') },
      { label: 'Average weight / set', value: formatRecorded(mean('weightKg', weighted), 'kg') },
      { label: 'Average reps / set', value: formatNumber(mean('reps')) },
      {
        label: 'Total volume',
        value: `${formatNumber(sets.reduce((v, s) => v + (Number(s.weightKg) || 0) * (Number(s.reps) || 0), 0), 0)} kg`
      }
    ];
  }

  const comparable = sessions.filter((s) => s.measurementType === type);
  const first = comparable[0];
  const latest = comparable.at(-1);
  const metric = progressMetric(type, load > 0);
  const progress =
    comparable.length > 1
      ? {
          label: metric.label,
          unit: metric.unit,
          first: { date: first.date, value: best(first.sets, metric.field) },
          latest: { date: latest.date, value: best(latest.sets, metric.field) }
        }
      : null;

  return { tiles, progress };
}

/** Rounds the top of the chart up to a readable number, e.g. 8,240 -> 10,000. */
export function niceAxisMax(max) {
  if (!(max > 0)) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 4, 5, 6, 8, 10].find((m) => m * magnitude >= max);
  return step * magnitude;
}
