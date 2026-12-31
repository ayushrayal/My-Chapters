import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { parseApiError } from '../../../utils/error-handler.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { yearlyGoalsApi } from '../services/yearlygoals.api.js';

function useSpaceId() {
  const { space } = useAuth();
  return space?.id || space?._id;
}

/** One year's workspace. `today` is part of the key: a new day can change what is overdue or editable. */
export function useWorkspace(year, today) {
  const spaceId = useSpaceId();
  return useQuery(
    {
      queryKey: queryKeys.yearlygoals.workspace(spaceId, year, today),
      queryFn: () => yearlyGoalsApi.getWorkspace(year),
      enabled: Boolean(spaceId)
    },
    queryClient
  );
}

export function useGoalYears(today) {
  const spaceId = useSpaceId();
  return useQuery(
    { queryKey: queryKeys.yearlygoals.years(spaceId, today), queryFn: yearlyGoalsApi.getYears, enabled: Boolean(spaceId) },
    queryClient
  );
}

/**
 * Runs a change and shows its result at once: the server answers with the updated goal, which
 * replaces the one on screen. The year is then reloaded for its overview.
 * Rejects with { message, fieldErrors, status }.
 */
export function useGoalAction(year, today) {
  const spaceId = useSpaceId();
  return useCallback(
    async (change) => {
      let goal;
      try {
        goal = await change();
      } catch (error) {
        const failure = parseApiError(error);
        // Deleted in another tab, or the year ended meanwhile: show how things are now
        if ([403, 404, 409].includes(failure.status)) queryClient.invalidateQueries({ queryKey: queryKeys.yearlygoals.all(spaceId) });
        throw failure;
      }
      if (goal.children) {
        queryClient.setQueryData(queryKeys.yearlygoals.workspace(spaceId, year, today), (data) => {
          if (!data || data.year !== goal.year) return data;
          const isKnown = data.goals.some((item) => item.id === goal.id);
          return { ...data, goals: isKnown ? data.goals.map((item) => (item.id === goal.id ? goal : item)) : [...data.goals, goal] };
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.yearlygoals.all(spaceId) });
      return goal;
    },
    [spaceId, year, today]
  );
}
