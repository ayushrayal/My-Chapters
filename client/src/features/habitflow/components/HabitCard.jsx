import { Link } from 'react-router-dom';
import { describeWeekdays, formatRate, HABIT_TYPES } from '../utils/habits.js';
import { FlameIcon } from './HabitIcons.jsx';
import { TypeTag } from './TypeTag.jsx';
import { YearMap } from './YearHeatmap.jsx';

/** A habit's year on the overview. The whole card opens its page. */
export function HabitCard({ habit, today, to }) {
  const { name, type, year, stats, weekdays } = habit;
  const isClosed = !today.startsWith(`${year}-`);
  const { totals } = HABIT_TYPES[type];

  return (
    <article className="habit-card">
      <div className="habit-card__head">
        <div className="habit-card__about">
          <h3 className="habit-card__name">
            <Link to={to}>{name}</Link>
          </h3>
          <p className="habit-card__meta">
            <TypeTag type={type} />
            {/* The days may have changed since a closed year */}
            {!isClosed && <span>{describeWeekdays(weekdays)}</span>}
          </p>
        </div>
        <dl className="habit-card__figures">
          <div>
            <dt>{isClosed ? 'Longest streak' : 'Streak'}</dt>
            <dd>
              <FlameIcon size={18} />
              {isClosed ? stats.longestStreak : stats.currentStreak}
            </dd>
          </div>
          <div>
            <dt>Success</dt>
            <dd>{formatRate(stats.successRate)}</dd>
          </div>
        </dl>
      </div>
      <YearMap
        year={year}
        days={habit.days}
        today={today}
        label={`${name} in ${year}. ${totals.successful}: ${stats.successful}. ${totals.unsuccessful}: ${stats.unsuccessful}. Unrecorded: ${stats.unrecorded}.`}
      />
    </article>
  );
}
