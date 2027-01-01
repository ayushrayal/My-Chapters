import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import { AppRoutes } from '../../../routes/AppRoutes.jsx';
import { addDaysToDateString, getLocalDateString } from '../../../utils/date-utils.js';
import * as authHook from '../../auth/hooks/useAuth.js';
import { habitflowApi } from '../services/habitflow.api.js';
import { dateAt, dayIndex } from '../utils/habits.js';

const YEAR = 2027;
const TODAY = '2027-01-08'; // a Friday
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/** A habit as the server sends it. `days` covers January 1 to 8; the rest of the year is to come. */
const habit = (change = {}) => {
  const { days = 'SSSSUUUP', year = YEAR, ...rest } = change;
  const count = (letter) => [...days].filter((item) => item === letter).length;
  const figures = { successful: count('S'), unsuccessful: count('F'), unrecorded: count('U') };
  const recorded = figures.successful + figures.unsuccessful;
  const successRate = recorded ? (figures.successful / recorded) * 100 : null;
  return {
    id: 'h1',
    name: 'Daily Walking',
    description: '',
    type: 'BUILD',
    startDate: `${YEAR}-01-01`,
    weekdays: EVERY_DAY,
    lastYear: null,
    year,
    days: days.padEnd(365, 'C'),
    reasons: {},
    stats: { ...figures, successRate, currentStreak: 2, longestStreak: 4 },
    months: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      ...(index === 0 ? { ...figures, successRate } : { successful: 0, unsuccessful: 0, unrecorded: 0, successRate: null })
    })),
    ...rest
  };
};
const alcohol = (change) => habit({ id: 'h2', name: 'Avoid Alcohol', type: 'QUIT', ...change });
const yearOf = (habits, change) => ({ year: YEAR, currentYear: YEAR, firstYear: YEAR, canEdit: true, habits, ...change });

const open = (path = '/habitflow') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </ToastProvider>
  );
const heading = (name) => screen.findByRole('heading', { name }, { timeout: 4000 });
const row = (name) => within(screen.getByRole('region', { name: /today|january/i })).getByText(name).closest('li');
const button = (name, container = document.body) => within(container).getByRole('button', { name });

describe('HabitFlow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 8, 10) });
    vi.spyOn(authHook, 'useAuth').mockReturnValue({
      user: { id: 'u1', username: 'ayush' },
      space: { id: 's1', name: 'My Space' },
      isAuthenticated: true,
      isLoading: false
    });
    vi.spyOn(habitflowApi, 'getYear').mockResolvedValue(yearOf([habit(), alcohol()]));
    return () => vi.useRealTimers();
  });

  it('uses the local date', () => expect(getLocalDateString()).toBe(TODAY));

  describe('daily check-in', () => {
    it("lists today's habits with the words of their type", async () => {
      open();
      await heading('Today');
      expect(screen.getByText('0 of 2 checked in')).toBeDefined();
      expect(button('Done', row('Daily Walking'))).toBeDefined();
      expect(button('Not Done', row('Daily Walking'))).toBeDefined();
      expect(button('Avoided', row('Avoid Alcohol'))).toBeDefined();
      expect(button('Did It', row('Avoid Alcohol'))).toBeDefined();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('records a success with one tap, without asking for a reason', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'saveCheckIn').mockResolvedValue(habit({ days: 'SSSSUUUS' }));
      open();
      await heading('Today');
      await user.click(button('Done', row('Daily Walking')));
      expect(habitflowApi.saveCheckIn).toHaveBeenCalledWith('h1', TODAY, { result: 'SUCCESSFUL', reason: undefined });
      expect(await screen.findByText('1 of 2 checked in')).toBeDefined();
      expect(button('Done', row('Daily Walking')).getAttribute('aria-pressed')).toBe('true');
      expect(within(row('Daily Walking')).queryByRole('textbox')).toBeNull();
    });

    it('offers one optional reason after an unsuccessful day, and can be corrected', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'saveCheckIn')
        .mockResolvedValueOnce(alcohol({ days: 'SSSSUUUF' }))
        .mockResolvedValueOnce(alcohol({ days: 'SSSSUUUF', reasons: { [TODAY]: 'Friends' } }))
        .mockResolvedValueOnce(alcohol({ days: 'SSSSUUUS' }));
      open();
      await heading('Today');
      await user.click(button('Did It', row('Avoid Alcohol')));
      await user.type(await screen.findByLabelText(/Why did you do it\?/), 'Friends');
      await user.click(button('Save', row('Avoid Alcohol')));
      expect(habitflowApi.saveCheckIn).toHaveBeenLastCalledWith('h2', TODAY, { result: 'UNSUCCESSFUL', reason: 'Friends' });
      expect(await within(row('Avoid Alcohol')).findByText('Saved')).toBeDefined();

      await user.click(button('Avoided', row('Avoid Alcohol')));
      await waitFor(() => expect(screen.queryByLabelText(/Why did you do it\?/)).toBeNull());
      expect(habitflowApi.saveCheckIn).toHaveBeenLastCalledWith('h2', TODAY, { result: 'SUCCESSFUL', reason: undefined });
    });

    it('goes back to a forgotten day and records it on that date', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'saveCheckIn').mockResolvedValue(habit({ days: 'SSSSSUUP' }));
      open();
      await heading('Today');
      expect(screen.getByText('3 earlier days to fill in')).toBeDefined();
      await user.click(button('Jan 5'));
      await heading('Tuesday, January 5');
      expect(within(row('Daily Walking')).getByText('Unrecorded')).toBeDefined();
      await user.click(button('Done', row('Daily Walking')));
      expect(habitflowApi.saveCheckIn).toHaveBeenCalledWith('h1', '2027-01-05', { result: 'SUCCESSFUL', reason: undefined });
      await user.click(button('Previous day'));
      await heading('Monday, January 4');
      await user.click(button('Back to today'));
      expect(button('Next day').disabled).toBe(true);
    });

    it('says when everything is done, and which habits have the day off', async () => {
      habitflowApi.getYear.mockResolvedValue(yearOf([habit({ days: 'SSSSSSSS' }), alcohol({ days: 'NNNNNNNN', weekdays: [1] })]));
      open();
      await heading('Today');
      expect(screen.getByText('All checked in for today.')).toBeDefined();
      expect(screen.getByText('Not scheduled:').parentElement.textContent).toBe('Not scheduled: Avoid Alcohol');
    });

    it('keeps the day open and says so when saving fails', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'saveCheckIn').mockRejectedValue({ code: 'ERR_NETWORK', message: 'Network Error' });
      open();
      await heading('Today');
      await user.click(button('Done', row('Daily Walking')));
      expect(await screen.findByText('Not saved for Jan 8')).toBeDefined();
      expect(button('Done', row('Daily Walking')).getAttribute('aria-pressed')).toBe('false');
    });
  });

  describe('creating a habit', () => {
    it('starts today and runs every day unless changed', async () => {
      const user = userEvent.setup();
      habitflowApi.getYear.mockResolvedValue(yearOf([]));
      vi.spyOn(habitflowApi, 'createHabit').mockResolvedValue(habit({ days: 'XXXXXXXP', startDate: TODAY }));
      open();
      await user.click(await screen.findByRole('button', { name: 'Add your first habit' }, { timeout: 4000 }));
      await user.click(button('Create habit'));
      expect(screen.getByText('Enter a name')).toBeDefined();
      await user.type(screen.getByLabelText(/Habit name/), ' Daily Walking ');
      await user.click(button('Create habit'));
      expect(habitflowApi.createHabit).toHaveBeenCalledWith({
        name: 'Daily Walking',
        description: '',
        type: 'BUILD',
        startDate: TODAY,
        weekdays: EVERY_DAY,
        requestId: expect.any(String)
      });
      await heading('Today');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('takes a Quit habit with a custom start date and weekdays', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'createHabit').mockResolvedValue(alcohol({ id: 'h3', name: 'Avoid Smoking' }));
      open();
      await heading('Today');
      await user.click(button('New habit'));
      await user.click(screen.getByRole('radio', { name: /Quit/ }));
      await user.type(screen.getByLabelText(/Habit name/), 'Avoid Smoking');
      await user.click(screen.getByRole('radio', { name: /Custom date/ }));
      await user.click(screen.getByLabelText('Start on'));
      await user.click(button('Monday, January 4, 2027'));
      await user.click(screen.getByRole('radio', { name: /Custom days/ }));
      await user.click(button('Create habit'));
      expect(screen.getByText('Choose at least one day')).toBeDefined();
      for (const day of ['Friday', 'Monday', 'Wednesday']) await user.click(button(day));
      await user.click(button('Create habit'));
      expect(habitflowApi.createHabit).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Avoid Smoking', type: 'QUIT', startDate: '2027-01-04', weekdays: [1, 3, 5] })
      );
    });
  });

  describe("a habit's page", () => {
    const cell = (date) => document.querySelector(`[data-date="${date}"]`);

    it('is opened from the overview, where every habit has its own figures', async () => {
      const user = userEvent.setup();
      habitflowApi.getYear.mockResolvedValue(yearOf([habit({ days: 'SSSFUUUP' }), alcohol()]));
      open();
      await heading('Today');
      const cards = screen.getAllByRole('article');
      expect(cards.map((card) => within(card).getByText('Success').nextSibling.textContent)).toEqual(['75%', '100%']);
      expect(within(cards[0]).getByRole('img', { name: 'Daily Walking in 2027. Days done: 3. Days not done: 1. Unrecorded: 3.' })).toBeDefined();
      await user.click(within(cards[0]).getByRole('link', { name: 'Daily Walking' }));
      await heading('2027, day by day');
    });

    it('has a square for every day, with its own colour for each state', async () => {
      habitflowApi.getYear.mockResolvedValue(yearOf([alcohol({ days: 'SFUNSSSP', reasons: { '2027-01-02': 'Friends' } })]));
      open('/habitflow/habits/h2');
      await heading('Avoid Alcohol');
      expect(document.querySelectorAll('[data-date]')).toHaveLength(365);
      const states = { '2027-01-01': 'S', '2027-01-02': 'F', '2027-01-03': 'U', '2027-01-04': 'N', [TODAY]: 'P', '2027-12-31': 'C' };
      for (const [date, state] of Object.entries(states)) expect(cell(date).classList.contains(`habit-cell--${state}`)).toBe(true);
      expect(cell('2027-01-02').getAttribute('aria-label')).toBe('Sat, Jan 2, 2027: Did It');
      const stats = screen.getByRole('region', { name: '2027 in numbers' });
      expect(within(stats).getByText('Days avoided').nextSibling.textContent).toBe('4');
      expect(within(stats).getByText('Days I did it').nextSibling.textContent).toBe('1');
      expect(within(stats).getByText('Days unrecorded').nextSibling.textContent).toBe('1');
      expect(within(stats).getByText('80%')).toBeDefined();
    });

    it('shows figures for the months so far', async () => {
      open('/habitflow/habits/h1');
      await heading('Month by month');
      const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
      expect(rows.map((item) => [...item.cells].map((entry) => entry.textContent))).toEqual([['Jan', '', '4', '0', '3', '100%']]);
    });

    it('opens a day to add a check-in, and another to correct or remove one', async () => {
      const user = userEvent.setup();
      const first = alcohol({ days: 'SFUUSSSP', reasons: { '2027-01-02': 'Friends' } });
      habitflowApi.getYear.mockResolvedValue(yearOf([first]));
      vi.spyOn(habitflowApi, 'saveCheckIn').mockResolvedValue(first);
      vi.spyOn(habitflowApi, 'clearCheckIn').mockResolvedValue(alcohol({ days: 'SUUUSSSP' }));
      open('/habitflow/habits/h2');
      await heading('Avoid Alcohol');

      await user.click(cell('2027-01-03'));
      const dialog = screen.getByRole('dialog', { name: 'Sunday, January 3, 2027' });
      expect(within(dialog).getByText('Unrecorded')).toBeDefined();
      await user.click(button('Save check-in', dialog));
      expect(within(dialog).getByText('Choose what happened')).toBeDefined();
      await user.click(button('Avoided', dialog));
      await user.click(button('Save check-in', dialog));
      expect(habitflowApi.saveCheckIn).toHaveBeenCalledWith('h2', '2027-01-03', { result: 'SUCCESSFUL', reason: '' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

      await user.click(cell('2027-01-02'));
      expect(screen.getByLabelText(/Why did you do it\?/).value).toBe('Friends');
      await user.click(button('Remove this check-in'));
      expect(habitflowApi.clearCheckIn).toHaveBeenCalledWith('h2', '2027-01-02');
      await waitFor(() => expect(cell('2027-01-02').classList.contains('habit-cell--U')).toBe(true));
    });

    it('explains days that cannot be recorded', async () => {
      const user = userEvent.setup();
      habitflowApi.getYear.mockResolvedValue(yearOf([habit({ days: 'SNSSSSSP' })]));
      open('/habitflow/habits/h1');
      await heading('Daily Walking');
      for (const [date, text] of [['2027-01-02', /takes the day off/], ['2027-02-01', /once it arrives/]]) {
        await user.click(cell(date));
        expect(within(screen.getByRole('dialog')).getByText(text)).toBeDefined();
        expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Done' })).toBeNull();
        await user.click(button('Close'));
      }
    });

    it('can be walked with the arrow keys', async () => {
      const user = userEvent.setup();
      open('/habitflow/habits/h1');
      await heading('Daily Walking');
      cell(TODAY).focus();
      await user.keyboard('{ArrowLeft}');
      expect(document.activeElement).toBe(cell(addDaysToDateString(TODAY, -7)));
      await user.keyboard('{ArrowUp}{ArrowDown}{ArrowDown}'); // December 31 is another year
      expect(document.activeElement).toBe(cell(dateAt(YEAR, dayIndex(TODAY) - 5)));
    });

    it('edits only what has changed, and keeps the type once days are recorded', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'updateHabit').mockResolvedValue(habit({ name: 'Evening Walk' }));
      open('/habitflow/habits/h1');
      await heading('Daily Walking');
      await user.click(button('Edit'));
      expect(screen.getByRole('radio', { name: /Quit/ }).disabled).toBe(true);
      await user.clear(screen.getByLabelText(/Habit name/));
      await user.type(screen.getByLabelText(/Habit name/), 'Evening Walk');
      await user.click(button('Save changes'));
      expect(habitflowApi.updateHabit).toHaveBeenCalledWith('h1', { name: 'Evening Walk', description: '', startDate: '2027-01-01' });
    });

    it('asks before deleting', async () => {
      const user = userEvent.setup();
      vi.spyOn(habitflowApi, 'deleteHabit').mockResolvedValue({ id: 'h1', isHistoryKept: false });
      open('/habitflow/habits/h1');
      await heading('Daily Walking');
      await user.click(button('Delete'));
      expect(screen.getByText(/Delete “Daily Walking” and its 4 check-ins\?/)).toBeDefined();
      expect(habitflowApi.deleteHabit).not.toHaveBeenCalled();
      await user.click(button('Delete', screen.getByRole('dialog')));
      expect(habitflowApi.deleteHabit).toHaveBeenCalledWith('h1', 'delete');
      await heading('HabitFlow');
    });

    it('offers to keep closed years when deleting', async () => {
      const user = userEvent.setup();
      habitflowApi.getYear.mockResolvedValue(yearOf([habit({ startDate: '2025-03-01' })], { firstYear: 2025 }));
      vi.spyOn(habitflowApi, 'deleteHabit').mockResolvedValue({ id: 'h1', isHistoryKept: true });
      open('/habitflow/habits/h1');
      await heading('Daily Walking');
      await user.click(button('Delete'));
      expect(screen.getByRole('radio', { name: /Keep 2025 to 2026/ }).getAttribute('aria-checked')).toBe('true');
      await user.click(button('Delete', screen.getByRole('dialog')));
      expect(habitflowApi.deleteHabit).toHaveBeenCalledWith('h1', 'keep');
    });
  });

  describe('earlier years', () => {
    beforeEach(() => {
      const old = habit({ year: 2026, startDate: '2026-01-01', days: 'F'.padEnd(365, 'S'), reasons: { '2026-01-01': 'Busy schedule' } });
      habitflowApi.getYear.mockImplementation(async (year) =>
        year === 2026 ? yearOf([old], { year: 2026, firstYear: 2026, canEdit: false }) : yearOf([habit({ startDate: '2026-01-01' })], { firstYear: 2026 })
      );
    });

    it('can be opened from this year, and have nothing to change', async () => {
      const user = userEvent.setup();
      open();
      await heading('Today');
      await user.click(button('Open 2026'));
      expect(await screen.findByText('2026 is read-only.')).toBeDefined();
      expect(habitflowApi.getYear).toHaveBeenLastCalledWith(2026);
      expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'New habit' })).toBeNull();
      await user.click(button('Open 2027'));
      await heading('Today');
    });

    it("show a habit's recorded days without a form", async () => {
      const user = userEvent.setup();
      open('/habitflow/habits/h1/2026');
      await heading('2026, day by day');
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
      await user.click(document.querySelector('[data-date="2026-01-01"]'));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Not Done')).toBeDefined();
      expect(within(dialog).getByText('Busy schedule')).toBeDefined();
      expect(within(dialog).queryByRole('button', { name: 'Save changes' })).toBeNull();
    });

    it('a year that has not started leads back to this one', async () => {
      open('/habitflow/2030');
      await heading('Today');
      expect(habitflowApi.getYear).toHaveBeenLastCalledWith(YEAR);
    });
  });
});
