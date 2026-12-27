import { useState } from 'react';
import { CalendarIcon, ChevronDownIcon, ChevronUpIcon } from '../../../components/common/Icons.jsx';
import { GoodBitsCalendar } from './GoodBitsCalendar.jsx';

function toYearMonth(dateStr) {
  const [year, month] = dateStr.split('-').map(Number);
  return { year, month: month - 1 };
}

/**
 * Date field in the app's own style. Opens the Good Bits calendar inline, where future days are disabled.
 */
export function GoodBitDateField({ id, value, todayStr, onChange, disabled = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const [yearMonth, setYearMonth] = useState(() => toYearMonth(value));

  const shiftMonths = (delta) =>
    setYearMonth(({ year, month }) => {
      const next = new Date(year, month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });

  const handleToggle = () => {
    setYearMonth(toYearMonth(value));
    setIsOpen((open) => !open);
  };

  const handleSelect = (dateStr) => {
    onChange(dateStr);
    setIsOpen(false);
  };

  const label = new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <div
      className="goodbits-date-field"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isOpen) {
          e.stopPropagation();
          setIsOpen(false);
        }
      }}
    >
      <button
        id={id}
        type="button"
        className="goodbits-date-field__trigger"
        onClick={handleToggle}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-describedby={`${id}-value`}
      >
        <span className="input-icon-left">
          <CalendarIcon size={18} />
        </span>
        <span id={`${id}-value`} className="goodbits-date-field__value">
          {value === todayStr ? `Today, ${label}` : label}
        </span>
        {!disabled && (isOpen ? <ChevronUpIcon size={18} /> : <ChevronDownIcon size={18} />)}
      </button>

      {isOpen && (
        <GoodBitsCalendar
          className="goodbits-cal-card--picker"
          currentYearMonth={yearMonth}
          selectedDate={value}
          todayStr={todayStr}
          onPrevMonth={() => shiftMonths(-1)}
          onNextMonth={() => shiftMonths(1)}
          onPrevYear={() => shiftMonths(-12)}
          onNextYear={() => shiftMonths(12)}
          onJumpToday={() => handleSelect(todayStr)}
          onSelectDate={handleSelect}
        />
      )}
    </div>
  );
}
