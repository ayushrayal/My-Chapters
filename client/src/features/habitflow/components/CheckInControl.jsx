import { useId, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CheckIcon, CloseIcon } from '../../../components/common/Icons.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { formatShortDate } from '../../spendwise/utils/format.js';
import { HABIT_TYPES } from '../utils/habits.js';

export const PERMANENT_NOTE = 'A saved check-in cannot be changed.';

/** The two results of a habit's type. Green is always the successful one. */
export function ResultButtons({ habit, value, disabled = false, onSelect }) {
  const { results } = HABIT_TYPES[habit.type];
  return (
    <div className="habit-results" role="group" aria-label={`Result for ${habit.name}`}>
      {Object.entries(results).map(([result, label]) => {
        const Icon = result === 'SUCCESSFUL' ? CheckIcon : CloseIcon;
        return (
          <button
            key={result}
            type="button"
            className={`habit-result habit-result--${result.toLowerCase()} ${value === result ? 'habit-result--on' : ''}`}
            aria-pressed={value === result}
            disabled={disabled}
            onClick={() => onSelect(result)}
          >
            <Icon size={16} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Records one habit on a day without a check-in. Choosing a result only selects it; saving is a
 * step of its own, because it is final. Show it only while the day is open: once saved, the day is
 * recorded and the form goes away with it.
 * @param {(values: { result: string, reason: string }) => Promise<void>} onSave
 */
export function CheckInControl({ habit, date, onSave }) {
  const { toast } = useToast();
  const reasonId = useId();
  const [result, setResult] = useState(null);
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isUnsuccessful = result === 'UNSUCCESSFUL';

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await onSave({ result, reason: isUnsuccessful ? reason.trim() : '' });
    } catch (error) {
      toast.error(error.message, `Not saved for ${formatShortDate(date)}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <ResultButtons habit={habit} value={result} disabled={isSaving} onSelect={setResult} />
      {result && (
        <form className="habit-confirm" onSubmit={handleSubmit}>
          {isUnsuccessful && (
            <div className="habit-confirm__reason">
              <label htmlFor={reasonId}>
                {HABIT_TYPES[habit.type].question} <span>(optional)</span>
              </label>
              <input
                id={reasonId}
                type="text"
                maxLength={500}
                autoComplete="off"
                disabled={isSaving}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          )}
          <p className="habit-confirm__note">{PERMANENT_NOTE}</p>
          <Button type="submit" size="sm" isLoading={isSaving}>
            Save check-in
          </Button>
        </form>
      )}
    </>
  );
}
