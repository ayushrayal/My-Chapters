import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CheckIcon } from '../../../components/common/Icons.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { plural } from '../../spendwise/utils/format.js';

const PROMPTS = ['How was it overall?', 'What did you learn?', 'How difficult was it?', 'What did you achieve?', 'How do you feel?'];
const PIECES = Array.from({ length: 12 }, (_, index) => index);

/**
 * The reflection of a completed goal. With `isCelebration` it is what appears when the goal
 * reaches 100%. The goal is already completed by then, so writing something is optional.
 */
export function ReflectionModal({ goal, isCelebration = false, canEdit, onSave, onClose }) {
  const [text, setText] = useState(goal.reflection);
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const isUnchanged = text.trim() === goal.reflection;

  const close = () => {
    if (!isSaving) onClose();
  };
  const save = async () => {
    setIsSaving(true);
    try {
      await onSave(text.trim());
      onClose();
    } catch (failure) {
      setError(failure.fieldErrors?.reflection || failure.message);
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      title={isCelebration ? 'Goal completed' : 'Reflection'}
      subtitle={isCelebration ? undefined : goal.title}
      closeOnBackdrop={false}
      footer={
        canEdit ? (
          <>
            <Button variant="secondary" onClick={close} disabled={isSaving}>
              {isCelebration ? 'Skip' : 'Cancel'}
            </Button>
            <Button onClick={save} isLoading={isSaving} disabled={isUnchanged}>
              Save reflection
            </Button>
          </>
        ) : (
          <Button onClick={close}>Close</Button>
        )
      }
    >
      <div className="spend-form">
        {isCelebration && (
          <div className="goal-party">
            <div className="goal-party__pieces" aria-hidden="true">
              {PIECES.map((piece) => (
                <span key={piece} />
              ))}
            </div>
            <span className="goal-party__check">
              <CheckIcon size={32} />
            </span>
            <p className="goal-party__percent">100%</p>
            <p className="goal-party__title">{goal.title}</p>
            <p className="goal-party__facts">
              {plural(goal.children.length, 'task')} done on {formatDisplayDate(goal.completedDate, { month: 'long', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
        )}
        {canEdit ? (
          <div>
            <ul className="goal-prompts">
              {PROMPTS.map((prompt) => (
                <li key={prompt}>{prompt}</li>
              ))}
            </ul>
            <Textarea
              label="Your reflection (optional)"
              name="reflection"
              rows={5}
              maxLength={5000}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
              error={error}
            />
          </div>
        ) : (
          !goal.reflection && <p className="goal-when__note">{goal.year} is closed for editing, so a reflection can no longer be added.</p>
        )}
      </div>
    </Modal>
  );
}
