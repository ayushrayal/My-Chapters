import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import { AppRoutes } from '../../../routes/AppRoutes.jsx';
import { getLocalDateString } from '../../../utils/date-utils.js';
import * as authHook from '../../auth/hooks/useAuth.js';
import { yearlyGoalsApi } from '../services/yearlygoals.api.js';

const today = getLocalDateString();
const year = Number(today.slice(0, 4));

const item = (id, level, title, { children = [], done = false, ...rest } = {}) => ({
  id,
  title,
  level,
  description: '',
  targetDate: null,
  createdAt: new Date().toISOString(),
  isCompleted: done,
  progress: done ? 100 : 0,
  completedDate: done ? today : null,
  completedTime: done ? '00:00' : null,
  status: done ? 'COMPLETED' : 'ACTIVE',
  children,
  ...rest
});
const driving = (change = {}) => ({
  ...item('g1', undefined, 'Learn Driving', {
    progress: 25,
    children: [
      item('t1', 'TASK', 'Traffic Rules', {
        progress: 50,
        children: [
          item('s1', 'SUBTASK', 'Road Signs', { done: true }),
          item('s2', 'SUBTASK', 'Speed Limits', { children: [item('m1', 'MINI_TASK', 'City limits')] })
        ]
      }),
      item('t2', 'TASK', 'Practice', { description: 'Every Sunday' })
    ]
  }),
  year,
  reflection: '',
  ...change
});
const finished = (change) => driving({ isCompleted: true, progress: 100, status: 'COMPLETED', completedDate: today, completedTime: '00:00', ...change });
const workspace = (goals, change = {}) => ({
  year,
  currentYear: year,
  canEdit: true,
  canComplete: true,
  completionDeadline: null,
  overview: { totalGoals: goals.length, completedGoals: 0, activeGoals: goals.length, totalTasks: 2, completedTasks: 0, progress: 25 },
  goals,
  ...change
});

const open = (path = '/goals') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </ToastProvider>
  );
const heading = (name) => screen.findByRole('heading', { name }, { timeout: 4000 });
const dialog = () => screen.getByRole('dialog');
const dialogButton = (name) => within(dialog()).getByRole('button', { name });

describe('Yearly Goals page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authHook, 'useAuth').mockReturnValue({
      user: { id: 'u1', username: 'ayush' },
      space: { id: 's1', name: 'My Space' },
      isAuthenticated: true,
      isLoading: false
    });
    vi.spyOn(yearlyGoalsApi, 'getYears').mockResolvedValue({ currentYear: year, years: [year, year - 1] });
    vi.spyOn(yearlyGoalsApi, 'getWorkspace').mockResolvedValue(workspace([driving()]));
  });

  it('shows the year at a glance and one list of goals, closed at first', async () => {
    open();
    await heading('Learn Driving');
    expect(yearlyGoalsApi.getWorkspace).toHaveBeenCalledWith(year);
    const overview = screen.getByRole('region', { name: `${year} overview` });
    expect(within(overview).getByText('25%')).toBeDefined();
    expect(within(overview).getByText('Total tasks').nextSibling.textContent).toBe('2');
    expect(screen.queryByText('Traffic Rules')).toBeNull();
  });

  it('opens the hierarchy step by step or all at once', async () => {
    const user = userEvent.setup();
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Show tasks of Learn Driving' }));
    expect(screen.getByText('Every Sunday')).toBeDefined();
    expect(screen.queryByText('Road Signs')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Traffic Rules, task, 50%/ }));
    expect(screen.getByText('Road Signs')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('City limits')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('Traffic Rules')).toBeNull();
  });

  it('has a checkbox only where something can be ticked, and nothing to add in a mini-task', async () => {
    const user = userEvent.setup();
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
      'Road Signs, subtask',
      'City limits, mini-task',
      'Practice, task'
    ]);
    await user.click(screen.getByRole('button', { name: 'Options for City limits' }));
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual(['Edit', 'Delete']);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Options for Road Signs' }));
    expect(screen.getByRole('menuitem', { name: 'Add mini-task' })).toBeDefined();
  });

  it('adds a goal and goes straight on to its tasks', async () => {
    const user = userEvent.setup();
    const fresh = { ...item('g2', undefined, 'Learn Guitar'), year, reflection: '' };
    yearlyGoalsApi.getWorkspace.mockResolvedValueOnce(workspace([])).mockResolvedValue(workspace([fresh]));
    vi.spyOn(yearlyGoalsApi, 'createGoal').mockResolvedValue(fresh);
    vi.spyOn(yearlyGoalsApi, 'addTask').mockImplementation(async () => {
      const updated = { ...fresh, children: [item('t9', 'TASK', 'Chords')] };
      yearlyGoalsApi.getWorkspace.mockResolvedValue(workspace([updated]));
      return updated;
    });
    open();
    await user.click(await screen.findByRole('button', { name: 'Add your first goal' }, { timeout: 4000 }));
    await user.click(dialogButton('Add goal'));
    expect(within(dialog()).getByText('Enter a title')).toBeDefined();
    await user.type(within(dialog()).getByLabelText(/^Title/), ' Learn Guitar ');
    await user.click(dialogButton('Add goal'));
    const input = await screen.findByLabelText('New task in Learn Guitar');
    expect(yearlyGoalsApi.createGoal.mock.calls[0][0]).toMatchObject({ title: 'Learn Guitar', targetDate: null, description: '' });
    await user.type(input, 'Chords{Enter}');
    expect(await screen.findByText('Chords')).toBeDefined();
    expect(yearlyGoalsApi.addTask).toHaveBeenCalledWith('g2', { title: 'Chords', requestId: expect.any(String) });
    expect(input.value).toBe(''); // ready for the next one
  });

  it('keeps the typed title when adding fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'addChild').mockRejectedValue({ response: { status: 500, data: { message: 'Server is busy' } } });
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('button', { name: 'Add subtask to Practice' }));
    await user.type(screen.getByLabelText('New subtask in Practice'), 'Parking{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('Server is busy');
    expect(screen.getByLabelText('New subtask in Practice').value).toBe('Parking');
  });

  it('completes with the current date and time by default', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'completeItem').mockResolvedValue(driving({ progress: 75 }));
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('checkbox', { name: 'Practice, task' }));
    await user.click(dialogButton('Mark as completed'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(yearlyGoalsApi.completeItem).toHaveBeenCalledWith('t2', { date: today, time: expect.stringMatching(/^\d{2}:\d{2}$/) });
  });

  it('completes on a chosen date and time', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'completeItem').mockResolvedValue(driving());
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('checkbox', { name: 'City limits, mini-task' }));
    await user.click(within(dialog()).getByRole('radio', { name: /Choose date/ }));
    for (const [field, option] of [['Hour', '12'], ['Minute', '00']]) {
      await user.click(within(dialog()).getByLabelText(field));
      await user.click(screen.getByRole('option', { name: option }));
    }
    await user.click(dialogButton('AM'));
    await user.click(within(dialog()).getByLabelText('Completed on'));
    // January 1 is always in the current year and never in the future
    while (!within(dialog()).queryByRole('group', { name: `January ${year}` })) await user.click(dialogButton('Previous month'));
    await user.click(dialogButton(new RegExp(`January 1, ${year}$`)));
    await user.click(dialogButton('Mark as completed'));
    await waitFor(() => expect(yearlyGoalsApi.completeItem).toHaveBeenCalledWith('m1', { date: `${year}-01-01`, time: '00:00' }));
  });

  it('reopens a completed item directly', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'reopenItem').mockResolvedValue(driving({ progress: 0 }));
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('checkbox', { name: 'Road Signs, subtask' }));
    expect(yearlyGoalsApi.reopenItem).toHaveBeenCalledWith('s1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('celebrates a finished goal once, with an optional reflection', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'completeItem').mockResolvedValue(finished());
    vi.spyOn(yearlyGoalsApi, 'saveReflection').mockResolvedValue(finished({ reflection: 'Worth it' }));
    open();
    await heading('Learn Driving');
    yearlyGoalsApi.getWorkspace.mockResolvedValue(workspace([finished()]));
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('checkbox', { name: 'Practice, task' }));
    await user.click(dialogButton('Mark as completed'));
    await heading('Goal completed');
    expect(dialogButton('Save reflection').disabled).toBe(true);
    await user.click(dialogButton('Skip'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(yearlyGoalsApi.saveReflection).not.toHaveBeenCalled();

    yearlyGoalsApi.getWorkspace.mockResolvedValue(workspace([finished({ reflection: 'Worth it' })]));
    await user.click(screen.getByRole('button', { name: 'Write a reflection' }));
    await user.type(screen.getByLabelText(/Your reflection/), 'Worth it');
    await user.click(dialogButton('Save reflection'));
    expect(await screen.findByText('Worth it')).toBeDefined();
    expect(yearlyGoalsApi.saveReflection).toHaveBeenCalledWith('g1', 'Worth it');
  });

  it('edits the title, date and note of an item', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'updateItem').mockResolvedValue(driving());
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('button', { name: 'Options for Practice' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const note = within(dialog()).getByLabelText(/^Note/);
    expect(note.value).toBe('Every Sunday');
    await user.clear(note);
    await user.click(dialogButton('Save changes'));
    await waitFor(() => expect(yearlyGoalsApi.updateItem).toHaveBeenCalledWith('t2', { title: 'Practice', targetDate: null, description: '' }));
  });

  it('says what a delete takes with it', async () => {
    const user = userEvent.setup();
    vi.spyOn(yearlyGoalsApi, 'deleteItem').mockResolvedValue(driving());
    open();
    await heading('Learn Driving');
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('button', { name: 'Options for Speed Limits' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(dialog().textContent).toContain('Delete “Speed Limits” and the 1 item inside it?');
    expect(dialog().textContent).toContain('“Traffic Rules” will then be completed');
    await user.click(dialogButton('Delete'));
    await waitFor(() => expect(yearlyGoalsApi.deleteItem).toHaveBeenCalledWith('s2'));
  });

  describe('previous years', () => {
    const past = (change) =>
      workspace([driving({ year: year - 1, reflection: 'Old thoughts' })], { year: year - 1, canEdit: false, canComplete: false, ...change });

    it('are read-only', async () => {
      const user = userEvent.setup();
      yearlyGoalsApi.getWorkspace.mockResolvedValue(past());
      open(`/goals/${year - 1}`);
      await heading('Learn Driving');
      expect(yearlyGoalsApi.getWorkspace).toHaveBeenCalledWith(year - 1);
      expect(screen.getByText(`${year - 1} is read-only.`)).toBeDefined();
      await user.click(screen.getByRole('button', { name: 'Expand all' }));
      expect(screen.getByText('Old thoughts')).toBeDefined();
      expect(screen.getAllByRole('checkbox').every((box) => box.disabled)).toBe(true);
      expect(screen.queryAllByRole('button', { name: /^Add|^Options|reflection/ })).toEqual([]);
    });

    it('accept only a completion inside that year during the first days of January', async () => {
      const user = userEvent.setup();
      yearlyGoalsApi.getWorkspace.mockResolvedValue(past({ canComplete: true, completionDeadline: `${year}-01-03` }));
      vi.spyOn(yearlyGoalsApi, 'completeItem').mockResolvedValue(driving({ year: year - 1 }));
      open(`/goals/${year - 1}`);
      await heading('Learn Driving');
      expect(screen.getByText(/Until January 3 you can still mark work as completed/)).toBeDefined();
      await user.click(screen.getByRole('button', { name: 'Expand all' }));
      expect(screen.getByRole('checkbox', { name: 'Road Signs, subtask' }).disabled).toBe(true); // no reopening
      await user.click(screen.getByRole('checkbox', { name: 'Practice, task' }));
      expect(within(dialog()).queryByRole('radio')).toBeNull();
      await user.click(dialogButton('Mark as completed'));
      await waitFor(() =>
        expect(yearlyGoalsApi.completeItem).toHaveBeenCalledWith('t2', { date: `${year - 1}-12-31`, time: expect.any(String) })
      );
    });

    it('can be reached from the year switcher, and unknown years lead back to the current one', async () => {
      const user = userEvent.setup();
      open(`/goals/${year + 1}`);
      await heading('Learn Driving');
      expect(yearlyGoalsApi.getWorkspace).toHaveBeenCalledWith(year);
      yearlyGoalsApi.getWorkspace.mockResolvedValue(past());
      await user.click(await screen.findByRole('button', { name: `Open ${year - 1}` }));
      expect(await screen.findByText(`${year - 1} is read-only.`)).toBeDefined();
    });
  });

  it('needs a signed-in user', async () => {
    authHook.useAuth.mockReturnValue({ user: null, space: null, isAuthenticated: false, isLoading: false });
    open();
    await heading(/welcome back/i);
    expect(yearlyGoalsApi.getWorkspace).not.toHaveBeenCalled();
  });
});
