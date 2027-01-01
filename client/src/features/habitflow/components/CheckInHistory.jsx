import { useState } from 'react';
import { SegmentedFilter } from '../../../components/common/FilterControl/SegmentedFilter.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { DAY, HABIT_TYPES, recordedDates, stateOn } from '../utils/habits.js';
import { DayState } from './DayState.jsx';

const SHOWN_DAYS = 10;

/** Every saved check-in of the year with its reason, newest first. */
export function CheckInHistory({ habit }) {
  const [filter, setFilter] = useState('all');
  const [isExpanded, setIsExpanded] = useState(false);
  const all = recordedDates(habit);
  const unsuccessful = all.filter((date) => stateOn(habit, date) === DAY.UNSUCCESSFUL);
  const dates = filter === 'all' ? all : unsuccessful;
  const shown = isExpanded ? dates : dates.slice(0, SHOWN_DAYS);

  return (
    <section className="habit-panel" aria-labelledby="habit-history">
      <div className="habit-panel__head">
        <h2 id="habit-history" className="habit-panel__title">
          Check-in history
        </h2>
        {all.length > 0 && (
          <SegmentedFilter
            ariaLabel="Shown check-ins"
            className="habit-log__filter"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'All', badge: all.length },
              { id: 'unsuccessful', label: HABIT_TYPES[habit.type].results.UNSUCCESSFUL, badge: unsuccessful.length }
            ]}
          />
        )}
      </div>
      {dates.length === 0 && <p className="habit-note">{all.length === 0 ? 'No check-ins saved yet.' : 'None so far.'}</p>}
      {dates.length > 0 && (
        <ul className="habit-log">
          {shown.map((date) => (
            <li key={date}>
              <time dateTime={date}>{formatDisplayDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}</time>
              <DayState habit={habit} date={date} isLockShown={false} />
            </li>
          ))}
        </ul>
      )}
      {shown.length < dates.length && (
        <button type="button" className="habit-chip habit-log__more" onClick={() => setIsExpanded(true)}>
          Show all {dates.length}
        </button>
      )}
    </section>
  );
}
