import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../features/auth/context/AuthContext.jsx';
import { ActiveWorkoutView } from '../features/gymflow/components/ActiveWorkoutView.jsx';
import { Dayflow } from '../features/dayflow/pages/Dayflow.jsx';
import { GymFlow } from '../features/gymflow/pages/GymFlow.jsx';
import { useDayflow } from '../features/dayflow/hooks/useDayflow.js';
import { goodbitsApi } from '../features/goodbits/services/goodbits.api.js';
import { useGoodBits } from '../features/goodbits/hooks/useGoodBits.js';
import { queryClient } from '../lib/queryClient.js';
import { getLocalDateString } from '../utils/date-utils.js';
import api from '../lib/axios.js';

const auth = {
  user: { username: 'owner' },
  space: { id: 'space1', name: 'Space' },
  isAuthenticated: true,
  isLoading: false
};
const wrapper = ({ children }) => (
  <AuthContext.Provider value={auth}>
    <MemoryRouter>{children}</MemoryRouter>
  </AuthContext.Provider>
);
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { message } } });

const day = (date) => ({
  date,
  status: 'SCHEDULED',
  isRestDay: false,
  isFinished: false,
  blocks: [{ id: 'b1', name: 'Deep Work', startTime: '09:00', endTime: '11:00' }],
  tasks: [{ id: `t-${date}`, blockId: 'b1', title: `task of ${date}`, status: 'UPCOMING' }],
  stats: {}
});

// getSchedule decides how each date loads; every write is recorded
function mockDayflow(getSchedule, onPost = (url, body) => ok(day(body.targetDate || body.date))) {
  const posts = [];
  vi.spyOn(api, 'get').mockImplementation((url, options) => {
    if (url === '/dayflow/schedule') return getSchedule(options.params.date);
    return ok([]);
  });
  vi.spyOn(api, 'post').mockImplementation((url, body) => {
    posts.push([url, body]);
    return onPost(url, body);
  });
  return posts;
}

beforeEach(() => {
  queryClient.clear();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Dayflow - Move Schedule', () => {
  it('sends the source and target dates, and replaces an existing day only after confirmation', async () => {
    const posts = mockDayflow(
      (date) => ok(day(date)),
      (url, body) => (body.overwrite ? ok(day(body.targetDate)) : fail(409, 'Target has a schedule'))
    );
    render(<Dayflow />, { wrapper });
    await screen.findAllByText('Deep Work');
    fireEvent.click(screen.getAllByText('Move Schedule')[0]);
    // The 6th of next month, chosen in the calendar
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() + 1, 6);
    const targetDate = getLocalDateString(target);
    fireEvent.click(await screen.findByLabelText(/New Target Date/));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: target.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) }));
    const form = document.querySelector('form.dayflow-modal-form');

    fireEvent.submit(form);
    fireEvent.click(await screen.findByText('Replace & Move'));
    await waitFor(() => expect(posts).toHaveLength(2));

    const sourceDate = getLocalDateString();
    expect(posts[0]).toEqual(['/dayflow/schedule/move', { sourceDate, targetDate, overwrite: false }]);
    expect(posts[1]).toEqual(['/dayflow/schedule/move', { sourceDate, targetDate, overwrite: true }]);
    await waitFor(() => expect(screen.queryByLabelText(/New Target Date/)).toBeNull());
    expect((await screen.findAllByText(`task of ${targetDate}`)).length).toBeGreaterThan(0);
  });
});

describe('Dayflow - a date that fails to load', () => {
  it('shows no other day, refuses to add a task, and recovers on retry', async () => {
    let broken = true;
    const posts = mockDayflow((date) =>
      date === '2026-12-11' && broken ? fail(500, 'Server down') : ok(day(date))
    );
    const { result } = renderHook(() => useDayflow('2026-12-10'), { wrapper });
    await waitFor(() => expect(result.current.schedule?.date).toBe('2026-12-10'));

    act(() => result.current.goToDate('2026-12-11'));
    expect(result.current.schedule).toBeNull();
    await waitFor(() => expect(result.current.scheduleLoadError).toBe('Server down'));
    expect(result.current.schedule).toBeNull();

    await act(async () => {
      await expect(result.current.createTask({ blockId: 'b1', title: 'new' })).rejects.toBeTruthy();
      await expect(result.current.saveDaySchedule([], [])).rejects.toBeTruthy();
    });
    expect(posts).toHaveLength(0);

    broken = false;
    await act(async () => {
      await result.current.retryLoadSchedule();
    });
    expect(result.current.schedule.date).toBe('2026-12-11');
    expect(result.current.scheduleLoadError).toBeNull();
    await act(async () => {
      await result.current.createTask({ blockId: 'b1', title: 'new' });
    });
    expect(posts[0][1].date).toBe('2026-12-11');
    expect(posts[0][1].tasks.map((t) => t.title)).toEqual(['task of 2026-12-11', 'new']);
  });

  it('ignores a slow response for a date the user already left', async () => {
    let releaseSlow;
    mockDayflow((date) =>
      date === '2026-12-11'
        ? new Promise((resolve) => {
            releaseSlow = () => resolve({ data: { success: true, data: day(date) } });
          })
        : ok(day(date))
    );
    const { result } = renderHook(() => useDayflow('2026-12-10'), { wrapper });
    await waitFor(() => expect(result.current.schedule?.date).toBe('2026-12-10'));
    act(() => result.current.goToDate('2026-12-11'));
    act(() => result.current.goToDate('2026-12-12'));
    await waitFor(() => expect(result.current.schedule?.date).toBe('2026-12-12'));
    await act(async () => releaseSlow());
    expect(result.current.schedule.date).toBe('2026-12-12');
  });

  it('shows the error and a Retry button on the page', async () => {
    let broken = true;
    mockDayflow((date) => (broken ? fail(500, 'Server down') : ok(day(date))));
    render(<Dayflow />, { wrapper });
    const retry = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText('Server down')).toBeTruthy();
    broken = false;
    fireEvent.click(retry);
    expect((await screen.findAllByText('Deep Work')).length).toBeGreaterThan(0);
  });
});

describe('GymFlow', () => {
  const session = (measurementType, extra = {}) => ({
    _id: 's1',
    date: '2026-12-01',
    bodyParts: [
      {
        name: 'Chest',
        exercises: [
          { _id: 'e1', name: 'Dips', measurementType, sets: [{ setNumber: 1, status: 'INCOMPLETE', reps: 0, extraWeightKg: 0 }] }
        ]
      }
    ],
    treadmill: { status: 'INCOMPLETE', targetMinutes: 10 },
    ...extra
  });

  it('Bodyweight + Load has reps and load inputs, and both are saved', async () => {
    const onSave = vi.fn();
    const { container } = render(<ActiveWorkoutView session={session('BODYWEIGHT_LOAD')} onSave={onSave} />, { wrapper });
    const inputs = container.querySelectorAll('.gymflow-set-row input');
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[0], { target: { value: '12' } });
    fireEvent.change(container.querySelectorAll('.gymflow-set-row input')[1], { target: { value: '7.5' } });
    fireEvent.blur(container.querySelectorAll('.gymflow-set-row input')[1]);
    await waitFor(
      () => {
        const set = onSave.mock.calls.at(-1)[0][0].exercises[0].sets[0];
        expect(set).toMatchObject({ reps: 12, extraWeightKg: 7.5 });
      },
      { timeout: 4000 }
    );
  });

  it('shows the previous bodyweight performance as recorded', () => {
    const { container } = render(
      <ActiveWorkoutView
        session={session('BODYWEIGHT_LOAD')}
        onSave={() => {}}
        comparisons={{
          e1: { hasRecord: true, previousDate: '2026-11-20', previousBestSet: '15 reps (+5 kg)', previousTotalReps: 40, previousMaxWeight: 0, sets: [] }
        }}
      />,
      { wrapper }
    );
    expect(container.textContent).toContain('15 reps (+5 kg)');
    expect(container.textContent).not.toMatch(/undefined|Invalid Date/);
  });

  it('marks the treadmill skipped without demanding a reason', async () => {
    const onSave = vi.fn();
    const { container } = render(<ActiveWorkoutView session={session('WEIGHT_REPS')} onSave={onSave} />, { wrapper });
    fireEvent.click(screen.getByText('Skipped'));
    await waitFor(() => expect(onSave.mock.calls.at(-1)?.[1].status).toBe('SKIPPED'), { timeout: 4000 });
    expect(screen.getByPlaceholderText(/optional/i).required).toBe(false);
    expect(container.textContent).not.toMatch(/reason is required/i);
  });

  it('offers Mark Rest Day only while the workout is not finished', async () => {
    let finished = true;
    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url.startsWith('/gymflow/workout/')) return ok({ session: session('WEIGHT_REPS', { isFinished: finished }), dayAssignment: null });
      if (url.includes('templates')) return ok({ templates: [], parents: [] });
      return ok({ schedule: null });
    });
    const first = render(<GymFlow />, { wrapper });
    expect((await screen.findAllByText('Re-open Workout')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Mark Rest Day')).toBeNull();
    first.unmount();

    queryClient.clear();
    finished = false;
    render(<GymFlow />, { wrapper });
    expect((await screen.findAllByText('Mark Rest Day')).length).toBeGreaterThan(0);
  });
});

describe('Good Bits - calendar date', () => {
  it('tells the server which date it is for the user', async () => {
    const post = vi.spyOn(api, 'post').mockImplementation(() => ok({}));
    await goodbitsApi.createEntry({ date: getLocalDateString(), description: 'x' });
    expect(post.mock.calls[0][2].params.clientDate).toBe(getLocalDateString());
  });

  it('moves on to the new day when the page stays open past midnight', () => {
    vi.spyOn(api, 'get').mockImplementation(() => ok({ entries: [], dayCounts: {}, memories: [] }));
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 23, 59, 50));
    const { result } = renderHook(() => useGoodBits(), { wrapper });
    expect(result.current.todayStr).toBe('2026-12-27');
    act(() => {
      vi.advanceTimersByTime(31 * 1000);
    });
    expect(result.current.todayStr).toBe('2026-12-28');
  });
});
