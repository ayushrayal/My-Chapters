import { useState } from 'react';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../components/common/Icons.jsx';
import { addDaysToDateString, formatDisplayDate } from '../../../utils/date-utils.js';
import { formatShortDate, plural } from '../../spendwise/utils/format.js';
import { DAY, isRecorded, needsCheckIn, stateOn, unrecordedDates } from '../utils/habits.js';
import { CheckInControl } from './CheckInControl.jsx';
import { DayState } from './DayState.jsx';
import { TypeTag } from './TypeTag.jsx';

const SHOWN_GAPS = 5;

function summarize(scheduled, recorded, isToday) {
  if (scheduled === 0) return isToday ? 'Nothing is scheduled today.' : 'Nothing was scheduled on this day.';
  if (recorded === scheduled) return isToday ? 'All checked in for today.' : 'This day is complete.';
  return `${recorded} of ${scheduled} checked in`;
}

/** A habit in a card of its own, with its form or its saved result in `children`. */
function DayCard({ habit, children }) {
  return (
    <li className="habit-row">
      <div className="habit-row__about">
        <h3 className="habit-row__name">{habit.name}</h3>
        <TypeTag type={habit.type} />
      </div>
      {children}
    </li>
  );
}

/**
 * The daily check-in: today by default, and any earlier day of this year. A summary of the day,
 * then a card for every habit that still needs a check-in. Saved results are read-only: those of
 * today are on the habit cards of the overview, those of an earlier day are listed here.
 */
export function DayPanel({ habits, year, today, onSave }) {
  const [chosen, setChosen] = useState(null); // null follows today, also past midnight
  const date = chosen ?? today;
  const isToday = date === today;
  const go = (next) => setChosen(next === today ? null : next);

  const rows = habits.map((habit) => ({ habit, state: stateOn(habit, date) }));
  const scheduled = rows.filter(({ state }) => needsCheckIn(state) || isRecorded(state));
  const pending = scheduled.filter(({ state }) => needsCheckIn(state));
  const saved = scheduled.filter(({ state }) => isRecorded(state));
  const isComplete = scheduled.length > 0 && pending.length === 0;
  const resting = rows.filter(({ state }) => state === DAY.NOT_SCHEDULED).map(({ habit }) => habit.name);
  const planned = habits.filter((habit) => habit.startDate > today);
  const gaps = unrecordedDates(habits, year).filter((day) => day !== date);

  return (
    <section className="habit-checkins" aria-labelledby="habit-day-title">
      <div className="habit-day">
        <header className={`habit-day__head ${isComplete ? 'habit-day__head--complete' : ''}`}>
          <div className="habit-day__titles">
            <h2 id="habit-day-title" className="habit-day__title">
              {isToday ? 'Today' : formatDisplayDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
            </h2>
            <p className="habit-day__status" role="status">
              {summarize(scheduled.length, saved.length, isToday)}
            </p>
            {scheduled.length > 0 && (
              <span className="habit-day__squares" aria-hidden="true">
                {scheduled.map(({ habit, state }) => (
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
      </div>

      {pending.length > 0 && (
        <>
          <h2 className="habit-checkins__title">Pending check-ins</h2>
          <ul className="habit-checkins__list">
            {pending.map(({ habit }) => (
              <DayCard key={habit.id} habit={habit}>
                <CheckInControl key={date} habit={habit} date={date} onSave={(values) => onSave(habit.id, date, values)} />
              </DayCard>
            ))}
          </ul>
        </>
      )}
      {saved.length > 0 && !isToday && (
        <>
          <h2 className="habit-checkins__title">Saved check-ins</h2>
          <ul className="habit-checkins__list">
            {saved.map(({ habit }) => (
              <DayCard key={habit.id} habit={habit}>
                <DayState habit={habit} date={date} />
              </DayCard>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
