import { memo } from 'react';
import { LockIcon, PlusIcon } from '../../../components/common/Icons.jsx';
import { isReplaceable, longDate, monthsOf } from '../utils/clips.js';
import { ReplaceIcon } from './VideoIcons.jsx';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const Day = memo(function Day({ date, thumb, state, isToday, onOpen }) {
  const label = { saved: 'video saved, can be replaced', locked: 'video saved, locked', empty: 'add a video', closed: 'no video', future: 'not yet' }[state];
  return (
    <button
      type="button"
      className={`tsv-tile tsv-tile--${state} ${isToday ? 'tsv-tile--today' : ''}`}
      aria-label={`${longDate(date)}: ${label}`}
      aria-current={isToday ? 'date' : undefined}
      disabled={state === 'future' || state === 'closed'}
      onClick={() => onOpen(date)}
    >
      {thumb && <img src={thumb} alt="" loading="lazy" decoding="async" onError={(event) => (event.currentTarget.hidden = true)} />}
      <span className="tsv-tile__number">{Number(date.slice(8))}</span>
      {state === 'empty' && <PlusIcon size={14} className="tsv-tile__icon" />}
      {(state === 'locked' || state === 'saved') && (
        <span className="tsv-tile__mark">{state === 'locked' ? <LockIcon size={10} /> : <ReplaceIcon size={10} />}</span>
      )}
    </button>
  );
});

/** Every day of the year, month by month. */
export function YearCalendar({ data, today, now, onOpen }) {
  const clips = new Map(data.clips.map((clip) => [clip.date, clip]));
  const stateOf = (date, clip) => {
    if (clip) return isReplaceable(clip, now) ? 'saved' : 'locked';
    if (date > today) return 'future';
    return data.canAdd ? 'empty' : 'closed';
  };
  return (
    <div className="tsv-months">
      {monthsOf(data.year).map(({ name, offset, dates }) => (
        <section key={name} className="tsv-month" aria-label={name}>
          <header className="tsv-month__head">
            <h2>{name}</h2>
            <span>
              {dates.filter((date) => clips.has(date)).length}/{dates.length}
            </span>
          </header>
          <div className="tsv-month__days">
            {WEEKDAYS.map((day, index) => (
              <span key={index} className="tsv-month__weekday" aria-hidden="true">{day}</span>
            ))}
            {offset > 0 && <span style={{ gridColumn: `span ${offset}` }} aria-hidden="true" />}
            {dates.map((date) => {
              const clip = clips.get(date);
              return <Day key={date} date={date} thumb={clip?.urls.thumb} state={stateOf(date, clip)} isToday={date === today} onOpen={onOpen} />;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
