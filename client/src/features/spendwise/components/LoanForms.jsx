import { useState } from 'react';
import { Input } from '../../../components/common/Input.jsx';
import { Select } from '../../../components/common/Select.jsx';
import { useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { currentTime, dateError, dayOptions, formatDate, formatMoney, newRequestId, parseAmount } from '../utils/format.js';
import { AmountInput } from './AmountInput.jsx';
import { FormModal } from './FormModal.jsx';

/** Add or edit a loan: name, total amount and monthly due date. */
export function LoanFormModal({ loan = null, today, onClose }) {
  const runAction = useSpendwiseAction();
  const [requestId] = useState(newRequestId);
  const [name, setName] = useState(loan?.name || '');
  const [total, setTotal] = useState(loan ? String(loan.totalAmount) : '');
  const [day, setDay] = useState(loan?.dueDay || Number(today.slice(8)));

  const validate = () => {
    const parsed = parseAmount(total, 'Total loan amount');
    const belowPaid =
      loan && parsed.value < loan.totalPaid ? `Cannot be less than the ${formatMoney(loan.totalPaid)} already paid` : undefined;
    return {
      errors: { name: name.trim() ? undefined : 'Loan name is required', totalAmount: parsed.error || belowPaid },
      values: { name: name.trim(), totalAmount: parsed.value, dueDay: day }
    };
  };

  return (
    <FormModal
      title={loan ? 'Edit Loan' : 'Add Loan'}
      submitLabel={loan ? 'Save Changes' : 'Add Loan'}
      validate={validate}
      onSave={(values) =>
        loan
          ? runAction(() => spendwiseApi.updateLoan(loan.id, values), 'Loan updated.')
          : runAction(() => spendwiseApi.createLoan({ ...values, requestId }), 'Loan added.')
      }
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Input
            label="Loan name"
            name="name"
            placeholder="e.g. Bike loan"
            maxLength={80}
            required
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
          />
          <AmountInput
            label="Total loan amount"
            name="totalAmount"
            value={total}
            onChange={(event) => setTotal(event.target.value)}
            error={errors.totalAmount}
          />
          <Select
            label="Monthly due date"
            name="dueDay"
            required
            options={dayOptions}
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
            hint="In shorter months, the last day is used."
            error={errors.dueDay}
          />
        </>
      )}
    </FormModal>
  );
}

/** Pay Now: whatever amount was actually paid. */
export function PayLoanModal({ loan, today, onClose }) {
  const runAction = useSpendwiseAction();
  const [requestId] = useState(newRequestId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(() => currentTime());

  const validate = () => {
    const parsed = parseAmount(amount, 'Payment amount');
    const tooMuch =
      parsed.value > loan.remaining ? `Cannot be more than the outstanding ${formatMoney(loan.remaining)}` : undefined;
    return {
      errors: {
        amount: parsed.error || tooMuch,
        date: dateError(date, today, 'Payment date'),
        time: time ? undefined : 'Payment time is required'
      },
      values: { amount: parsed.value, date, time: time.slice(0, 5), requestId }
    };
  };

  const due = formatDate(loan.nextDueDate);
  const coverage =
    date >= loan.nextDueOpensOn
      ? `Counts as the payment due ${due}.`
      : `Extra payment: it lowers the balance, and the ${due} payment stays due.`;

  return (
    <FormModal
      title={`Pay ${loan.name}`}
      subtitle={`Outstanding balance: ${formatMoney(loan.remaining)}`}
      submitLabel="Confirm Payment"
      validate={validate}
      onSave={(values) => runAction(() => spendwiseApi.addLoanPayment(loan.id, values), `Payment recorded for ${loan.name}.`)}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <AmountInput
            label="Amount paid"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            error={errors.amount}
            autoFocus
          />
          <div className="spend-form__pair">
            <Input
              label="Payment date"
              name="date"
              type="date"
              max={today}
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
              error={errors.date}
            />
            <Input
              label="Payment time"
              name="time"
              type="time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
              error={errors.time}
            />
          </div>
          {date && <p className="form-hint">{coverage}</p>}
        </>
      )}
    </FormModal>
  );
}
