import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../../components/common/Icons.jsx';
import { addDaysToDateString, formatDisplayDate, getLocalDateString, padZero, parseLocalDate } from '../../../utils/date-utils.js';

const MIN_YEAR = 1900; // the earliest the server accepts
const MAX_YEAR = 2100;
const YEARS_PER_PAGE = 12;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const toDate = (year, month, day) => `${year}-${padZero(month + 1)}-${padZero(day)}`;
const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();
const monthName = (month, format) => new Date(2024, month, 1).toLocaleDateString('en-US', { month: format });
const isAllowed = (date) => date >= `${MIN_YEAR}-01-01` && date <= `${MAX_YEAR}-12-31`;

/** A calendar with a page of days, of months and of years, so any date is a few clicks away. */
function TravelCalendar({ value, onSelect }) {
  const today = getLocalDateString();
  const [cursor, setCursor] = useState(value || today); // the day the keyboard is on, and the month shown
  const [view, setView] = useState('days'); // 'days' | 'months' | 'years'
  const calendarRef = useRef(null);
  const shownView = useRef(view);
  const hasMoved = useRef(false);

  const date = parseLocalDate(cursor);
  const [year, month] = [date.getFullYear(), date.getMonth()];
  const firstYear = MIN_YEAR + Math.floor((year - MIN_YEAR) / YEARS_PER_PAGE) * YEARS_PER_PAGE;
  const years = Array.from({ length: YEARS_PER_PAGE }, (_, index) => firstYear + index).filter((item) => item <= MAX_YEAR);
  const emptyDays = (new Date(year, month, 1).getDay() + 6) % 7; // the week starts on Monday

  /** Shows another month, on the same day of the month where it has one. */
  const goTo = (nextYear, nextMonth) => {
    const first = new Date(nextYear, nextMonth, 1);
    const [y, m] = [Math.min(MAX_YEAR, Math.max(MIN_YEAR, first.getFullYear())), first.getMonth()];
    setCursor(toDate(y, m, Math.min(date.getDate(), daysIn(y, m))));
  };
  const step = {
    days: { name: 'month', go: (by) => goTo(year, month + by), isFirst: year === MIN_YEAR && month === 0, isLast: year === MAX_YEAR && month === 11 },
    months: { name: 'year', go: (by) => goTo(year + by, month), isFirst: year === MIN_YEAR, isLast: year === MAX_YEAR },
    years: {
      name: 'years',
      go: (by) => goTo(year + by * YEARS_PER_PAGE, month),
      isFirst: firstYear === MIN_YEAR,
      isLast: firstYear + YEARS_PER_PAGE > MAX_YEAR
    }
  }[view];

  useEffect(() => {
    // Only after a key: a click on an arrow should leave the focus there
    if (hasMoved.current) calendarRef.current.querySelector('[tabindex="0"]')?.focus();
    hasMoved.current = false;
  }, [cursor]);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    // The button that was pressed is gone, and with it the focus
    const find = (selector) => calendarRef.current.querySelector(selector);
    (find('[tabindex="0"]') || find('.travel-calendar__option--selected') || find('.travel-calendar__option')).focus({ preventScroll: true });
  }, [view]);

  const handleDayKey = (event) => {
    if (!DAY_KEYS[event.key]) return;
    event.preventDefault();
    const next = addDaysToDateString(cursor, DAY_KEYS[event.key]);
    if (!isAllowed(next)) return;
    hasMoved.current = true;
    setCursor(next);
  };

  const option = (key, label, isSelected, isCurrent, onClick) => (
    <button
      key={key}
      type="button"
      className={`travel-calendar__option ${isSelected ? 'travel-calendar__option--selected' : ''} ${isCurrent ? 'travel-calendar__option--today' : ''}`}
      aria-pressed={isSelected}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const chosen = value ? parseLocalDate(value) : null;
  const now = parseLocalDate(today);

  return (
    <div ref={calendarRef} className="travel-calendar">
      <div className="travel-calendar__header">
        <button type="button" className="travel-calendar__arrow" aria-label={`Previous ${step.name}`} disabled={step.isFirst} onClick={() => step.go(-1)}>
          <ChevronLeftIcon size={18} />
        </button>
        <div className="travel-calendar__titles">
          {view === 'years' ? (
            <span className="travel-calendar__range">
              {years[0]} to {years.at(-1)}
            </span>
          ) : (
            <>
              {view === 'days' && (
                <button type="button" className="travel-calendar__title" aria-label={`${monthName(month, 'long')}, choose a month`} onClick={() => setView('months')}>
                  {monthName(month, 'long')}
                  <ChevronDownIcon size={14} />
                </button>
              )}
              <button type="button" className="travel-calendar__title" aria-label={`${year}, choose a year`} onClick={() => setView('years')}>
                {year}
                <ChevronDownIcon size={14} />
              </button>
            </>
          )}
        </div>
        <button type="button" className="travel-calendar__arrow" aria-label={`Next ${step.name}`} disabled={step.isLast} onClick={() => step.go(1)}>
          <ChevronRightIcon size={18} />
        </button>
      </div>

      {view === 'days' && (
        <>
          <div className="travel-calendar__week" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="travel-calendar__days" role="group" aria-label={`${monthName(month, 'long')} ${year}`} onKeyDown={handleDayKey}>
            {Array.from({ length: daysIn(year, month) }, (_, index) => {
              const day = toDate(year, month, index + 1);
              return (
                <button
                  key={day}
                  type="button"
                  className={`travel-calendar__day ${day === value ? 'travel-calendar__day--selected' : ''} ${day === today ? 'travel-calendar__day--today' : ''}`}
                  style={index === 0 ? { gridColumnStart: emptyDays + 1 } : undefined}
                  tabIndex={day === cursor ? 0 : -1}
                  aria-label={formatDisplayDate(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                  aria-pressed={day === value}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => onSelect(day)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </>
      )}
      {view === 'months' && (
        <div className="travel-calendar__options" role="group" aria-label={`Months of ${year}`}>
          {Array.from({ length: 12 }, (_, item) =>
            option(
              item,
              monthName(item, 'short'),
              chosen?.getFullYear() === year && chosen.getMonth() === item,
              now.getFullYear() === year && now.getMonth() === item,
              () => {
                goTo(year, item);
                setView('days');
              }
            )
          )}
        </div>
      )}
      {view === 'years' && (
        <div className="travel-calendar__options" role="group" aria-label="Years">
          {years.map((item) =>
            option(item, item, chosen?.getFullYear() === item, now.getFullYear() === item, () => {
              goTo(item, month);
              setView('months');
            })
          )}
        </div>
      )}

      <div className="travel-calendar__footer">
        <Button size="sm" variant="secondary" onClick={() => onSelect(today)}>
          Today
        </Button>
      </div>
    </div>
  );
}

/** The optional travel date of a memory. `value` is YYYY-MM-DD, or an empty string. */
export function TravelDateField({ label, value, onChange, error, disabled = false }) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const fieldRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    popoverRef.current.scrollIntoView?.({ block: 'nearest' });
    popoverRef.current.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    const handleOutside = (event) => !fieldRef.current.contains(event.target) && setIsOpen(false);
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    triggerRef.current.focus();
  };

  return (
    <div
      ref={fieldRef}
      className="form-group travel-date"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        event.stopPropagation();
        close();
      }}
      onBlur={(event) => event.relatedTarget && !fieldRef.current.contains(event.relatedTarget) && setIsOpen(false)}
    >
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <div className={`travel-date__control ${error ? 'travel-date__control--error' : ''}`}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className="travel-date__trigger"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-describedby={`${id}-value${error ? ` ${id}-error` : ''}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          <span className="input-icon-left">
            <CalendarIcon size={18} />
          </span>
          <span id={`${id}-value`} className={`travel-date__value ${value ? '' : 'travel-date__value--empty'}`}>
            {value ? formatDisplayDate(value) : 'Choose a date'}
          </span>
        </button>
        {value && !disabled && (
          <button type="button" className="travel-date__clear" aria-label="Clear date" onClick={() => onChange('')}>
            <CloseIcon size={16} />
          </button>
        )}
      </div>
      {error && (
        <span id={`${id}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
      {isOpen && (
        <div ref={popoverRef} className="travel-date__popover" role="dialog" aria-label="Calendar">
          <TravelCalendar
            value={value}
            onSelect={(date) => {
              onChange(date);
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}
