import { plural } from '../../spendwise/utils/format.js';
import { formatRate, HABIT_TYPES } from '../utils/habits.js';
import { FlameIcon } from './HabitIcons.jsx';

export function HabitStats({ habit, isClosed }) {
  const { stats, type, year } = habit;
  const { totals } = HABIT_TYPES[type];
  const recorded = stats.successful + stats.unsuccessful;

  return (
    <section className="habit-stats" aria-label={`${year} in numbers`}>
      <div className="habit-stats__streak">
        <FlameIcon size={36} />
        <div>
          <p className="habit-stats__value">{plural(stats.currentStreak, 'day')}</p>
          <p className="habit-stats__label">{isClosed ? 'Streak on December 31' : 'Current streak'}</p>
        </div>
      </div>
      <dl className="habit-stats__figures">
        <div>
          <dt>Longest streak</dt>
          <dd>{plural(stats.longestStreak, 'day')}</dd>
        </div>
        <div>
          <dt>{recorded === 0 ? 'Success' : `Success, of ${plural(recorded, 'recorded day')}`}</dt>
          <dd>{formatRate(stats.successRate)}</dd>
        </div>
        {[
          ['S', totals.successful, stats.successful],
          ['F', totals.unsuccessful, stats.unsuccessful],
          ['U', 'Days unrecorded', stats.unrecorded]
        ].map(([state, label, value]) => (
          <div key={state}>
            <dt>
              <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
              {label}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
