import { useCallback, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useToast } from '../../../context/ToastContext.jsx';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { getLocalDateString } from '../../../utils/date-utils.js';
import { parseApiError } from '../../../utils/error-handler.js';
import { formatMoney } from '../utils/format.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { spendwiseApi } from '../services/spendwise.api.js';

function useSpaceId() {
  const { space } = useAuth();
  return space?.id || space?._id;
}

/** The local date, updated if the page stays open past midnight. */
export function useToday() {
  const [today, setToday] = useState(() => getLocalDateString());
  useEffect(() => {
    const refresh = () => setToday(getLocalDateString());
    const timer = setInterval(refresh, 30 * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

/** One SpendWise query. `name` and `params` make the cache key, scoped to the Space. */
function useSpendQuery(name, params, queryFn, options = {}) {
  const spaceId = useSpaceId();
  return useQuery(
    { queryKey: queryKeys.spendwise.section(spaceId, name, params), queryFn, enabled: Boolean(spaceId), ...options },
    queryClient
  );
}

// These depend on the date, so a new day loads them again
export const useSpendDashboard = (today) => useSpendQuery('dashboard', today, spendwiseApi.getDashboard);
export const useSalary = (today) => useSpendQuery('salary', today, spendwiseApi.getSalary);
export const useLoans = (today) => useSpendQuery('loans', today, spendwiseApi.getLoans);

export const useMonthlySavings = () => useSpendQuery('savings-monthly', null, spendwiseApi.getMonthlySavings);
export const useCategories = (type) => useSpendQuery('categories', type, () => spendwiseApi.getCategories(type));
export const useCycleBudgets = (recordId) => useSpendQuery('cycle-budgets', recordId, () => spendwiseApi.getCycleBudgets(recordId));
export const useLoanPayments = (loanId) => useSpendQuery('loan-payments', loanId, () => spendwiseApi.getLoanPayments(loanId));

/** Expense, income or savings records, 20 at a time. `kind` is 'expense', 'income' or 'saving'. */
export function useEntries(kind, filters, enabled = true) {
  const spaceId = useSpaceId();
  const query = useInfiniteQuery(
    {
      queryKey: queryKeys.spendwise.section(spaceId, `${kind}-entries`, filters),
      queryFn: ({ pageParam }) => spendwiseApi[kind].list({ ...filters, page: pageParam }),
      initialPageParam: 1,
      getNextPageParam: ({ meta }) => (meta.page < meta.totalPages ? meta.page + 1 : undefined),
      // Keep the current list on screen while another filter loads
      placeholderData: (previous) => previous,
      enabled: Boolean(spaceId) && enabled
    },
    queryClient
  );
  const latest = query.data?.pages.at(-1);
  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) || [],
    total: latest?.total || 0,
    count: latest?.count || 0,
    byCategory: latest?.byCategory || []
  };
}

/**
 * Runs a change, then reloads every SpendWise figure, so the dashboard balance is always current.
 * Rejects with { message, fieldErrors, status } for forms to show.
 */
export function useSpendwiseAction() {
  const spaceId = useSpaceId();
  const { toast } = useToast();
  return useCallback(
    async (change, successMessage) => {
      let result;
      try {
        result = await change();
      } catch (error) {
        throw parseApiError(error);
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.spendwise.all(spaceId) });
      if (successMessage) toast.success(successMessage);
      return result;
    },
    [spaceId, toast]
  );
}

/**
 * The 365-Day Savings Challenge of a year. Completing a box touches nothing else in SpendWise, so
 * only the challenge is updated, with the figures the server calculated.
 */
export function useChallenge(year, currentYear) {
  const spaceId = useSpaceId();
  const { toast, showToast, dismissToast } = useToast();
  const lastToast = useRef(null);
  const params = { year, currentYear }; // a closed year is another state of the same boxes
  const query = useSpendQuery('challenge', params, () => spendwiseApi.getChallenge(year));
  const [savingBoxes, setSavingBoxes] = useState(() => new Set());

  const completeBox = async (number) => {
    const queryKey = queryKeys.spendwise.section(spaceId, 'challenge', params);
    setSavingBoxes((current) => new Set(current).add(number));
    try {
      const next = await spendwiseApi.completeChallengeBox(year, number);
      // Boxes are only ever added. Of two answers that overtake each other, the longer one is newer.
      queryClient.setQueryData(queryKey, (current) => (current?.boxes.length > next.boxes.length ? current : next));
      // One message at a time: several boxes in a row should not cover the grid
      dismissToast(lastToast.current);
      lastToast.current = showToast({
        type: 'success',
        title: `${formatMoney(number)} added`,
        message: `Total saved: ${formatMoney(next.summary.totalSaved)}`
      });
    } catch (error) {
      const failure = parseApiError(error);
      // Completed in another tab, or the year has ended: show how things are now
      if ([403, 409].includes(failure.status)) queryClient.invalidateQueries({ queryKey });
      toast.error(failure.message, `${formatMoney(number)} not added`);
    } finally {
      setSavingBoxes((current) => new Set([...current].filter((item) => item !== number)));
    }
  };
  return { query, savingBoxes, completeBox };
}
