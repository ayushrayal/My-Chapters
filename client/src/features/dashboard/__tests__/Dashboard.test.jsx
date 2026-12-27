import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '../pages/Dashboard.jsx';
import { dashboardApi } from '../services/dashboard.api.js';
import { queryClient } from '../../../lib/queryClient.js';
import * as authHook from '../../auth/hooks/useAuth.js';

const overview = (gymflow) => ({
  overall: { dayflowCompletionRate: 71 },
  dayflow: {
    totalScheduledDays: 3,
    completedDays: 2,
    restDays: 1,
    taskCompletionRate: 71,
    totalTasks: 28,
    completedTasks: 20,
    skippedTasks: 3,
    pendingTasks: 5
  },
  gymflow: { totalVolume: 9000, recentActivity: [{ date: '2026-12-08', templateName: 'Pull Day', score: 80 }], ...gymflow },
  someday: { totalItems: 4, plannedItems: 3, purchasedItems: 1, recentAdditions: [{ id: 'i1', title: 'Meta Glasses' }] },
  combinedActivity: [{ type: 'GYMFLOW', date: '2026-12-08', title: 'Workout: Pull Day' }]
});

const tile = (label) => within(screen.getByText(label).closest('.metric-tile'));

describe('Dashboard Page Component', () => {
  beforeEach(() => {
    queryClient.clear();
    vi.spyOn(authHook, 'useAuth').mockReturnValue({
      user: { id: 'u123', username: 'ayush', email: 'ayush@example.com', role: 'ADMIN' },
      space: { id: 's123', name: 'My Personal World', slug: 'my-personal-world' },
      isAuthenticated: true,
      isLoading: false
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the greeting, Space and overview numbers, without the removed sections', async () => {
    vi.spyOn(dashboardApi, 'getOverview').mockResolvedValue(
      overview({ totalWorkoutSessions: 8, completedWorkouts: 6, restDays: 2, workoutConsistency: 75 })
    );
    const { container } = render(<Dashboard />);

    expect(screen.getByRole('heading', { level: 1, name: 'Hello, Welcome ayush!' })).toBeDefined();
    expect(screen.getByText('SPACE • My Personal World')).toBeDefined();

    expect(await screen.findByText('75%')).toBeDefined();
    expect(container.querySelector('.completion-card').textContent).toBe('Dayflow Task Completion71%');
    expect(tile('Completed').getByText('6')).toBeDefined();
    expect(tile('Recorded').getByText('8')).toBeDefined();
    expect(tile('Total Items').getByText('4')).toBeDefined();
    expect(screen.getByText(/5 Pending Tasks/)).toBeDefined();

    expect(container.textContent).not.toMatch(
      /tasks done|volume|Pull Day|Meta Glasses|Activity Stream|Account & Space|my-personal-world|ayush@example\.com/i
    );
  });

  it('shows no consistency percentage when no workouts were recorded', async () => {
    vi.spyOn(dashboardApi, 'getOverview').mockResolvedValue(
      overview({ totalWorkoutSessions: 0, completedWorkouts: 0, restDays: 0, workoutConsistency: 0 })
    );
    render(<Dashboard />);
    expect(await screen.findByText('No workouts recorded in this period.')).toBeDefined();
    expect(tile('Consistency').getByText('–')).toBeDefined();
  });

  it('requests the selected period', async () => {
    const getOverview = vi.spyOn(dashboardApi, 'getOverview').mockResolvedValue(overview({}));
    render(<Dashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    await waitFor(() => expect(getOverview).toHaveBeenLastCalledWith({ range: '90d' }));
  });
});
