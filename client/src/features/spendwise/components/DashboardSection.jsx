import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { SegmentedFilter } from '../../../components/common/FilterControl/SegmentedFilter.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { useSpendDashboard } from '../hooks/useSpendwise.js';
import { describeDue, formatDate, formatMoney, plural } from '../utils/format.js';
import { CategoryBars } from './CategoryBars.jsx';
import { CycleProgress } from './CycleProgress.jsx';
import { DueTag } from './DueTag.jsx';
import { PayLoanModal } from './LoanForms.jsx';
import { ConfirmSalaryModal, SalarySetupModal } from './SalaryForms.jsx';
import { SectionState } from './SectionState.jsx';
import { BanknoteIcon, IncomeIcon, LoanIcon, ReceiptIcon, SavingsIcon, WalletIcon } from './SpendIcons.jsx';
import { SpendStat } from './SpendStat.jsx';

const TRANSACTION = {
  SALARY: { icon: BanknoteIcon, name: 'Salary', sign: '+' },
  INCOME: { icon: IncomeIcon, name: 'Additional income', sign: '+' },
  EXPENSE: { icon: ReceiptIcon, name: 'Expense', sign: '−' },
  SAVING: { icon: SavingsIcon, name: 'Savings', sign: '−' },
  LOAN_PAYMENT: { icon: LoanIcon, name: 'Loan payment', sign: '−' }
};

function LoanReminders({ reminders, onPay }) {
  return (
    <WindowCard title="Loan reminders" headerBg="lime" action={<span className="neo-tag">{reminders.length}</span>}>
      <ul className="spend-rows">
        {reminders.map((loan) => (
          <li key={loan.id} className="spend-row spend-row--reminder">
            <div className="spend-row__main">
              <span className="spend-row__title">
                {loan.name} <DueTag loan={loan} />
              </span>
              <span className="spend-row__detail">
                {describeDue(loan).text}
                {loan.pendingMonths > 1 && ` · ${loan.pendingMonths} months unpaid`} · {formatMoney(loan.remaining)} outstanding
              </span>
            </div>
            <Button size="sm" onClick={() => onPay(loan)} aria-label={`Pay ${loan.name} now`}>
              Pay Now
            </Button>
          </li>
        ))}
      </ul>
    </WindowCard>
  );
}

/** Asks for the next step with salary, only when there is one. */
function SalaryPrompt({ salary, onOpen }) {
  let text = null;
  let action = 'confirm';
  if (!salary.isConfigured) {
    text = 'Set your monthly salary to start tracking by salary cycle.';
    action = 'setup';
  } else if (salary.daysUntilExpected < 0) {
    text = `Your salary was expected on ${formatDate(salary.nextExpectedDate)}. Confirm it once it arrives.`;
  } else if (salary.daysUntilExpected === 0) {
    text = 'Your salary is expected today. Confirm it once it arrives.';
  } else if (!salary.currentCycle) {
    text = 'Confirm your latest salary to start your first cycle.';
  }
  if (!text) return null;

  return (
    <div className="spend-prompt">
      <p>{text}</p>
      <Button variant="accent" size="sm" onClick={() => onOpen(action)}>
        {action === 'setup' ? 'Set Monthly Salary' : 'Confirm Salary Received'}
      </Button>
    </div>
  );
}

function BalanceBreakdown({ figures }) {
  const lines = [
    ['Salary received', '+', figures.salary],
    ['Additional income', '+', figures.income],
    ['Expenses', '−', figures.expenses],
    ['Savings', '−', figures.savings],
    ['Loan payments', '−', figures.loanPayments]
  ];
  return (
    <dl className="spend-breakdown">
      {lines.map(([label, sign, amount]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {sign} {formatMoney(amount)}
          </dd>
        </div>
      ))}
      <div className="spend-breakdown__total">
        <dt>Remaining balance</dt>
        <dd>{formatMoney(figures.balance)}</dd>
      </div>
    </dl>
  );
}

export function DashboardSection({ today }) {
  const query = useSpendDashboard(today);
  const [period, setPeriod] = useState('cycle');
  const [dialog, setDialog] = useState(null); // 'setup' | 'confirm' | { loan }

  const data = query.data;
  const isCycle = period === 'cycle' && Boolean(data?.cycle);
  const figures = data && (isCycle ? data.cycle : data.allTime);

  return (
    <section className="spend-section">
      <SectionState query={query}>
        {data && (
          <>
            {data.reminders.length > 0 && <LoanReminders reminders={data.reminders} onPay={(loan) => setDialog({ loan })} />}
            <SalaryPrompt salary={data.salary} onOpen={setDialog} />

            <div className="spend-period">
              <p className="spend-period__text">
                {isCycle ? `Current salary cycle, from ${formatDate(data.salary.currentCycle.startDate)}` : 'All records so far'}
              </p>
              {data.cycle && (
                <SegmentedFilter
                  ariaLabel="Period for the figures below"
                  options={[
                    { value: 'cycle', label: 'This cycle' },
                    { value: 'allTime', label: 'All time' }
                  ]}
                  value={period}
                  onChange={setPeriod}
                />
              )}
            </div>

            <div className="spend-stats">
              <SpendStat label="Salary Received" amount={figures.salary} accentColor="primary" icon={<BanknoteIcon />} />
              <SpendStat label="Total Expenses" amount={figures.expenses} accentColor="navy" icon={<ReceiptIcon />} />
              <SpendStat label="Total Savings" amount={figures.savings} accentColor="green" icon={<SavingsIcon />} />
              <SpendStat
                label="Remaining Balance"
                amount={figures.balance}
                accentColor="lime"
                icon={<WalletIcon />}
                className="spend-stat--balance"
                subvalue={
                  isCycle && data.cycle.balance !== data.allTime.balance
                    ? `All time: ${formatMoney(data.allTime.balance)}`
                    : undefined
                }
              />
            </div>

            <div className="spend-grid">
              <WindowCard title="How the balance is worked out">
                <BalanceBreakdown figures={figures} />
              </WindowCard>

              <WindowCard title="Current salary cycle">
                {data.salary.currentCycle ? (
                  <>
                    <CycleProgress cycle={data.salary.currentCycle} today={today} />
                    <dl className="spend-facts">
                      <div>
                        <dt>Salary this cycle</dt>
                        <dd>{formatMoney(data.salary.currentCycle.amount)}</dd>
                      </div>
                      <div>
                        <dt>Next salary expected</dt>
                        <dd>{formatDate(data.salary.nextExpectedDate)}</dd>
                      </div>
                    </dl>
                    <Button variant="secondary" size="sm" onClick={() => setDialog('confirm')}>
                      Confirm Salary Received
                    </Button>
                  </>
                ) : (
                  <p className="spend-empty-text">Your cycle starts on the day you confirm your salary.</p>
                )}
              </WindowCard>

              <WindowCard title="Recent transactions" className="spend-grid__tall">
                {data.recentTransactions.length === 0 ? (
                  <p className="spend-empty-text">Nothing recorded yet. Add an expense, income or savings entry to see it here.</p>
                ) : (
                  <ul className="spend-rows">
                    {data.recentTransactions.map((item) => {
                      const { icon: TypeIcon, name, sign } = TRANSACTION[item.type];
                      return (
                        <li key={item.id} className="spend-row">
                          <span className={`spend-row__icon ${sign === '+' ? 'spend-row__icon--in' : ''}`}>
                            <TypeIcon size={16} />
                          </span>
                          <div className="spend-row__main">
                            <span className="spend-row__title">{item.label}</span>
                            <span className="spend-row__detail">
                              {[item.label !== name && name, formatDate(item.date), item.note].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                          <span className={`spend-row__amount ${sign === '+' ? 'spend-row__amount--in' : ''}`}>
                            {sign} {formatMoney(item.amount)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </WindowCard>

              <WindowCard
                title={data.cycle ? 'Top expenses this cycle' : 'Top expenses'}
                action={<Link to="/spendwise/expenses" className="spend-link-btn">See all</Link>}
              >
                {data.topCategories.length === 0 ? (
                  <p className="spend-empty-text">No expenses {data.cycle ? 'in this cycle' : 'yet'}.</p>
                ) : (
                  <CategoryBars rows={data.topCategories} />
                )}
              </WindowCard>

              <WindowCard title="Loans" action={<Link to="/spendwise/loans" className="spend-link-btn">See all</Link>}>
                {data.loans.activeCount + data.loans.completedCount === 0 ? (
                  <p className="spend-empty-text">No loans added.</p>
                ) : (
                  <dl className="spend-facts">
                    <div>
                      <dt>Outstanding, {plural(data.loans.activeCount, 'active loan')}</dt>
                      <dd>{formatMoney(data.loans.totalOutstanding)}</dd>
                    </div>
                    <div>
                      <dt>Paid so far</dt>
                      <dd>{formatMoney(data.loans.totalPaid)}</dd>
                    </div>
                  </dl>
                )}
              </WindowCard>
            </div>
          </>
        )}
      </SectionState>

      {dialog === 'setup' && <SalarySetupModal today={today} onClose={() => setDialog(null)} />}
      {dialog === 'confirm' && (
        <ConfirmSalaryModal
          monthlyAmount={data.salary.monthlyAmount}
          currentCycle={data.salary.currentCycle}
          today={today}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.loan && <PayLoanModal loan={dialog.loan} today={today} onClose={() => setDialog(null)} />}
    </section>
  );
}
