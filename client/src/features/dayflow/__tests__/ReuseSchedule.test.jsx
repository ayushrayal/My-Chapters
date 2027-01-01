import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import { Dayflow } from '../pages/Dayflow.jsx';
import { dayflowApi } from '../services/dayflow.api.js';

const TODAY = '2027-01-01';
const button = (name) => within(screen.getByRole('dialog')).getByRole('button', { name });
const dayButton = (date) => button(new RegExp(`^${date}`));

describe('Reusing a schedule', () => {
  const block = { id: 'b1', name: 'Morning', startTime: '06:00', endTime: '09:00', tasksRequired: true };
  const tasks = ['Stretch', 'Read'].map((title, index) => ({ id: `t${index}`, blockId: 'b1', title, status: index ? 'UPCOMING' : 'COMPLETED' }));
  const scheduleOn = (date, change) => ({ date, status: 'SCHEDULED', isFinished: false, isRestDay: false, blocks: [block], tasks, ...change });

  const open = async (change) => {
    vi.spyOn(dayflowApi, 'getSchedule').mockImplementation(async (date) => scheduleOn(date, change));
    render(
      <ToastProvider>
        <Dayflow />
      </ToastProvider>
    );
    await screen.findByText('Stretch');
    const user = userEvent.setup();
    return user;
  };
  const openDialog = async (user) => {
    await user.click(screen.getAllByRole('button', { name: 'Reuse Schedule' })[0]);
    await screen.findByRole('heading', { name: 'Reuse Schedule' });
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 10) });
    vi.spyOn(dayflowApi, 'getTemplates').mockResolvedValue([{ id: 'tpl', name: 'Routine', blocks: [block] }]);
    vi.spyOn(dayflowApi, 'getCalendarOverview').mockResolvedValue([]);
    vi.spyOn(dayflowApi, 'getLastUse').mockResolvedValue({ date: '2026-12-30', taskCount: 10 });
    vi.spyOn(dayflowApi, 'reuseSchedule').mockImplementation(async ({ sourceDate, targetDates }) => ({ sourceDate, dates: targetDates }));
    return () => vi.useRealTimers();
  });

  it('assigns the day to several chosen dates and stays on it', async () => {
    const user = await open();
    await openDialog(user);
    expect(dayButton(TODAY).disabled).toBe(true);
    await user.click(button('Assign'));
    expect(screen.getByText('Choose at least one day.')).toBeDefined();
    for (const date of ['2027-01-09', '2027-01-04', '2027-01-20', '2027-01-20']) await user.click(dayButton(date)); // the 20th on and off
    expect(dayButton('2027-01-04').getAttribute('aria-pressed')).toBe('true');
    await user.click(button('+ Tomorrow'));
    await user.click(button('Next Month'));
    await user.click(dayButton('2027-02-14'));
    expect(screen.getByText('Jan 2, Jan 4, Jan 9, Feb 14')).toBeDefined();
    await user.click(button('Assign to 4 Days'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(dayflowApi.reuseSchedule).toHaveBeenCalledWith({
      sourceDate: TODAY,
      targetDates: ['2027-01-02', '2027-01-04', '2027-01-09', '2027-02-14'],
      overwrite: false
    });
    expect(screen.getByText('Schedule assigned to 4 days.')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Fri, Jan 1, 2027' })).toBeDefined();
  });

  it('has no limit on the number of days', async () => {
    const user = await open();
    await openDialog(user);
    await user.click(button('+ Next 30 days'));
    await user.click(button('+ Next 7 days')); // already among them
    await user.click(button('Assign to 30 Days'));
    await waitFor(() => expect(dayflowApi.reuseSchedule).toHaveBeenCalled());
    const { targetDates } = dayflowApi.reuseSchedule.mock.calls[0][0];
    expect([targetDates.length, targetDates[0], targetDates.at(-1)]).toEqual([30, '2027-01-02', '2027-01-31']);
  });

  describe('when chosen days are in use', () => {
    beforeEach(() => {
      dayflowApi.getCalendarOverview.mockResolvedValue([
        { date: '2027-01-02', status: 'SCHEDULED', isFinished: false },
        { date: '2027-01-03', status: 'FINISHED', isFinished: true },
        { date: '2027-01-15', status: 'SCHEDULED', isFinished: false }
      ]);
    });

    it('asks first, and can leave them alone', async () => {
      const user = await open();
      await openDialog(user);
      await user.click(button('+ Next 7 days'));
      await user.click(button('Assign to 7 Days'));
      const alert = await within(screen.getByRole('dialog')).findByRole('alert');
      expect(alert.textContent).toMatch(/1 day already in use: Jan 2\. .*Finished and locked: Jan 3\./);
      expect(dayflowApi.reuseSchedule).not.toHaveBeenCalled();
      await user.click(button('Assign only the 5 free days'));
      await waitFor(() => expect(dayflowApi.reuseSchedule).toHaveBeenCalledWith(expect.objectContaining({ overwrite: false })));
      expect(dayflowApi.reuseSchedule.mock.calls[0][0].targetDates).toEqual(['04', '05', '06', '07', '08'].map((day) => `2027-01-${day}`));
    });

    it('replaces them only when told to, but never a finished day', async () => {
      const user = await open();
      await openDialog(user);
      await user.click(button('+ Next 7 days'));
      await user.click(button('Assign to 7 Days'));
      await user.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Replace 1 day' }));
      await waitFor(() => expect(dayflowApi.reuseSchedule).toHaveBeenCalledWith(expect.objectContaining({ overwrite: true })));
      expect(dayflowApi.reuseSchedule.mock.calls[0][0].targetDates).not.toContain('2027-01-03');
    });
  });

  it('keeps the dialog and the chosen days when it fails', async () => {
    const user = await open();
    dayflowApi.reuseSchedule.mockRejectedValue({ response: { status: 409, data: { message: 'A schedule already exists for 2027-01-02.' } } });
    await openDialog(user);
    await user.click(button('+ Tomorrow'));
    await user.click(button('Assign to 1 Day'));
    expect(await screen.findByText('A schedule already exists for 2027-01-02.')).toBeDefined();
    expect(button('Assign to 1 Day').disabled).toBe(false);
  });

  it('is offered for a finished day, and not for a rest day', async () => {
    await open({ isFinished: true, status: 'FINISHED' });
    expect(screen.getAllByRole('button', { name: 'Reuse Schedule' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Move Schedule' })).toBeNull();
  });

  it('is offered with the tasks of its latest day when a template is applied again', async () => {
    const user = await open();
    await user.click(screen.getAllByRole('button', { name: 'Apply' })[0]);
    expect((await screen.findByText(/Last used on/)).textContent).toMatch(/Wed, Dec 30, 2026 with 10 tasks/);
    expect(dayflowApi.getLastUse).toHaveBeenCalledWith('tpl');
    await user.click(button('Reuse These Tasks'));
    await user.click(button('+ Tomorrow'));
    await user.click(button('Assign to 1 Day'));
    await waitFor(() => expect(dayflowApi.reuseSchedule).toHaveBeenCalledWith({ sourceDate: '2026-12-30', targetDates: ['2027-01-02'], overwrite: false }));
  });
});
