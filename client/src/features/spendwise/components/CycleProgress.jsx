import { getDateRangeArray } from '../../../utils/date-utils.js';
import { formatDate, formatShortDate, plural } from '../utils/format.js';
import { BanknoteIcon } from './SpendIcons.jsx';

const cycleDays = (cycle, today) => ({
  totalDays: getDateRangeArray(cycle.startDate, cycle.plannedEndDate).length,
  dayNumber: getDateRangeArray(cycle.startDate, today).length
});

/** The current cycle in one line, for the dashboard. */
export function CycleLine({ cycle, nextExpectedDate, today }) {
  const { totalDays, dayNumber } = cycleDays(cycle, today);
  return (
    <p className="spend-cycle-line">
      <BanknoteIcon size={18} />
      <span>
        <strong>
          Salary cycle {formatShortDate(cycle.startDate)} – {cycle.isExtended ? 'now' : formatShortDate(cycle.plannedEndDate)}
        </strong>
        {` · Day ${dayNumber}${cycle.isExtended ? '' : ` of ${totalDays}`} · Next salary ${formatShortDate(nextExpectedDate)}`}
      </span>
    </p>
  );
}

/** Dates of the current cycle and how far along it is. */
export function CycleProgress({ cycle, today }) {
  const { totalDays, dayNumber } = cycleDays(cycle, today);
  const daysLeft = totalDays - dayNumber;

  return (
    <div className="spend-cycle">
      <p className="spend-cycle__dates">
        {formatDate(cycle.startDate)} – {formatDate(cycle.plannedEndDate)}
      </p>
      <div
        className="spend-progress"
        role="progressbar"
        aria-label="Days passed in this cycle"
        aria-valuemin={0}
        aria-valuemax={totalDays}
        aria-valuenow={Math.min(dayNumber, totalDays)}
      >
        <span className="spend-progress__fill" style={{ width: `${Math.min(100, (dayNumber / totalDays) * 100)}%` }} />
      </div>
      <p className="spend-cycle__text">
        {cycle.isExtended
          ? `Day ${dayNumber}. This cycle stays open until you confirm your next salary.`
          : `Day ${dayNumber} of ${totalDays} · ${daysLeft === 0 ? 'Last day' : `${plural(daysLeft, 'day')} left`}`}
      </p>
    </div>
  );
}
