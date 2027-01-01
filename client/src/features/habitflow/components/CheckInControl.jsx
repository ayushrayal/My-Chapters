import { useId, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CheckIcon, CloseIcon } from '../../../components/common/Icons.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { HABIT_TYPES, resultOf, stateOn } from '../utils/habits.js';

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

function ReasonField({ habit, saved, isSaving, onSave }) {
  const id = useId();
  const [text, setText] = useState(saved);
  const isChanged = text.trim() !== saved;

  return (
    <form
      className="habit-reason"
      onSubmit={(event) => {
        event.preventDefault();
        if (isChanged) onSave(text.trim());
      }}
    >
      <label htmlFor={id}>
        {HABIT_TYPES[habit.type].question} <span>(optional)</span>
      </label>
      <div className="habit-reason__line">
        <input id={id} type="text" maxLength={500} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
        {isChanged ? (
          <Button type="submit" size="sm" disabled={isSaving}>
            Save
          </Button>
        ) : (
          saved && (
            <span className="habit-reason__saved">
              <CheckIcon size={14} />
              Saved
            </span>
          )
        )}
      </div>
    </form>
  );
}

/**
 * Records one habit on one day. One tap saves the result; the other button corrects it. After an
 * unsuccessful day the optional reason appears below.
 * @param {(result: string, reason?: string) => Promise<void>} onSave
 */
export function CheckInControl({ habit, date, onSave }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(null); // the result on its way, shown at once
  const recorded = resultOf(stateOn(habit, date));
  const result = saving || recorded;

  const save = async (next, reason) => {
    setSaving(next);
    try {
      await onSave(next, reason);
    } catch (error) {
      toast.error(error.message, `Not saved for ${formatDisplayDate(date, { month: 'short', day: 'numeric' })}`);
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <ResultButtons habit={habit} value={result} disabled={saving !== null} onSelect={(next) => next !== recorded && save(next)} />
      {recorded === 'UNSUCCESSFUL' && result === recorded && (
        <ReasonField
          key={`${date}-${habit.reasons[date] || ''}`}
          habit={habit}
          saved={habit.reasons[date] || ''}
          isSaving={saving !== null}
          onSave={(reason) => save('UNSUCCESSFUL', reason)}
        />
      )}
    </>
  );
}
