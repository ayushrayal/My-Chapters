import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { parseApiError } from '../../../utils/error-handler.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { habitflowApi } from '../services/habitflow.api.js';

function useSpaceId() {
  const { space } = useAuth();
  return space?.id || space?._id;
}

/** Every habit of one calendar year. `today` is part of the key: a new day changes what is open. */
export function useHabitYear(year, today) {
  const spaceId = useSpaceId();
  return useQuery(
    {
      queryKey: queryKeys.habitflow.year(spaceId, year, today),
      queryFn: () => habitflowApi.getYear(year),
      enabled: Boolean(spaceId)
    },
    queryClient
  );
}

/**
 * Changes to habits. The server answers with the recalculated habit, which replaces the one on
 * screen, so its streaks, totals and heatmap all move together.
 * Each rejects with { message, fieldErrors, status }.
 */
export function useHabitActions(today) {
  const spaceId = useSpaceId();
  return useMemo(() => {
    const reload = () => queryClient.invalidateQueries({ queryKey: queryKeys.habitflow.all(spaceId) });
    const run = async (change) => {
      try {
        return await change();
      } catch (error) {
        const failure = parseApiError(error);
        // Deleted in another tab, or the year ended meanwhile: show how things are now
        if ([403, 404].includes(failure.status)) reload();
        throw failure;
      }
    };
    const store = async (change) => {
      const habit = await run(change);
      queryClient.setQueryData(queryKeys.habitflow.year(spaceId, habit.year, today), (data) => {
        if (!data) return data;
        const isKnown = data.habits.some((item) => item.id === habit.id);
        return { ...data, habits: isKnown ? data.habits.map((item) => (item.id === habit.id ? habit : item)) : [...data.habits, habit] };
      });
      return habit;
    };
    return {
      createHabit: (values) => store(() => habitflowApi.createHabit(values)),
      updateHabit: async (id, values) => {
        const habit = await store(() => habitflowApi.updateHabit(id, values));
        reload(); // the name is also shown in earlier years
        return habit;
      },
      saveCheckIn: (id, date, values) => store(() => habitflowApi.saveCheckIn(id, date, values)),
      clearCheckIn: (id, date) => store(() => habitflowApi.clearCheckIn(id, date)),
      deleteHabit: async (id, history) => {
        const result = await run(() => habitflowApi.deleteHabit(id, history));
        reload();
        return result;
      }
    };
  }, [spaceId, today]);
}
