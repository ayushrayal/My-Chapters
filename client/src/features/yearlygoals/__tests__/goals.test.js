import { describe, expect, it } from 'vitest';
import { describeDates, expandableIds, filterGoals, findParent, formatPercent, NO_FILTERS } from '../utils/goals.js';

const today = '2026-06-15';
let nextId = 0;
/** Local noon, so the calendar day is the same in every timezone. */
const node = (title, { created = '2026-01-10', done = null, status, children = [], level = 'TASK', ...rest } = {}) => ({
  id: `n${++nextId}`,
  title,
  level,
  createdAt: new Date(`${created}T12:00:00`).toISOString(),
  completedDate: done,
  completedTime: done && '10:00',
  isCompleted: Boolean(done),
  status: status || (done ? 'COMPLETED' : 'ACTIVE'),
  targetDate: null,
  children,
  ...rest
});
const goal = (title, options) => node(title, { ...options, level: null });
const titles = (nodes) => nodes.flatMap((item) => [item.title, ...titles(item.visibleChildren || item.children)]);
const filter = (goals, change) => titles(filterGoals(goals, { ...NO_FILTERS, ...change }, today));

describe('Yearly goals helpers', () => {
  it('shows 0% and 100% only when they are true', () => {
    const percent = (progress, isCompleted = false) => formatPercent({ progress, isCompleted });
    expect([0, 0.2, 25 / 3, 100 / 3, 200 / 3, 99.7].map((value) => percent(value))).toEqual(['0%', '1%', '8%', '33%', '67%', '99%']);
    expect(percent(100, true)).toBe('100%');
    expect(formatPercent({ progress: 100 })).toBe('100%');
  });

  it('describes when something is due or done', () => {
    const text = (options) => describeDates(node('x', options), today)?.text;
    expect(text({})).toBeUndefined();
    expect(text({ targetDate: today })).toBe('Due today');
    expect(text({ targetDate: '2026-06-16' })).toBe('Due Jun 16, in 1 day');
    expect(text({ targetDate: '2026-09-01' })).toBe('Due Sep 1');
    expect(text({ targetDate: '2026-06-14' })).toBe('Was due Jun 14');
    expect(text({ targetDate: '2026-06-14', done: '2026-06-13' })).toBe('Done Jun 13, 10:00 AM');
  });

  it('finds parents and everything that can be expanded', () => {
    const mini = node('mini');
    const subtask = node('subtask', { children: [mini] });
    const task = node('task', { children: [subtask] });
    const main = goal('goal', { children: [task, node('leaf')] });
    expect(findParent(main, mini.id)).toBe(subtask);
    expect(findParent(main, task.id)).toBe(main);
    expect(findParent(main, main.id)).toBeNull();
    expect(expandableIds([main])).toEqual([main.id, task.id, subtask.id]);
  });

  describe('filters', () => {
    const goals = [
      goal('Driving', {
        children: [
          node('Rules', {
            status: 'PENDING',
            children: [node('Signs', { done: '2026-06-02' }), node('Limits', { status: 'INCOMPLETE', created: '2026-06-01' })]
          }),
          node('Practice')
        ]
      }),
      goal('Guitar', { done: '2026-06-10', created: '2026-06-03', children: [node('Chords', { done: '2026-06-10' }), node('Songs', { done: '2026-03-01' })] }),
      goal('Late', { status: 'INCOMPLETE' })
    ];

    it('shows everything by default', () => {
      expect(filterGoals(goals, NO_FILTERS, today)).toEqual(goals);
    });

    it('separates completed goals from the rest, and keeps overdue goals with the active ones', () => {
      expect(filterGoals(goals, { ...NO_FILTERS, goals: 'COMPLETED' }, today).map((item) => item.title)).toEqual(['Guitar']);
      expect(filterGoals(goals, { ...NO_FILTERS, goals: 'ACTIVE' }, today).map((item) => item.title)).toEqual(['Driving', 'Late']);
    });

    it('finds tasks at every level and keeps what they belong to', () => {
      expect(filter(goals, { tasks: 'INCOMPLETE' })).toEqual(['Driving', 'Rules', 'Limits']);
      expect(filter(goals, { tasks: 'ACTIVE' })).toEqual(['Driving', 'Rules', 'Practice']); // Active includes Pending
      expect(filter(goals, { tasks: 'COMPLETED' })).toEqual(['Driving', 'Rules', 'Signs', 'Guitar', 'Chords', 'Songs']);
      expect(filter(goals, { tasks: 'COMPLETED', goals: 'ACTIVE' })).toEqual(['Driving', 'Rules', 'Signs']);
    });

    it('keeps the full list of children, which decides how an item behaves', () => {
      const [driving] = filterGoals(goals, { ...NO_FILTERS, tasks: 'INCOMPLETE' }, today);
      expect(driving.children).toHaveLength(2);
      expect(driving.visibleChildren).toHaveLength(1);
    });

    it('uses the stored creation and completion dates', () => {
      expect(filter(goals, { dates: 'COMPLETED_MONTH' })).toEqual(['Driving', 'Rules', 'Signs', 'Guitar', 'Chords']);
      expect(filter(goals, { dates: 'CREATED_MONTH' })).toEqual(['Driving', 'Rules', 'Limits', 'Guitar']);
      const march = { dates: 'CUSTOM', basis: 'COMPLETED', from: '2026-03-01', to: '2026-03-01' };
      expect(filter(goals, march)).toEqual(['Guitar', 'Songs']);
      expect(filter(goals, { ...march, to: '' })).toEqual(['Driving', 'Rules', 'Signs', 'Guitar', 'Chords', 'Songs']);
      expect(filterGoals(goals, { ...NO_FILTERS, dates: 'CUSTOM' }, today)).toHaveLength(3);
    });
  });
});
