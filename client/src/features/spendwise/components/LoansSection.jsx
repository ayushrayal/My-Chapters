import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { SectionHeader } from '../../../components/common/SectionHeader.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { useLoans, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { describeDue, formatMoney, plural } from '../utils/format.js';
import { DeleteDialog } from './DeleteDialog.jsx';
import { DueTag } from './DueTag.jsx';
import { LoanFormModal, PayLoanModal } from './LoanForms.jsx';
import { LoanHistoryModal } from './LoanHistoryModal.jsx';
import { SectionState } from './SectionState.jsx';
import { LoanIcon } from './SpendIcons.jsx';
import { SpendStat } from './SpendStat.jsx';

function LoanCard({ loan, onOpen }) {
  const isCompleted = loan.status === 'COMPLETED';
  const percent = Math.floor((loan.totalPaid / loan.totalAmount) * 100);

  return (
    <WindowCard title={loan.name} action={<DueTag loan={loan} />} className="spend-loan">
      <p className="spend-loan__label">Outstanding balance</p>
      <p className="spend-loan__balance">{formatMoney(loan.remaining)}</p>
      <div
        className="spend-progress"
        role="progressbar"
        aria-label={`${loan.name} paid`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span className="spend-progress__fill" style={{ width: `${percent}%` }} />
      </div>
      <dl className="spend-facts">
        <div>
          <dt>Original amount</dt>
          <dd>{formatMoney(loan.totalAmount)}</dd>
        </div>
        <div>
          <dt>Total paid</dt>
          <dd>
            {formatMoney(loan.totalPaid)} ({percent}%)
          </dd>
        </div>
      </dl>
      <p className="spend-loan__due">
        {describeDue(loan).text}
        {loan.pendingMonths > 1 && `. ${loan.pendingMonths} months are unpaid`}
      </p>
      <div className="spend-loan__actions">
        {!isCompleted && (
          <Button size="sm" onClick={() => onOpen('pay', loan)} aria-label={`Pay ${loan.name} now`}>
            Pay Now
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => onOpen('history', loan)} aria-label={`${loan.name} payment history`}>
          History ({loan.paymentCount})
        </Button>
        <span className="spend-loan__manage">
          <IconButton size="sm" ariaLabel={`Edit ${loan.name}`} onClick={() => onOpen('edit', loan)}>
            <EditIcon size={15} />
          </IconButton>
          <IconButton size="sm" ariaLabel={`Delete ${loan.name}`} onClick={() => onOpen('delete', loan)}>
            <TrashIcon size={15} />
          </IconButton>
        </span>
      </div>
    </WindowCard>
  );
}

export function LoansSection({ today }) {
  const query = useLoans(today);
  const runAction = useSpendwiseAction();
  const [dialog, setDialog] = useState(null); // { name, loanId? }
  const close = () => setDialog(null);
  const { loans = [], summary } = query.data || {};
  // Looked up on every render, so an open dialog shows the latest balance
  const loan = loans.find((item) => item.id === dialog?.loanId);

  return (
    <section className="spend-section">
      <SectionHeader
        title="Loans & EMIs"
        subtitle="Record what you actually pay each month. The balance goes down by that amount."
        actions={
          <Button variant="accent" onClick={() => setDialog({ name: 'add' })}>
            + Add Loan
          </Button>
        }
      />

      <SectionState query={query}>
        {loans.length === 0 ? (
          <EmptyState
            icon={<LoanIcon />}
            title="No loans"
            subtitle="Add a loan with its name, total amount and monthly due date to track what is left to pay."
          />
        ) : (
          <>
            <div className="spend-stats spend-stats--two">
              <SpendStat
                label="Total Outstanding"
                amount={summary?.totalOutstanding}
                subvalue={`${plural(summary?.activeCount, 'active loan')}${summary?.completedCount ? ` · ${summary.completedCount} completed` : ''}`}
                accentColor="navy"
              />
              <SpendStat
                label="Total Paid"
                amount={summary?.totalPaid}
                subvalue={`Of ${formatMoney(summary?.totalBorrowed)} borrowed`}
                accentColor="green"
              />
            </div>
            <div className="spend-loans">
              {loans.map((item) => (
                <LoanCard key={item.id} loan={item} onOpen={(name, target) => setDialog({ name, loanId: target.id })} />
              ))}
            </div>
          </>
        )}
      </SectionState>

      {dialog?.name === 'add' && <LoanFormModal today={today} onClose={close} />}
      {loan && dialog.name === 'edit' && <LoanFormModal loan={loan} today={today} onClose={close} />}
      {loan && dialog.name === 'pay' && <PayLoanModal loan={loan} today={today} onClose={close} />}
      {loan && dialog.name === 'history' && <LoanHistoryModal loan={loan} onClose={close} />}
      {loan && dialog.name === 'delete' && (
        <DeleteDialog
          title="Delete loan"
          message={
            loan.paymentCount > 0
              ? `Delete ${loan.name} and its ${plural(loan.paymentCount, 'payment')}? ${formatMoney(loan.totalPaid)} will be added back to your remaining balance. This cannot be undone.`
              : `Delete ${loan.name}? This cannot be undone.`
          }
          onDelete={() => runAction(() => spendwiseApi.deleteLoan(loan.id), 'Loan deleted.')}
          onClose={close}
        />
      )}
    </section>
  );
}
