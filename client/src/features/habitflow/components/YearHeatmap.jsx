import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { addDaysToDateString, formatDisplayDate } from '../../../utils/date-utils.js';
import { dateAt, DAY, describeState, gridOf, HABIT_TYPES, stateOn, yearOf } from '../utils/habits.js';

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
const ROW_LABELS = [[2, 'Mon'], [4, 'Wed'], [6, 'Fri'], [8, 'Sun']]; // row 1 has the months
const longDate = (date) => formatDisplayDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function Months({ months }) {
  return months.map(({ name, column }) => (
    <span key={name} className="habit-map__month" style={{ gridColumnStart: column }} aria-hidden="true">
      {name[0]}
      <span>{name.slice(1)}</span>
    </span>
  ));
}

/** The year at a glance, always as wide as its card. For looking only: the habit's page has the days. */
export const YearMap = memo(function YearMap({ year, days, today, label }) {
  const { offset, columns, months } = gridOf(year);
  return (
    <div className="habit-map habit-map--glance" role="img" aria-label={label} style={{ '--columns': columns }}>
      <Months months={months} />
      {[...days].map((state, index) => (
        <span
          key={index}
          className={`habit-cell habit-cell--${state} ${dateAt(year, index) === today ? 'habit-cell--today' : ''}`}
          style={{ gridColumnStart: Math.floor((offset + index) / 7) + 1, gridRowStart: ((offset + index) % 7) + 2 }}
        />
      ))}
    </div>
  );
});

const DayButtons = memo(function DayButtons({ habit, today, cursor }) {
  const { offset } = gridOf(habit.year);
  return [...habit.days].map((state, index) => {
    const date = dateAt(habit.year, index);
    return (
      <button
        key={date}
        type="button"
        data-date={date}
        className={`habit-cell habit-cell--${state} ${date === today ? 'habit-cell--today' : ''}`}
        style={{ gridColumnStart: Math.floor((offset + index) / 7) + 1, gridRowStart: ((offset + index) % 7) + 2 }}
        tabIndex={date === cursor ? 0 : -1}
        aria-label={`${longDate(date)}: ${describeState(habit.type, state)}`}
      />
    );
  });
});

/** Every day of the year as a square that can be inspected and opened. Scrolls sideways on a phone. */
export function YearHeatmap({ habit, today, onSelect }) {
  const { year } = habit;
  const grid = useMemo(() => gridOf(year), [year]);
  const isThisYear = yearOf(today) === year;
  const [cursor, setCursor] = useState(isThisYear ? today : `${year}-01-01`); // the day the keyboard is on
  const [tip, setTip] = useState(null); // { date, left, top }
  const frameRef = useRef(null);
  const scrollRef = useRef(null);
  const find = (date) => scrollRef.current.querySelector(`[data-date="${date}"]`);

  useEffect(() => {
    if (!isThisYear) return;
    const scroller = scrollRef.current;
    const cell = scroller.querySelector(`[data-date="${today}"]`);
    scroller.scrollLeft = cell.offsetLeft - scroller.clientWidth * 0.7; // recent weeks first
  }, [isThisYear, today]);

  const showTip = (event) => {
    const { date } = event.target.dataset;
    if (!date) return setTip(null);
    const frame = frameRef.current.getBoundingClientRect();
    const cell = event.target.getBoundingClientRect();
    const half = Math.min(110, frame.width / 2);
    return setTip({
      date,
      left: Math.min(Math.max(cell.left + cell.width / 2 - frame.left, half), frame.width - half),
      top: cell.top - frame.top
    });
  };
  const hideTip = () => setTip(null);

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') hideTip();
    if (!KEY_STEPS[event.key]) return;
    event.preventDefault();
    const next = addDaysToDateString(cursor, KEY_STEPS[event.key]);
    if (yearOf(next) !== year) return;
    setCursor(next);
    find(next).focus();
  };

  return (
    <div ref={frameRef} className="habit-heatmap">
      <div className="habit-heatmap__rows" aria-hidden="true">
        {ROW_LABELS.map(([row, label]) => (
          <span key={row} style={{ gridRow: row }}>
            {label}
          </span>
        ))}
      </div>
      <div ref={scrollRef} className="habit-heatmap__scroll" onScroll={hideTip}>
        <div
          className="habit-map habit-map--days"
          role="group"
          aria-label={`${habit.name} in ${year}, one square per day`}
          style={{ '--columns': grid.columns }}
          onPointerOver={(event) => event.pointerType !== 'touch' && showTip(event)}
          onPointerLeave={hideTip}
          onFocus={showTip}
          onBlur={hideTip}
          onKeyDown={handleKeyDown}
          onClick={(event) => {
            const { date } = event.target.dataset;
            if (!date) return;
            setCursor(date);
            hideTip();
            onSelect(date);
          }}
        >
          <Months months={grid.months} />
          <DayButtons habit={habit} today={today} cursor={cursor} />
        </div>
      </div>
      {tip && (
        <div className="habit-tip" style={{ left: tip.left, top: tip.top }} aria-hidden="true">
          <strong>{describeState(habit.type, stateOn(habit, tip.date))}</strong>
          <span>{longDate(tip.date)}</span>
          {habit.reasons[tip.date] && <span className="habit-tip__reason">{habit.reasons[tip.date]}</span>}
        </div>
      )}
    </div>
  );
}

export function HeatmapLegend({ type }) {
  const { results } = HABIT_TYPES[type];
  const entries = [
    [DAY.SUCCESSFUL, results.SUCCESSFUL],
    [DAY.UNSUCCESSFUL, results.UNSUCCESSFUL],
    [DAY.UNRECORDED, 'Unrecorded'],
    [DAY.NOT_SCHEDULED, 'Not scheduled']
  ];
  return (
    <ul className="habit-legend" aria-label="Colours">
      {entries.map(([state, label]) => (
        <li key={state}>
          <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
