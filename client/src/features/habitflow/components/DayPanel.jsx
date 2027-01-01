import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../components/common/Icons.jsx';
import { addDaysToDateString, formatDisplayDate } from '../../../utils/date-utils.js';
import { formatShortDate, plural } from '../../spendwise/utils/format.js';
import { DAY, describeState, isOpen, isRecorded, stateOn, unrecordedDates } from '../utils/habits.js';
import { CheckInControl } from './CheckInControl.jsx';
import { FlameIcon } from './HabitIcons.jsx';
import { TypeTag } from './TypeTag.jsx';

const SHOWN_GAPS = 5;

function summarize(open, recorded, isToday) {
  if (open === 0) return isToday ? 'Nothing is scheduled today.' : 'Nothing was scheduled on this day.';
  if (recorded === open) return isToday ? 'All checked in for today.' : 'This day is complete.';
  return `${recorded} of ${open} checked in`;
}

/** The daily check-in: today by default, and any earlier day of this year. */
export function DayPanel({ habits, year, today, onSave }) {
  const [chosen, setChosen] = useState(null); // null follows today, also past midnight
  const date = chosen ?? today;
  const isToday = date === today;
  const go = (next) => setChosen(next === today ? null : next);

  const rows = habits.map((habit) => ({ habit, state: stateOn(habit, date) }));
  const open = rows.filter(({ state }) => isOpen(state));
  const recorded = open.filter(({ state }) => isRecorded(state)).length;
  const isComplete = open.length > 0 && recorded === open.length;
  const resting = rows.filter(({ state }) => state === DAY.NOT_SCHEDULED).map(({ habit }) => habit.name);
  const planned = habits.filter((habit) => habit.startDate > today);
  const gaps = unrecordedDates(habits, year).filter((day) => day !== date);

  return (
    <section className="habit-day" aria-labelledby="habit-day-title">
      <header className={`habit-day__head ${isComplete ? 'habit-day__head--complete' : ''}`}>
        <div className="habit-day__titles">
          <h2 id="habit-day-title" className="habit-day__title">
            {isToday ? 'Today' : formatDisplayDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
          </h2>
          <p className="habit-day__status" role="status">
            {summarize(open.length, recorded, isToday)}
          </p>
          {open.length > 0 && (
            <span className="habit-day__squares" aria-hidden="true">
              {open.map(({ habit, state }) => (
                <span key={habit.id} className={`habit-cell habit-cell--${state}`} />
              ))}
            </span>
          )}
        </div>
        <div className="habit-day__nav">
          <button
            type="button"
            className="goal-icon-btn"
            aria-label="Previous day"
            disabled={date === `${year}-01-01`}
            onClick={() => go(addDaysToDateString(date, -1))}
          >
            <ChevronLeftIcon size={18} />
          </button>
          <DateField label="Day" value={date} min={`${year}-01-01`} max={today} isClearable={false} onChange={go} className="habit-day__date" />
          <button type="button" className="goal-icon-btn" aria-label="Next day" disabled={isToday} onClick={() => go(addDaysToDateString(date, 1))}>
            <ChevronRightIcon size={18} />
          </button>
        </div>
      </header>

      {open.length > 0 && (
        <ul className="habit-day__list">
          {open.map(({ habit, state }) => (
            <li key={habit.id} className="habit-row">
              <div className="habit-row__about">
                <Link to={`/habitflow/habits/${habit.id}`} className="habit-row__name">
                  {habit.name}
                </Link>
                <p className="habit-row__meta">
                  <TypeTag type={habit.type} />
                  {isToday ? (
                    habit.stats.currentStreak > 0 && (
                      <span className="habit-row__streak">
                        <FlameIcon size={14} />
                        {habit.stats.currentStreak} day streak
                      </span>
                    )
                  ) : (
                    <span>{describeState(habit.type, state)}</span>
                  )}
                </p>
              </div>
              <CheckInControl key={date} habit={habit} date={date} onSave={(result, reason) => onSave(habit.id, date, { result, reason })} />
            </li>
          ))}
        </ul>
      )}

      {(resting.length > 0 || planned.length > 0) && (
        <div className="habit-day__notes">
          {resting.length > 0 && (
            <p>
              <strong>Not scheduled:</strong> {resting.join(', ')}
            </p>
          )}
          {planned.length > 0 && (
            <p>
              <strong>Starting later:</strong> {planned.map((habit) => `${habit.name} (${formatDisplayDate(habit.startDate, { month: 'short', day: 'numeric', year: 'numeric' })})`).join(', ')}
            </p>
          )}
        </div>
      )}

      {(gaps.length > 0 || !isToday) && (
        <footer className="habit-day__gaps">
          {!isToday && (
            <button type="button" className="habit-chip habit-chip--today" onClick={() => go(today)}>
              Back to today
            </button>
          )}
          {gaps.length > 0 && (
            <>
              <p>{plural(gaps.length, 'earlier day')} to fill in</p>
              {gaps.slice(0, SHOWN_GAPS).map((day) => (
                <button key={day} type="button" className="habit-chip" onClick={() => go(day)}>
                  {formatShortDate(day)}
                </button>
              ))}
            </>
          )}
        </footer>
      )}
    </section>
  );
}
