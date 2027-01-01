import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { parseApiError } from '../../../utils/error-handler.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { threeSecondVideoApi } from '../services/threeSecondVideo.api.js';

const FILM_CHECK_MS = 3000;

function useSpaceId() {
  const { space } = useAuth();
  return space?.id || space?._id;
}

/** One calendar year. `today` is part of the key: a new day opens one more date. */
export function useVideoYear(year, today) {
  const spaceId = useSpaceId();
  return useQuery(
    {
      queryKey: queryKeys.threesecondvideo.year(spaceId, year, today),
      queryFn: () => threeSecondVideoApi.getYear(year),
      enabled: Boolean(spaceId),
      refetchInterval: (query) => (query.state.data?.film?.status === 'GENERATING' ? FILM_CHECK_MS : false)
    },
    queryClient
  );
}

/** The time, every half minute, so that a video locks on screen when its 24 hours are over. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Each rejects with { message, fieldErrors, status }, or with `isCanceled` after a cancelled upload. */
export function useVideoActions(year, today) {
  const spaceId = useSpaceId();
  return useMemo(() => {
    const key = queryKeys.threesecondvideo.year(spaceId, year, today);
    const run = async (change) => {
      try {
        return await change();
      } catch (error) {
        if (error.code === 'ERR_CANCELED') throw { isCanceled: true, message: 'Cancelled' };
        const failure = parseApiError(error);
        // Saved or locked from another device meanwhile, or an answer that got lost: show how things are now
        if ([403, 404, 409, null].includes(failure.status)) queryClient.invalidateQueries({ queryKey: queryKeys.threesecondvideo.all(spaceId) });
        throw failure;
      }
    };
    return {
      saveClip: async (date, values, options) => {
        const { clip, frame } = await run(() => threeSecondVideoApi.saveClip(date, values, options));
        queryClient.setQueryData(
          key,
          (data) =>
            data && {
              ...data,
              frame,
              clips: [...data.clips.filter((item) => item.date !== date), clip].sort((a, b) => (a.date < b.date ? -1 : 1)),
              missingDates: data.missingDates.filter((item) => item !== date)
            }
        );
        return clip;
      },
      requestFilm: async () => queryClient.setQueryData(key, await run(() => threeSecondVideoApi.requestFilm(year)))
    };
  }, [spaceId, year, today]);
}
