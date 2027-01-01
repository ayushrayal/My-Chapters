import { Link } from 'react-router-dom';
import { ChevronRightIcon } from '../../../components/common/Icons.jsx';
import { describeWeekdays, formatRate, isRecorded, stateOn } from '../utils/habits.js';
import { DayState } from './DayState.jsx';
import { FlameIcon } from './HabitIcons.jsx';
import { HabitProgress } from './HabitProgress.jsx';
import { TypeTag } from './TypeTag.jsx';

/** One habit on the overview: its key figures and today's saved result. Its page has the rest. */
export function HabitCard({ habit, today, to }) {
  const { name, type, year, stats, weekdays } = habit;
  const isClosed = !today.startsWith(`${year}-`);

  return (
    <article className="habit-card">
      <div className="habit-card__about">
        <h3 className="habit-card__name">{name}</h3>
        <p className="habit-card__meta">
          <TypeTag type={type} />
          {/* The days may have changed since a closed year */}
          {!isClosed && <span>{describeWeekdays(weekdays)}</span>}
        </p>
      </div>
      <dl className="habit-card__figures">
        <div>
          <dt>{isClosed ? 'Longest streak' : 'Current streak'}</dt>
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
      <HabitProgress habit={habit} />
      {!isClosed && isRecorded(stateOn(habit, today)) && (
        <div className="habit-card__today">
          <span>Today</span>
          <DayState habit={habit} date={today} />
        </div>
      )}
      <Link to={to} className="btn btn--secondary btn--md habit-card__open" aria-label={`View Details of ${name}`}>
        View Details
        <ChevronRightIcon size={16} />
      </Link>
    </article>
  );
}
