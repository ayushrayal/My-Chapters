import { useState } from 'react';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { TrashIcon } from '../../../components/common/Icons.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { useLoanPayments, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatDate, formatMoney, formatTime } from '../utils/format.js';
import { DeleteDialog } from './DeleteDialog.jsx';
import { SectionState } from './SectionState.jsx';

/** Every payment made on one loan, newest first. */
export function LoanHistoryModal({ loan, onClose }) {
  const query = useLoanPayments(loan.id);
  const runAction = useSpendwiseAction();
  const [deleting, setDeleting] = useState(null);

  return (
    <>
      <Modal
        isOpen
        onClose={onClose}
        closeOnEscape={!deleting}
        title={`${loan.name} payments`}
        subtitle={`Paid ${formatMoney(loan.totalPaid)} of ${formatMoney(loan.totalAmount)}`}
      >
        <SectionState query={query}>
          {query.data?.length === 0 ? (
            <p className="spend-empty-text">No payments recorded yet.</p>
          ) : (
            <ul className="spend-rows">
              {query.data?.map((payment) => (
                <li key={payment.id} className="spend-row">
                  <div className="spend-row__main">
                    <span className="spend-row__title">{formatDate(payment.date)}</span>
                    <span className="spend-row__detail">{formatTime(payment.time)}</span>
                  </div>
                  <span className="spend-row__amount">{formatMoney(payment.amount)}</span>
                  <div className="spend-row__actions">
                    <IconButton
                      size="sm"
                      ariaLabel={`Delete payment of ${formatMoney(payment.amount)}, ${formatDate(payment.date)}`}
                      onClick={() => setDeleting(payment)}
                    >
                      <TrashIcon size={15} />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionState>
      </Modal>
      {deleting && (
        <DeleteDialog
          title="Delete payment"
          message={`Delete the ${formatMoney(deleting.amount)} payment from ${formatDate(deleting.date)}? It will be added back to the outstanding balance, and its reminder can return.`}
          onDelete={() => runAction(() => spendwiseApi.deleteLoanPayment(loan.id, deleting.id), 'Payment deleted.')}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
