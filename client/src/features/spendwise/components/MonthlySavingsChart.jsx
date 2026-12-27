import { useEffect, useRef } from 'react';
import { formatMoney, formatMoneyShort, formatMonth } from '../utils/format.js';

/** One bar per month, oldest to newest. Clicking a bar shows that month's entries. */
export function MonthlySavingsChart({ months, selectedMonth, onSelect }) {
  const scrollRef = useRef(null);
  const highest = Math.max(...months.map((row) => row.total), 1);

  // Start at the newest month when there are more than fit
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [months.length]);

  return (
    <div className="spend-chart" ref={scrollRef} role="group" aria-label="Savings by month">
      {months.map(({ month, total }) => {
        const isSelected = month === selectedMonth;
        return (
          <button
            key={month}
            type="button"
            className={`spend-chart__col ${isSelected ? 'spend-chart__col--selected' : ''}`}
            aria-pressed={isSelected}
            aria-label={`${formatMonth(month)}: ${formatMoney(total)}`}
            title={`${formatMonth(month)}: ${formatMoney(total)}`}
            onClick={() => onSelect(isSelected ? null : month)}
          >
            <span className="spend-chart__slot">
              <span className="spend-chart__value">{total > 0 ? formatMoneyShort(total) : '–'}</span>
              <span className="spend-chart__bar" style={{ height: `${total > 0 ? Math.max(3, (total / highest) * 100) : 0}%` }} />
            </span>
            <span className="spend-chart__month">
              {formatMonth(month, { month: 'short' })} <small>{month.slice(0, 4)}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
