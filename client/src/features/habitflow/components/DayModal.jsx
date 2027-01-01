import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { FormModal } from '../../spendwise/components/FormModal.jsx';
import { DAY, describeState, HABIT_TYPES, isOpen, resultOf, stateOn } from '../utils/habits.js';
import { ResultButtons } from './CheckInControl.jsx';

const EXPLANATIONS = {
  [DAY.UNRECORDED]: 'No check-in was added for this day. It counts as neither a success nor a failure.',
  [DAY.UPCOMING]: 'This day can be recorded once it arrives.',
  [DAY.NOT_SCHEDULED]: 'This habit takes the day off. It does not affect the streak.',
  [DAY.NOT_TRACKED]: 'The habit had not started yet.'
};

function DayState({ habit, state, reason }) {
  return (
    <>
      <p className="habit-state">
        <span className={`habit-cell habit-cell--${state}`} aria-hidden="true" />
        <strong>{describeState(habit.type, state)}</strong>
      </p>
      {reason && (
        <p className="habit-state__reason">
          <span>Reason</span>
          {reason}
        </p>
      )}
    </>
  );
}

/** One day of a habit: what is recorded, and where it can still change, the form to do so. */
export function DayModal({ habit, date, canEdit, onSave, onClear, onClose }) {
  const { toast } = useToast();
  const state = stateOn(habit, date);
  const recorded = resultOf(state);
  const savedReason = habit.reasons[date] || '';
  const [result, setResult] = useState(recorded);
  const [reason, setReason] = useState(savedReason);
  const [isClearing, setIsClearing] = useState(false);
  const title = formatDisplayDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  if (!canEdit || !isOpen(state)) {
    return (
      <Modal isOpen onClose={onClose} title={title} subtitle={habit.name} size="sm" footer={<Button onClick={onClose}>Close</Button>}>
        <DayState habit={habit} state={state} reason={savedReason} />
        {EXPLANATIONS[state] && <p className="habit-state__note">{EXPLANATIONS[state]}</p>}
      </Modal>
    );
  }

  const handleClear = async () => {
    setIsClearing(true);
    try {
      await onClear();
      onClose();
    } catch (error) {
      toast.error(error.message);
      setIsClearing(false);
    }
  };

  return (
    <FormModal
      title={title}
      subtitle={habit.name}
      submitLabel={recorded ? 'Save changes' : 'Save check-in'}
      validate={() => ({
        errors: { result: result ? undefined : 'Choose what happened' },
        values: { result, reason: result === 'UNSUCCESSFUL' ? reason.trim() : '' }
      })}
      onSave={onSave}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <DayState habit={habit} state={state} reason={savedReason} />
          <ResultButtons habit={habit} value={result} onSelect={setResult} />
          {errors.result && !result && (
            <span className="form-error" role="alert">
              {errors.result}
            </span>
          )}
          {result === 'UNSUCCESSFUL' && (
            <Textarea
              label={`${HABIT_TYPES[habit.type].question} (optional)`}
              name="reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={errors.reason}
            />
          )}
          {recorded && (
            <button type="button" className="goal-link habit-state__clear" disabled={isClearing} onClick={handleClear}>
              Remove this check-in
            </button>
          )}
        </>
      )}
    </FormModal>
  );
}
