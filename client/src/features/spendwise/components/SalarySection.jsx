import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { SectionHeader } from '../../../components/common/SectionHeader.jsx';
import { StatCard } from '../../../components/common/StatCard.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { useSalary, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatDate, formatMoney, formatShortDate, ordinal, plural } from '../utils/format.js';
import { CycleBudgetsModal } from './BudgetOverview.jsx';
import { CycleProgress } from './CycleProgress.jsx';
import { DeleteDialog } from './DeleteDialog.jsx';
import { ConfirmSalaryModal, ExpectedDateModal, SalarySetupModal, UpgradeSalaryModal } from './SalaryForms.jsx';
import { SectionState } from './SectionState.jsx';
import { BanknoteIcon } from './SpendIcons.jsx';
import { SpendStat } from './SpendStat.jsx';

function arrivalText(days) {
  if (days === 0) return 'On the expected date';
  return `${plural(Math.abs(days), 'day')} ${days < 0 ? 'early' : 'late'}`;
}

function expectedText(days) {
  if (days === 0) return 'Expected today';
  return days > 0 ? `In ${plural(days, 'day')}` : `${plural(-days, 'day')} ago, not confirmed`;
}

export function SalarySection({ today }) {
  const query = useSalary(today);
  const runAction = useSpendwiseAction();
  const [dialog, setDialog] = useState(null); // { name, cycle? }
  const close = () => setDialog(null);
  const { config, cycles = [], currentCycle, nextExpectedDate, daysUntilExpected } = query.data || {};

  return (
    <section className="spend-section">
      <SectionHeader
        title="Salary"
        subtitle="A cycle starts on the day your salary actually arrives."
        actions={
          config && (
            <>
              <Button variant="secondary" onClick={() => setDialog({ name: 'upgrade' })}>
                Upgrade Salary
              </Button>
              <Button variant="accent" onClick={() => setDialog({ name: 'confirm' })}>
                Confirm Salary Received
              </Button>
            </>
          )
        }
      />

      <SectionState query={query}>
        {!config ? (
          <EmptyState
            icon={<BanknoteIcon />}
            title="Set your monthly salary"
            subtitle="Enter the amount and the day you expect it. It is counted only after you confirm that it arrived."
            action={
              <Button variant="accent" onClick={() => setDialog({ name: 'setup' })}>
                Set Monthly Salary
              </Button>
            }
          />
        ) : (
          <>
            <div className="spend-stats spend-stats--two">
              <SpendStat
                label="Monthly Salary"
                amount={config.monthlyAmount}
                subvalue={config.amountHistory.length > 1 ? `Since ${formatDate(config.amountHistory[0].changedOn)}` : 'Per month'}
                accentColor="primary"
              />
              <StatCard
                className="spend-stat spend-stat--date"
                label="Next Salary Expected"
                value={formatShortDate(nextExpectedDate)}
                subvalue={
                  <>
                    {expectedText(daysUntilExpected)} · {ordinal(config.expectedDay)} of every month{' '}
                    <button type="button" className="spend-link-btn" onClick={() => setDialog({ name: 'day' })}>
                      Change
                    </button>
                  </>
                }
                accentColor="lime"
              />
            </div>

            {currentCycle && (
              <WindowCard title="Current salary cycle">
                <CycleProgress cycle={currentCycle} today={today} />
              </WindowCard>
            )}

            <WindowCard title="Salary history">
              {cycles.length === 0 ? (
                <p className="spend-empty-text">No salary confirmed yet. Confirm it when it arrives to start your first cycle.</p>
              ) : (
                <ul className="spend-rows">
                  {cycles.map((cycle) => (
                    <li key={cycle.recordId} className="spend-row">
                      <div className="spend-row__main">
                        <span className="spend-row__title">
                          {formatDate(cycle.startDate)} – {cycle.endDate ? formatDate(cycle.endDate) : 'now'}
                          {cycle.isCurrent && <span className="neo-tag neo-tag--lime">Current</span>}
                        </span>
                        <span className="spend-row__detail">
                          {arrivalText(cycle.daysFromExpected)}
                          {cycle.closedOn && ` · Closed on ${formatDate(cycle.closedOn)}`}
                        </span>
                        <button
                          type="button"
                          className="spend-link-btn spend-row__link"
                          aria-label={`Budgets of the cycle from ${formatDate(cycle.startDate)}`}
                          onClick={() => setDialog({ name: 'budgets', cycle })}
                        >
                          Budgets
                        </button>
                      </div>
                      <span className="spend-row__amount">{formatMoney(cycle.amount)}</span>
                      <div className="spend-row__actions">
                        <IconButton
                          size="sm"
                          ariaLabel={`Edit salary received ${formatDate(cycle.startDate)}`}
                          onClick={() => setDialog({ name: 'edit', cycle })}
                        >
                          <EditIcon size={15} />
                        </IconButton>
                        <IconButton
                          size="sm"
                          ariaLabel={`Delete salary received ${formatDate(cycle.startDate)}`}
                          onClick={() => setDialog({ name: 'delete', cycle })}
                        >
                          <TrashIcon size={15} />
                        </IconButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </WindowCard>

            {config.amountHistory.length > 1 && (
              <WindowCard title="Monthly salary changes">
                <ul className="spend-rows">
                  {config.amountHistory.map((change, index) => (
                    <li key={`${change.changedOn}-${index}`} className="spend-row">
                      <div className="spend-row__main">
                        <span className="spend-row__title">{formatDate(change.changedOn)}</span>
                      </div>
                      <span className="spend-row__amount">{formatMoney(change.amount)}</span>
                    </li>
                  ))}
                </ul>
              </WindowCard>
            )}
          </>
        )}
      </SectionState>

      {dialog?.name === 'setup' && <SalarySetupModal today={today} onClose={close} />}
      {dialog?.name === 'upgrade' && <UpgradeSalaryModal config={config} onClose={close} />}
      {dialog?.name === 'day' && <ExpectedDateModal config={config} onClose={close} />}
      {(dialog?.name === 'confirm' || dialog?.name === 'edit') && (
        <ConfirmSalaryModal
          monthlyAmount={config.monthlyAmount}
          currentCycle={currentCycle}
          cycle={dialog.cycle}
          today={today}
          onClose={close}
        />
      )}
      {dialog?.name === 'budgets' && <CycleBudgetsModal cycle={dialog.cycle} onClose={close} />}
      {dialog?.name === 'delete' && (
        <DeleteDialog
          title="Delete salary record"
          message={`Delete the ${formatMoney(dialog.cycle.amount)} received on ${formatDate(dialog.cycle.startDate)}? Your cycles and balance will be recalculated.`}
          onDelete={() => runAction(() => spendwiseApi.deleteSalaryRecord(dialog.cycle.recordId), 'Salary record deleted.')}
          onClose={close}
        />
      )}
    </section>
  );
}
