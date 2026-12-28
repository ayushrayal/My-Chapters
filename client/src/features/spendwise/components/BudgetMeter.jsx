import { formatMoney } from '../utils/format.js';

const STATUS = {
  WARNING: { tag: 'Near limit', tone: 'amber' },
  FULL: { tag: 'Fully used', tone: 'amber' },
  OVER: { tag: 'Need attention', tone: 'danger' }
};

/**
 * One budget with what is spent, what remains and its usage. Usage is not capped: above 100% the
 * whole bar stands for the spending, a line marks the budget, and the part after it is overspent.
 */
export function BudgetMeter({ name, row }) {
  const { budget, spent, remaining, usage, status } = row;
  const note = STATUS[status];
  const isOver = status === 'OVER';
  const limit = isOver ? (100 / usage) * 100 : 100;

  return (
    <div className={`spend-budget spend-budget--${status.toLowerCase()}`}>
      <div className="spend-budget__head">
        <span className="spend-budget__name">
          {name}
          {note && <span className={`neo-tag spend-tag spend-tag--${note.tone}`}>{note.tag}</span>}
        </span>
        <span className="spend-budget__usage">{usage}%</span>
      </div>
      <div
        className="spend-progress"
        role="progressbar"
        aria-label={`${name} usage`}
        aria-valuemin={0}
        aria-valuemax={Math.max(100, usage)}
        aria-valuenow={usage}
        aria-valuetext={`${usage}% used`}
      >
        <span className="spend-progress__fill" style={{ width: `${Math.min(100, usage)}%` }} />
        {isOver && <span className="spend-budget__excess" style={{ left: `${limit}%` }} />}
      </div>
      <div className="spend-budget__foot">
        <span>
          {formatMoney(spent)} of {formatMoney(budget)}
        </span>
        <span className="spend-budget__remaining">Remaining {formatMoney(remaining)}</span>
      </div>
      {isOver && <p className="spend-budget__alert">Over budget by {formatMoney(-remaining)}</p>}
    </div>
  );
}
