import { fireEvent, render, renderHook, screen, waitFor, within, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GymAnalyticsView } from '../components/GymAnalyticsView.jsx';
import { AuthContext } from '../../auth/context/AuthContext.jsx';
import { gymflowApi } from '../services/gymflow.api.js';
import { useGymflow } from '../hooks/useGymflow.js';
import { queryClient } from '../../../lib/queryClient.js';
import { groupExerciseSessions, niceAxisMax, summarizeExercise } from '../utils/analytics.js';

const row = (date, exerciseName, measurementType, setNumber, values, extra = {}) => ({
  date,
  isFinished: true,
  templateName: 'Push A',
  bodyPart: 'Chest',
  exerciseName,
  measurementType,
  setNumber,
  weightKg: 0,
  reps: 0,
  extraWeightKg: 0,
  durationMinutes: 0,
  ...values,
  ...extra
});

const rows = [
  row('2026-12-01', 'Bench', 'WEIGHT_REPS', 1, { weightKg: 50, reps: 15 }),
  row('2026-12-01', 'Bench', 'WEIGHT_REPS', 2, { weightKg: 52.5, reps: 12 }),
  row('2026-12-01', 'Dips', 'BODYWEIGHT_LOAD', 1, { reps: 10, extraWeightKg: 5 }),
  row('2026-12-01', 'Push-ups', 'BODYWEIGHT', 1, { reps: 20 }),
  row('2026-12-08', 'Bench', 'WEIGHT_REPS', 1, { weightKg: 60, reps: 8 }, { isFinished: false }),
  row('2026-12-08', 'Bench', 'WEIGHT_REPS', 3, { weightKg: 0, reps: 6 }, { isFinished: false }),
  row('2026-12-08', 'Plank', 'DURATION', 1, { durationMinutes: 1.5 }, { bodyPart: 'Core' })
];

const breakdown = (name, measurementType, extra = {}) => ({ name, measurementType, targetBodyPart: 'Chest', sessionsCount: 1, history: [], ...extra });

const analytics = {
  scope: { startDate: '2026-11-27', endDate: '2026-12-27', sessionCount: null, parentWorkoutName: 'Push' },
  overall: {
    totalWorkouts: 3,
    averageScore: 77,
    totalVolume: 1855,
    totalCompletedSets: 10,
    totalReps: 80,
    repSetsCount: 8,
    averageRepsPerSet: 10,
    weightedSetsCount: 4,
    averageWeightPerSet: 57.5,
    totalCompletedExercises: 6,
    distinctExercises: 4
  },
  treadmill: {
    totalSessions: 3,
    completedCount: 1,
    partialCount: 1,
    skippedCount: 1,
    averageMinutes: 15,
    averageCalories: 100,
    trend: [
      { date: '2026-12-01', templateName: 'Push A', status: 'COMPLETED', minutes: 15, calories: 100, targetMinutes: 15 },
      { date: '2026-12-04', templateName: 'Pull A', status: 'PARTIAL', minutes: 0, calories: 0, targetMinutes: 10 },
      { date: '2026-12-08', templateName: 'Core', status: 'SKIPPED', minutes: 0, calories: 0, skippedReason: 'Machine busy' }
    ]
  },
  dailyVolumeTrend: [
    { date: '2026-12-01', volume: 1380, completedSets: 4, reps: 57, score: 80 },
    { date: '2026-12-08', volume: 480, completedSets: 3, reps: 14, score: 0 }
  ],
  templatesBreakdown: [],
  bodyPartsBreakdown: [
    { name: 'Chest', exercisesCount: 5, distinctExercises: 3, setsCount: 6, totalReps: 71, totalVolume: 1860 },
    { name: 'Core', exercisesCount: 1, distinctExercises: 1, setsCount: 1, totalReps: 0, totalVolume: 0 }
  ],
  exercisesBreakdown: [
    breakdown('Bench', 'WEIGHT_REPS', { maxWeight: 60, totalVolume: 1860, sessionsCount: 2 }),
    breakdown('Dips', 'BODYWEIGHT_LOAD', { maxReps: 10, maxExtraWeight: 5, totalReps: 10 }),
    breakdown('Push-ups', 'BODYWEIGHT', { maxReps: 20, maxExtraWeight: 0, totalReps: 20 }),
    breakdown('Plank', 'DURATION', { maxDurationMinutes: 1.5, totalDurationMinutes: 1.5, targetBodyPart: 'Core' })
  ],
  detailedSessionTable: rows,
  filterOptions: {}
};

const setup = (props = {}) => {
  const onRefresh = vi.fn();
  render(<GymAnalyticsView analytics={analytics} status="ready" onRefresh={onRefresh} {...props} />);
  return onRefresh;
};
const open = (name) => {
  fireEvent.click(screen.getByRole('button', { name: `${name}: see every set` }));
  return screen.getByRole('dialog');
};
const table = (el) => Array.from(el.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('GymFlow analytics - summary', () => {
  it('shows the five metrics and no longer shows the set log', () => {
    setup();
    for (const [label, value] of [
      ['Average Workout Score', '77%'],
      ['Total Volume Lifted', '1,855 kg'],
      ['Average Weight per Set', '57.5 kg'],
      ['Average Reps per Set', '10'],
      ['Exercises Completed', '6']
    ]) {
      expect(screen.getByText(label).closest('.gymflow-stat-card').textContent).toContain(value);
    }
    expect(screen.queryByText(/session history & set log/i)).toBeNull();
    expect(screen.queryByText('Total Repetitions', { selector: '.gymflow-stat-card__label' })).toBeNull();
  });

  it('shows dashes instead of zeros when there is nothing to average', () => {
    setup({ analytics: { overall: { totalWorkouts: 0, averageScore: 0, averageRepsPerSet: null, averageWeightPerSet: null } } });
    expect(screen.getByText('Average Workout Score').closest('.gymflow-stat-card').textContent).toContain('–');
    expect(screen.getByText('Average Weight per Set').closest('.gymflow-stat-card').textContent).toContain('–');
  });

  it('shows loading and error states rather than empty numbers', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<GymAnalyticsView analytics={null} status="loading" onRefresh={onRefresh} />);
    expect(screen.getByRole('status').textContent).toMatch(/loading/i);
    expect(screen.queryByText('Total Volume Lifted')).toBeNull();
    rerender(<GymAnalyticsView analytics={null} status="error" onRefresh={onRefresh} />);
    onRefresh.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('GymFlow analytics - filters', () => {
  it('uses the local date after midnight, and sends session count and custom dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 0, 30));
    const onRefresh = setup();
    expect(onRefresh.mock.lastCall[0]).toMatchObject({ startDate: '2026-11-27', endDate: '2026-12-27' });
    fireEvent.click(screen.getByRole('button', { name: 'Last 3' }));
    expect(onRefresh.mock.lastCall[0].sessionCount).toBe(3);
    expect(screen.getByText(/last 3 completed sessions/i).textContent).toMatch(/date range is not applied/i);

    fireEvent.click(screen.getByRole('radio', { name: 'Custom range' }));
    fireEvent.click(screen.getByLabelText('From'));
    fireEvent.click(screen.getByRole('button', { name: 'Thursday, November 5, 2026' }));
    expect(onRefresh.mock.lastCall[0]).toMatchObject({ startDate: '2026-11-05', endDate: '2026-12-27' });
    // The end cannot be before the start
    fireEvent.click(screen.getByLabelText('To'));
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('button', { name: 'Wednesday, November 4, 2026' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Friday, November 6, 2026' }));
    expect(onRefresh.mock.lastCall[0]).toMatchObject({ startDate: '2026-11-05', endDate: '2026-11-06' });
  });

  it('a slow answer for earlier filters does not replace the current one', async () => {
    queryClient.clear();
    const release = {};
    vi.spyOn(gymflowApi, 'getAnalytics').mockImplementation(
      ({ bodyPart }) => new Promise((resolve) => (release[bodyPart] = () => resolve({ overall: { tag: bodyPart } })))
    );
    const wrapper = ({ children }) => (
      <AuthContext.Provider value={{ space: { id: 's1' } }}>{children}</AuthContext.Provider>
    );
    const { result } = renderHook(() => useGymflow(), { wrapper });
    act(() => {
      result.current.fetchAnalytics({ bodyPart: 'Old' });
      result.current.fetchAnalytics({ bodyPart: 'New' });
    });
    await act(async () => release.New());
    await waitFor(() => expect(result.current.analytics?.overall.tag).toBe('New'));
    await act(async () => release.Old());
    expect(result.current.analytics.overall.tag).toBe('New');
    expect(result.current.analyticsStatus).toBe('ready');
  });
});

describe('GymFlow analytics - exercise details', () => {
  it('lists every set of a Weight & Reps exercise by session, with sorting that keeps set order', () => {
    const onRefresh = setup();
    onRefresh.mockClear();
    const dialog = open('Bench');
    expect(dialog.textContent).toContain('Chest · Weight & Reps');
    expect(dialog.textContent).toContain('Nov 27, 2026 – Dec 27, 2026');
    expect(dialog.textContent).toContain('Parent: Push');
    expect(dialog.textContent).toContain('2 sessions');

    let tables = dialog.querySelectorAll('table');
    expect(table(tables[0])).toEqual([['Set', 'Reps', 'Weight'], ['Set 1', '15', '50 kg'], ['Set 2', '12', '52.5 kg']]);
    // Real set numbers are kept, and a weight that was never entered is not shown as 0 kg
    expect(table(tables[1])).toEqual([['Set', 'Reps', 'Weight'], ['Set 1', '8', '60 kg'], ['Set 3', '6', '–']]);
    expect(within(dialog).getByText('Not finished')).toBeDefined();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Newest first' }));
    tables = dialog.querySelectorAll('table');
    expect(table(tables[0]).map((r) => r[0])).toEqual(['Set', 'Set 1', 'Set 3']);
    expect(table(tables[1])[1]).toEqual(['Set 1', '15', '50 kg']);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('uses the right columns for each other modality', () => {
    setup();
    const cases = [
      ['Dips', [['Set', 'Reps', 'Added load'], ['Set 1', '10', '+5 kg']]],
      ['Push-ups', [['Set', 'Reps'], ['Set 1', '20']]],
      ['Plank', [['Set', 'Duration'], ['Set 1', '1.5 mins']]]
    ];
    for (const [name, expected] of cases) {
      const dialog = open(name);
      expect(table(dialog.querySelector('table'))).toEqual(expected);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close modal' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  });

  it('opens a body part, then one of its exercises, and goes back', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Chest' }));
    const dialog = screen.getByRole('dialog');
    const names = Array.from(dialog.querySelectorAll('.gymflow-drill-list__name')).map((n) => n.textContent);
    expect(names).toEqual(['Bench', 'Dips', 'Push-ups']);
    fireEvent.click(within(dialog).getByRole('button', { name: /^Dips/ }));
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Dips' })).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'All Chest exercises' }));
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Chest' })).toBeDefined();
  });

  it('shows a long history in steps', () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      row(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 'Bench', 'WEIGHT_REPS', 1, { weightKg: 40, reps: 5 })
    );
    setup({ analytics: { ...analytics, detailedSessionTable: many } });
    const dialog = open('Bench');
    expect(dialog.querySelectorAll('.gymflow-session-card')).toHaveLength(20);
    fireEvent.click(within(dialog).getByRole('button', { name: /show 20 more/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /show 5 more/i }));
    expect(dialog.querySelectorAll('.gymflow-session-card')).toHaveLength(45);
  });
});

describe('GymFlow analytics - cardio', () => {
  it('shows averages and lists every session with its status, newest or oldest first', () => {
    setup();
    expect(screen.getByText('Average Time').parentElement.textContent).toContain('15 mins');
    expect(screen.getByText('Average Calories Burned').parentElement.textContent).toContain('100 kcal');
    expect(screen.getByText('Completed / Part / Skipped').parentElement.textContent).toContain('1 / 1 / 1');

    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    const dialog = screen.getByRole('dialog');
    const list = () => table(dialog.querySelector('table')).slice(1);
    expect(list().map((r) => r[3])).toEqual(['Skipped', 'Partial', 'Completed']);
    expect(list()[0][0]).toContain('Machine busy');
    expect(list()[1].slice(1, 3)).toEqual(['–Target 10', '–']);
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Oldest first' }));
    expect(list().map((r) => r[3])).toEqual(['Completed', 'Partial', 'Skipped']);
  });

  it('explains why cardio is hidden for a body part or exercise', () => {
    setup({ analytics: { ...analytics, scope: { bodyPart: 'Chest' }, treadmill: { totalSessions: 0, trend: [] } } });
    expect(screen.getByText(/cardio is recorded per workout/i)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
  });
});

describe('GymFlow analytics - helpers', () => {
  it('keeps the same exercise under two body parts apart, and can limit to one', () => {
    const mixed = [...rows, row('2026-12-01', 'Bench', 'WEIGHT_REPS', 1, { weightKg: 30, reps: 12 }, { bodyPart: 'Triceps' })];
    expect(groupExerciseSessions(mixed, { exerciseName: 'Bench' })).toHaveLength(3);
    expect(groupExerciseSessions(mixed, { exerciseName: 'Bench', bodyPart: 'Triceps' })[0].sets).toHaveLength(1);
  });

  it('compares the first and latest session by what the exercise measures', () => {
    const dips = [
      row('2026-12-01', 'Dips', 'BODYWEIGHT_LOAD', 1, { reps: 10, extraWeightKg: 5 }),
      row('2026-12-09', 'Dips', 'BODYWEIGHT_LOAD', 1, { reps: 10, extraWeightKg: 12.5 })
    ];
    const { progress } = summarizeExercise(groupExerciseSessions(dips, { exerciseName: 'Dips' }));
    expect([progress.label, progress.first.value, progress.latest.value]).toEqual(['Top added load', 5, 12.5]);
  });

  it('rounds the chart axis up to a readable number', () => {
    expect([8240, 1380, 95, 0].map(niceAxisMax)).toEqual([10000, 2000, 100, 0]);
  });
});
