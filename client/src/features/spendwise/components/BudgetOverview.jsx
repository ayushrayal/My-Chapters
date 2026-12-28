import { useState } from 'react';
import { Modal } from '../../../components/common/Modal.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { useCycleBudgets } from '../hooks/useSpendwise.js';
import { formatDate, formatMoney } from '../utils/format.js';
import { BudgetMeter } from './BudgetMeter.jsx';
import { SectionState } from './SectionState.jsx';

const VISIBLE_CATEGORIES = 6;

/** Totals, category budgets and the EMI budget of one salary cycle. */
function BudgetDetails({ budgets, onManage }) {
  const [showAll, setShowAll] = useState(false);
  const withBudget = budgets.categories.filter((row) => row.budget !== null);
  const withoutBudget = budgets.categories.filter((row) => row.budget === null);
  const exceeded = [...withBudget, { name: 'EMI budget', ...budgets.emi }].filter((row) => row.status === 'OVER');
  const visible = showAll ? withBudget : withBudget.slice(0, VISIBLE_CATEGORIES);

  return (
    <div className="spend-budgets">
      <dl className="spend-budgets__totals">
        <div>
          <dt>Total budget</dt>
          <dd>{formatMoney(budgets.totalBudget)}</dd>
        </div>
        <div>
          <dt>Total spent</dt>
          <dd>{formatMoney(budgets.totalSpent)}</dd>
        </div>
        <div className={exceeded.length ? 'spend-budgets__exceeded' : undefined}>
          <dt>Need attention</dt>
          <dd>{exceeded.length ? exceeded.map((row) => row.name).join(', ') : 'None'}</dd>
        </div>
      </dl>

      {withoutBudget.length > 0 && (
        <div className="spend-budgets__missing">
          <p>
            <strong>No budget:</strong>{' '}
            {withoutBudget.map((row) => (row.spent ? `${row.name} (${formatMoney(row.spent)} spent)` : row.name)).join(', ')}
          </p>
          {onManage && (
            <button type="button" className="spend-link-btn" onClick={onManage}>
              Set budget
            </button>
          )}
        </div>
      )}

      {visible.length > 0 && (
        <ul className="spend-budgets__list">
          {visible.map((row) => (
            <li key={row.id}>
              <BudgetMeter name={row.name} row={row} />
            </li>
          ))}
        </ul>
      )}
      {withBudget.length > VISIBLE_CATEGORIES && (
        <button type="button" className="spend-link-btn" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${withBudget.length} categories`}
        </button>
      )}

      <div className="spend-budgets__emi">
        <BudgetMeter name="EMI budget" row={budgets.emi} />
      </div>
    </div>
  );
}

/** Dashboard card. `budgets` is null until the first salary is confirmed. */
export function BudgetOverview({ budgets, onManage }) {
  return (
    <WindowCard
      title={budgets ? 'Budgets this cycle' : 'Budgets'}
      action={
        <button type="button" className="spend-link-btn" onClick={onManage} aria-label="Manage budgets">
          Manage
        </button>
      }
    >
      {budgets ? (
        <BudgetDetails budgets={budgets} onManage={onManage} />
      ) : (
        <p className="spend-empty-text">Budget tracking starts on the day you confirm your salary.</p>
      )}
    </WindowCard>
  );
}

/** Budgets of any cycle from the salary history. */
export function CycleBudgetsModal({ cycle, onClose }) {
  const query = useCycleBudgets(cycle.recordId);
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Cycle Budgets"
      subtitle={`${formatDate(cycle.startDate)} – ${cycle.endDate ? formatDate(cycle.endDate) : 'now'}`}
    >
      <SectionState query={query}>{query.data && <BudgetDetails budgets={query.data} />}</SectionState>
    </Modal>
  );
}
