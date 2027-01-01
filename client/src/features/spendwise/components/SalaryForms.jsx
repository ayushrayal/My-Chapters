import { useState } from 'react';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { Select } from '../../../components/common/Select.jsx';
import { useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { dateError, dayOptions, formatDate, formatMoney, parseAmount } from '../utils/format.js';
import { AmountInput } from './AmountInput.jsx';
import { FormModal } from './FormModal.jsx';

const DAY_HINT = 'In shorter months, the last day is used.';

/** First-time setup: monthly amount and expected day. */
export function SalarySetupModal({ today, onClose }) {
  const runAction = useSpendwiseAction();
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(Number(today.slice(8)));

  return (
    <FormModal
      title="Set Monthly Salary"
      submitLabel="Save Salary"
      validate={() => {
        const parsed = parseAmount(amount, 'Monthly salary');
        return { errors: { monthlyAmount: parsed.error }, values: { monthlyAmount: parsed.value, expectedDay: day } };
      }}
      onSave={(values) => runAction(() => spendwiseApi.saveSalaryConfig(values), 'Salary saved. Confirm it when it arrives.')}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <AmountInput
            label="Monthly salary"
            name="monthlyAmount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            error={errors.monthlyAmount}
            autoFocus
          />
          <Select
            label="Expected salary date"
            name="expectedDay"
            required
            options={dayOptions}
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
            hint={DAY_HINT}
            error={errors.expectedDay}
          />
        </>
      )}
    </FormModal>
  );
}

export function UpgradeSalaryModal({ config, onClose }) {
  const runAction = useSpendwiseAction();
  const [amount, setAmount] = useState('');

  return (
    <FormModal
      title="Upgrade Salary"
      subtitle={`Current monthly salary: ${formatMoney(config.monthlyAmount)}`}
      submitLabel="Upgrade Salary"
      validate={() => {
        const parsed = parseAmount(amount, 'New monthly salary');
        const same = parsed.value === config.monthlyAmount ? 'This is already your monthly salary' : undefined;
        return { errors: { monthlyAmount: parsed.error || same }, values: { monthlyAmount: parsed.value } };
      }}
      onSave={(values) => runAction(() => spendwiseApi.saveSalaryConfig(values), 'Monthly salary updated.')}
      onClose={onClose}
    >
      {(errors) => (
        <AmountInput
          label="New monthly salary"
          name="monthlyAmount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          error={errors.monthlyAmount}
          hint="Used from the next salary you confirm. Salaries you already received keep their amount."
          autoFocus
        />
      )}
    </FormModal>
  );
}

export function ExpectedDateModal({ config, onClose }) {
  const runAction = useSpendwiseAction();
  const [day, setDay] = useState(config.expectedDay);

  return (
    <FormModal
      title="Expected Salary Date"
      submitLabel="Save Date"
      validate={() => ({ values: { expectedDay: day } })}
      onSave={(values) => runAction(() => spendwiseApi.saveSalaryConfig(values), 'Expected date updated.')}
      onClose={onClose}
    >
      {(errors) => (
        <Select
          label="Expected salary date"
          name="expectedDay"
          required
          options={dayOptions}
          value={day}
          onChange={(event) => setDay(Number(event.target.value))}
          hint={DAY_HINT}
          error={errors.expectedDay}
        />
      )}
    </FormModal>
  );
}

/** Confirms a received salary, or corrects one when `cycle` is given. */
export function ConfirmSalaryModal({ monthlyAmount, currentCycle, cycle = null, today, onClose }) {
  const runAction = useSpendwiseAction();
  const [date, setDate] = useState(cycle?.startDate || today);
  const [amount, setAmount] = useState(String(cycle?.amount ?? monthlyAmount));
  // Set when the server finds another salary only days apart, to rule out a double entry
  const [closeWarning, setCloseWarning] = useState(null);
  const [isSeparate, setIsSeparate] = useState(false);

  const save = async (values) => {
    if (cycle) return runAction(() => spendwiseApi.updateSalaryRecord(cycle.recordId, values), 'Salary record updated.');
    try {
      return await runAction(
        () => spendwiseApi.confirmSalary({ ...values, allowCloseDate: isSeparate }),
        'Salary confirmed. A new cycle has started.'
      );
    } catch (error) {
      if (error.fieldErrors?.allowCloseDate) setCloseWarning(error.message.replace(/\d{4}-\d{2}-\d{2}/, formatDate));
      throw error;
    }
  };

  const startsNewCycle = !cycle && currentCycle && date > currentCycle.startDate;

  return (
    <FormModal
      title={cycle ? 'Edit Salary Record' : 'Confirm Salary Received'}
      submitLabel={cycle ? 'Save Changes' : 'Confirm Salary'}
      validate={() => {
        const parsed = parseAmount(amount, 'Salary amount');
        return {
          errors: {
            receivedDate: dateError(date, today, 'Received date'),
            amount: parsed.error,
            allowCloseDate: closeWarning && !isSeparate ? closeWarning : undefined
          },
          values: { receivedDate: date, amount: parsed.value }
        };
      }}
      onSave={save}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <DateField
            label="Date received"
            min="2000-01-01"
            max={today}
            required
            isClearable={false}
            isInline
            value={date}
            onChange={(next) => {
              setDate(next);
              setCloseWarning(null);
              setIsSeparate(false);
            }}
            error={errors.receivedDate}
            hint={
              startsNewCycle
                ? `Closes the cycle that began on ${formatDate(currentCycle.startDate)} and starts a new one on this date.`
                : 'Your salary cycle starts on this date.'
            }
          />
          <AmountInput
            label="Amount received"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            error={errors.amount}
          />
          {closeWarning && (
            <div className="alert alert--error" role="alert">
              <div className="alert__content">
                <p>{closeWarning}. Is this a different salary payment?</p>
                <label className="spend-check">
                  <input type="checkbox" className="checkbox" checked={isSeparate} onChange={(event) => setIsSeparate(event.target.checked)} />
                  Yes, record it as a separate salary
                </label>
              </div>
            </div>
          )}
        </>
      )}
    </FormModal>
  );
}
