import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import { AppRoutes } from '../../../routes/AppRoutes.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatPercent } from '../utils/format.js';

/** A challenge as the server sends it. */
const challenge = (numbers, change = {}) => {
  const totalSaved = numbers.reduce((sum, number) => sum + number, 0);
  return {
    year: 2027,
    currentYear: 2027,
    firstYear: 2026,
    canComplete: true,
    boxes: numbers.map((number) => ({ number, amount: number, completedAt: '2027-01-05T10:00:00.000Z' })),
    summary: {
      totalSaved,
      completedCount: numbers.length,
      remainingCount: 365 - numbers.length,
      remainingAmount: 66795 - totalSaved,
      percentage: (numbers.length / 365) * 100
    },
    ...change
  };
};
const open = async (path = '') => {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/spendwise/challenge${path}`]}>
        <AppRoutes />
      </MemoryRouter>
    </ToastProvider>
  );
  await screen.findByText('Total Saved', {}, { timeout: 4000 });
  return userEvent.setup();
};
const figures = () => ['Total Saved', 'Completed Boxes', 'Remaining Boxes', 'Remaining Possible Savings'].map((label) => screen.getByText(label).closest('.neo-stat-card').querySelector('.neo-stat-card__value').textContent);
const box = (name) => screen.getByRole('button', { name });

describe('365-Day Savings Challenge', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 8, 10) });
    vi.spyOn(authHook, 'useAuth').mockReturnValue({ user: { id: 'u1', username: 'ayush' }, space: { id: 's1', name: 'My Space' }, isAuthenticated: true, isLoading: false });
    vi.spyOn(spendwiseApi, 'getChallenge').mockResolvedValue(challenge([1]));
    return () => vi.useRealTimers();
  });

  it('shows 365 numbered boxes and the figures of the year', async () => {
    await open();
    const boxes = within(screen.getByRole('list', { name: 'Boxes of 2027' })).getAllByRole('button');
    expect(boxes.map((item) => item.textContent)).toEqual(Array.from({ length: 365 }, (_, index) => String(index + 1)));
    expect(figures()).toEqual(['₹1', '1', '364', '₹66,794']);
    expect(screen.getByText('0.3%')).toBeDefined();
    expect(screen.getByRole('progressbar', { name: 'Completed boxes' }).getAttribute('aria-valuenow')).toBe('1');
    expect(screen.getByRole('link', { name: '365-Day Challenge' }).getAttribute('aria-current')).toBe('page');
  });

  it('completes any box with one click, once', async () => {
    const user = await open();
    let finish;
    vi.spyOn(spendwiseApi, 'completeChallengeBox').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await user.click(box('Save ₹50'));
    await user.click(box('Save ₹50')); // while the first click is on its way
    finish(challenge([1, 50]));
    const done = await screen.findByRole('button', { name: '₹50 saved on Jan 5' });
    expect(done.classList.contains('challenge-box--done')).toBe(true);
    expect(figures()).toEqual(['₹51', '2', '363', '₹66,744']);
    expect(screen.getByText('₹50 added')).toBeDefined();
    await user.click(done);
    expect(spendwiseApi.completeChallengeBox).toHaveBeenCalledTimes(1);
    expect(spendwiseApi.completeChallengeBox).toHaveBeenCalledWith(2027, 50);
  });

  it('keeps every box when answers overtake each other', async () => {
    const user = await open();
    const finish = {};
    vi.spyOn(spendwiseApi, 'completeChallengeBox').mockImplementation((_, number) => new Promise((resolve) => (finish[number] = resolve)));
    await user.click(box('Save ₹2'));
    await user.click(box('Save ₹3'));
    finish[3](challenge([1, 2, 3]));
    await waitFor(() => expect(figures()[0]).toBe('₹6'));
    finish[2](challenge([1, 2]));
    await screen.findByText('₹2 added');
    expect(figures()[0]).toBe('₹6');
  });

  it('shows a box that was completed elsewhere, and leaves it open when saving fails', async () => {
    const user = await open();
    vi.spyOn(spendwiseApi, 'completeChallengeBox').mockRejectedValueOnce({ response: { status: 409, data: { message: 'Box 50 is already completed' } } }).mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    spendwiseApi.getChallenge.mockResolvedValue(challenge([1, 50]));
    await user.click(box('Save ₹50'));
    expect(await screen.findByText('Box 50 is already completed')).toBeDefined();
    await screen.findByRole('button', { name: '₹50 saved on Jan 5' });
    await user.click(box('Save ₹60'));
    expect(await screen.findByText('₹60 not added')).toBeDefined();
    expect(box('Save ₹60').getAttribute('aria-disabled')).toBe('false');
    expect(figures()[0]).toBe('₹51');
  });

  it('opens earlier years to read only', async () => {
    const user = await open();
    vi.spyOn(spendwiseApi, 'completeChallengeBox');
    spendwiseApi.getChallenge.mockImplementation(async (year) => (year === 2026 ? challenge([365], { year, canComplete: false }) : challenge([1])));
    await user.click(box('Open 2026'));
    expect(await screen.findByText('2026 is read-only.')).toBeDefined();
    expect(figures()).toEqual(['₹365', '1', '364', '₹66,430']);
    await user.click(box('Save ₹1'));
    expect(spendwiseApi.completeChallengeBox).not.toHaveBeenCalled();
    await user.click(box('Open 2027'));
    await waitFor(() => expect(figures()[0]).toBe('₹1'));
  });

  it('falls back to this year when the address names another one', async () => {
    await open('?year=2031');
    expect(spendwiseApi.getChallenge).toHaveBeenCalledWith(2027);
  });

  it('shows 0% and 100% only when they are exact', () => {
    expect([0, 100 / 365, (3 / 365) * 100, 50, (364 / 365) * 100, 100].map(formatPercent)).toEqual(['0%', '0.3%', '0.8%', '50.0%', '99.7%', '100%']);
  });
});
