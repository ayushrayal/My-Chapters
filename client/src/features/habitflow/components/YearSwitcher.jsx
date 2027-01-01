import { useNavigate } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../components/common/Icons.jsx';

/** Steps through the years from `first` to `last`. `toPath(year)` is where a year lives. */
export function YearSwitcher({ year, first, last, toPath }) {
  const navigate = useNavigate();
  const hasOlder = year > first;
  const hasNewer = year < last;

  return (
    <div className="goals-year" role="group" aria-label="Year">
      <button
        type="button"
        className="goal-icon-btn"
        aria-label={hasOlder ? `Open ${year - 1}` : 'No earlier year'}
        disabled={!hasOlder}
        onClick={() => navigate(toPath(year - 1))}
      >
        <ChevronLeftIcon size={18} />
      </button>
      <span className="goals-year__value" aria-live="polite">
        {year}
      </span>
      <button
        type="button"
        className="goal-icon-btn"
        aria-label={hasNewer ? `Open ${year + 1}` : 'No later year'}
        disabled={!hasNewer}
        onClick={() => navigate(toPath(year + 1))}
      >
        <ChevronRightIcon size={18} />
      </button>
    </div>
  );
}
