import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { FormModal } from '../../spendwise/components/FormModal.jsx';
import { DAY, HABIT_TYPES, needsCheckIn, stateOn } from '../utils/habits.js';
import { PERMANENT_NOTE, ResultButtons } from './CheckInControl.jsx';
import { DayState } from './DayState.jsx';

const EXPLANATIONS = {
  [DAY.UNRECORDED]: 'No check-in was added for this day. It counts as neither a success nor a failure.',
  [DAY.UPCOMING]: 'This day can be recorded once it arrives.',
  [DAY.NOT_SCHEDULED]: 'This habit takes the day off. It does not affect the streak.',
  [DAY.NOT_TRACKED]: 'The habit had not started yet.'
};

/** One day of a habit: what was saved, or the form to add a check-in that is still missing. */
export function DayModal({ habit, date, canRecord, onSave, onClose }) {
  const state = stateOn(habit, date);
  const [result, setResult] = useState(null);
  const [reason, setReason] = useState('');
  const title = formatDisplayDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  if (!canRecord || !needsCheckIn(state)) {
    return (
      <Modal isOpen onClose={onClose} title={title} subtitle={habit.name} size="sm" footer={<Button onClick={onClose}>Close</Button>}>
        <DayState habit={habit} date={date} />
        {EXPLANATIONS[state] && <p className="habit-note">{EXPLANATIONS[state]}</p>}
      </Modal>
    );
  }

  return (
    <FormModal
      title={title}
      subtitle={habit.name}
      submitLabel="Save check-in"
      validate={() => ({
        errors: { result: result ? undefined : 'Choose what happened' },
        values: { result, reason: result === 'UNSUCCESSFUL' ? reason.trim() : '' }
      })}
      onSave={onSave}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <DayState habit={habit} date={date} />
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
          <p className="form-hint">{PERMANENT_NOTE}</p>
        </>
      )}
    </FormModal>
  );
}
