import { HABIT_TYPES } from '../utils/habits.js';

/** The year so far in one bar: successful, unsuccessful and unrecorded days, in proportion. */
export function HabitProgress({ habit }) {
  const { stats, type } = habit;
  const { results } = HABIT_TYPES[type];
  const parts = [
    ['S', stats.successful, results.SUCCESSFUL],
    ['F', stats.unsuccessful, results.UNSUCCESSFUL],
    ['U', stats.unrecorded, 'Unrecorded']
  ];

  return (
    <div className="habit-progress">
      <div className="habit-progress__bar" aria-hidden="true">
        {parts.map(([state, count]) => count > 0 && <span key={state} className={`habit-cell--${state}`} style={{ flexGrow: count }} />)}
      </div>
      <ul className="habit-legend">
        {parts.map(([state, count, label]) => (
          <li key={state}>
            <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
            {count} {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
