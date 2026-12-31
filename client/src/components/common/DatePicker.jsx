import { useEffect, useId, useRef, useState } from 'react';
import { Button } from './Button.jsx';
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from './Icons.jsx';
import { addDaysToDateString, formatDisplayDate, getLocalDateString, padZero, parseLocalDate } from '../../utils/date-utils.js';

const YEARS_PER_PAGE = 12;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const toDate = (year, month, day) => `${year}-${padZero(month + 1)}-${padZero(day)}`;
const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();
const monthName = (month, format) => new Date(2024, month, 1).toLocaleDateString('en-US', { month: format });
const clamp = (date, min, max) => (date < min ? min : date > max ? max : date);

/**
 * Calendar with pages of days, months and years. Days outside `min` and `max` cannot be chosen,
 * and months or years without any allowed day cannot be opened.
 * @param {string} value - YYYY-MM-DD or ''
 * @param {(date: string) => void} onSelect
 */
export function Calendar({ value, onSelect, min = '1900-01-01', max = '2100-12-31' }) {
  const today = getLocalDateString();
  const [cursor, setCursor] = useState(() => clamp(value || today, min, max)); // the keyboard's day, and the month shown
  const [view, setView] = useState('days'); // 'days' | 'months' | 'years'
  const calendarRef = useRef(null);
  const shownView = useRef(view);
  const hasMoved = useRef(false);

  const date = parseLocalDate(cursor);
  const [year, month] = [date.getFullYear(), date.getMonth()];
  const [minYear, maxYear] = [Number(min.slice(0, 4)), Number(max.slice(0, 4))];
  const isMonthAllowed = (y, m) => toDate(y, m, daysIn(y, m)) >= min && toDate(y, m, 1) <= max;
  const firstYear = minYear + Math.floor((year - minYear) / YEARS_PER_PAGE) * YEARS_PER_PAGE;
  const years = Array.from({ length: YEARS_PER_PAGE }, (_, index) => firstYear + index).filter((item) => item <= maxYear);
  const emptyDays = (new Date(year, month, 1).getDay() + 6) % 7; // the week starts on Monday

  /** Shows another month, on the same day of the month where it has one. */
  const goTo = (nextYear, nextMonth) => {
    const first = new Date(nextYear, nextMonth, 1);
    const [y, m] = [first.getFullYear(), first.getMonth()];
    setCursor(clamp(toDate(y, m, Math.min(date.getDate(), daysIn(y, m))), min, max));
  };
  const step = {
    days: {
      name: 'month',
      go: (by) => goTo(year, month + by),
      isFirst: toDate(year, month, 1) <= min,
      isLast: toDate(year, month, daysIn(year, month)) >= max
    },
    months: { name: 'year', go: (by) => goTo(year + by, month), isFirst: year <= minYear, isLast: year >= maxYear },
    years: {
      name: 'years',
      go: (by) => goTo(year + by * YEARS_PER_PAGE, month),
      isFirst: firstYear <= minYear,
      isLast: firstYear + YEARS_PER_PAGE > maxYear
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
    (find('[tabindex="0"]') || find('.date-calendar__option--selected') || find('.date-calendar__option:not(:disabled)'))?.focus({
      preventScroll: true
    });
  }, [view]);

  const handleDayKey = (event) => {
    if (!DAY_KEYS[event.key]) return;
    event.preventDefault();
    const next = addDaysToDateString(cursor, DAY_KEYS[event.key]);
    if (next < min || next > max) return;
    hasMoved.current = true;
    setCursor(next);
  };

  const option = ({ key, label, isSelected, isCurrent, isDisabled, onClick }) => (
    <button
      key={key}
      type="button"
      className={`date-calendar__option ${isSelected ? 'date-calendar__option--selected' : ''} ${isCurrent ? 'date-calendar__option--today' : ''}`}
      aria-pressed={isSelected}
      disabled={isDisabled}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div ref={calendarRef} className="date-calendar">
      <div className="date-calendar__header">
        <button type="button" className="date-calendar__arrow" aria-label={`Previous ${step.name}`} disabled={step.isFirst} onClick={() => step.go(-1)}>
          <ChevronLeftIcon size={18} />
        </button>
        <div className="date-calendar__titles">
          {view === 'days' && (
            <button type="button" className="date-calendar__title" aria-label={`${monthName(month, 'long')}, choose a month`} onClick={() => setView('months')}>
              {monthName(month, 'long')}
              <ChevronDownIcon size={14} />
            </button>
          )}
          {view === 'years' && (
            <span className="date-calendar__range">
              {years[0]} to {years.at(-1)}
            </span>
          )}
          {view !== 'years' &&
            (minYear === maxYear ? (
              <span className="date-calendar__range">{year}</span>
            ) : (
              <button type="button" className="date-calendar__title" aria-label={`${year}, choose a year`} onClick={() => setView('years')}>
                {year}
                <ChevronDownIcon size={14} />
              </button>
            ))}
        </div>
        <button type="button" className="date-calendar__arrow" aria-label={`Next ${step.name}`} disabled={step.isLast} onClick={() => step.go(1)}>
          <ChevronRightIcon size={18} />
        </button>
      </div>

      {view === 'days' && (
        <>
          <div className="date-calendar__week" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="date-calendar__days" role="group" aria-label={`${monthName(month, 'long')} ${year}`} onKeyDown={handleDayKey}>
            {Array.from({ length: daysIn(year, month) }, (_, index) => {
              const day = toDate(year, month, index + 1);
              return (
                <button
                  key={day}
                  type="button"
                  className={`date-calendar__day ${day === value ? 'date-calendar__day--selected' : ''} ${day === today ? 'date-calendar__day--today' : ''}`}
                  style={index === 0 ? { gridColumnStart: emptyDays + 1 } : undefined}
                  tabIndex={day === cursor ? 0 : -1}
                  disabled={day < min || day > max}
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
        <div className="date-calendar__options" role="group" aria-label={`Months of ${year}`}>
          {Array.from({ length: 12 }, (_, item) =>
            option({
              key: item,
              label: monthName(item, 'short'),
              isSelected: Boolean(value) && value.startsWith(toDate(year, item, 1).slice(0, 7)),
              isCurrent: today.startsWith(toDate(year, item, 1).slice(0, 7)),
              isDisabled: !isMonthAllowed(year, item),
              onClick: () => {
                goTo(year, item);
                setView('days');
              }
            })
          )}
        </div>
      )}
      {view === 'years' && (
        <div className="date-calendar__options" role="group" aria-label="Years">
          {years.map((item) =>
            option({
              key: item,
              label: item,
              isSelected: Boolean(value) && value.startsWith(`${item}-`),
              isCurrent: today.startsWith(`${item}-`),
              onClick: () => {
                goTo(item, month);
                setView('months');
              }
            })
          )}
        </div>
      )}

      {today >= min && today <= max && (
        <div className="date-calendar__footer">
          <Button size="sm" variant="secondary" onClick={() => onSelect(today)}>
            Today
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Date field in the app's own style, used instead of the browser's date input.
 * The calendar floats over the page, or with `isInline` opens in place (for dialogs, which scroll).
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  placeholder = 'Choose a date',
  error,
  disabled = false,
  isInline = false,
  isClearable = true,
  className = ''
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const fieldRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    panelRef.current.scrollIntoView?.({ block: 'nearest' });
    panelRef.current.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    // In place, closing would move the button being pressed away from under the pointer
    if (isInline) return undefined;
    const handleOutside = (event) => !fieldRef.current.contains(event.target) && setIsOpen(false);
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isOpen, isInline]);

  const close = () => {
    setIsOpen(false);
    triggerRef.current.focus();
  };

  return (
    <div
      ref={fieldRef}
      className={`form-group date-field ${isInline ? 'date-field--inline' : ''} ${className}`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        event.stopPropagation(); // closes the calendar, not the dialog around it
        close();
      }}
      onBlur={(event) => !isInline && event.relatedTarget && !fieldRef.current.contains(event.relatedTarget) && setIsOpen(false)}
    >
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <div className={`date-field__control ${error ? 'date-field__control--error' : ''}`}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className="date-field__trigger"
          disabled={disabled}
          aria-expanded={isOpen}
          aria-describedby={`${id}-value${error ? ` ${id}-error` : ''}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          <CalendarIcon size={18} />
          <span id={`${id}-value`} className={`date-field__value ${value ? '' : 'date-field__value--empty'}`}>
            {value ? formatDisplayDate(value) : placeholder}
          </span>
        </button>
        {value && isClearable && !disabled && (
          <button type="button" className="date-field__clear" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange('')}>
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
        <div ref={panelRef} className="date-field__panel" role="group" aria-label={`${label} calendar`}>
          <Calendar
            value={value}
            min={min}
            max={max}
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

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
const PERIODS = ['AM', 'PM'];

/** Time of day as hour, minute and AM/PM. `value` is HH:mm on a 24-hour clock. */
export function TimeField({ label, value, onChange, error }) {
  const id = useId();
  const [hours, minutes] = value.split(':').map(Number);
  const change = (hour12, minute, period) => onChange(`${padZero((hour12 % 12) + (period === 'PM' ? 12 : 0))}:${padZero(minute)}`);
  const [hour12, period] = [hours % 12 || 12, hours < 12 ? 'AM' : 'PM'];

  return (
    <div className="form-group time-field" role="group" aria-labelledby={id} aria-describedby={error ? `${id}-error` : undefined}>
      <span id={id} className="form-label">
        {label}
      </span>
      <div className="time-field__controls">
        <div className="select-wrapper">
          <select className="form-input form-select" aria-label="Hour" value={hour12} onChange={(event) => change(Number(event.target.value), minutes, period)}>
            {HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {hour}
              </option>
            ))}
          </select>
        </div>
        <span aria-hidden="true">:</span>
        <div className="select-wrapper">
          <select className="form-input form-select" aria-label="Minute" value={minutes} onChange={(event) => change(hour12, Number(event.target.value), period)}>
            {MINUTES.map((minute) => (
              <option key={minute} value={minute}>
                {padZero(minute)}
              </option>
            ))}
          </select>
        </div>
        <div className="time-field__periods">
          {PERIODS.map((item) => (
            <button
              key={item}
              type="button"
              className={`time-field__period ${item === period ? 'time-field__period--active' : ''}`}
              aria-pressed={item === period}
              onClick={() => change(hour12, minutes, item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <span id={`${id}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
