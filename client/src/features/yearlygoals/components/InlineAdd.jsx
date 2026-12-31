import { useRef, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { CloseIcon, PlusIcon } from '../../../components/common/Icons.jsx';
import { newRequestId } from '../../spendwise/utils/format.js';
import { levelOf } from '../utils/goals.js';
import { useGoalActions } from './GoalActions.js';

/** Type a title, press Enter, type the next one. Dates and notes can be added through Details. */
export function InlineAdd({ parent }) {
  const { addingTo, setAddingTo, onAdd, onAddWithDetails } = useGoalActions();
  const [title, setTitle] = useState('');
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const requestId = useRef(newRequestId());
  const inputRef = useRef(null);
  const { child } = levelOf(parent);

  if (addingTo !== parent.id) {
    return (
      <button type="button" className="goal-add" onClick={() => setAddingTo(parent.id)}>
        <PlusIcon size={16} />
        Add {child}
      </button>
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving) return;
    if (!title.trim()) {
      setError('Enter a title');
      return;
    }
    setIsSaving(true);
    try {
      await onAdd(parent, { title: title.trim(), requestId: requestId.current });
      requestId.current = newRequestId();
      setTitle('');
      setError(null);
    } catch (failure) {
      setError(failure.fieldErrors?.title || failure.message);
    } finally {
      setIsSaving(false);
      inputRef.current?.focus();
    }
  };

  return (
    <form
      className="goal-add-form"
      onSubmit={handleSubmit}
      onKeyDown={(event) => event.key === 'Escape' && setAddingTo(null)}
      noValidate
    >
      <div className={`input-wrapper ${error ? 'input-wrapper--error' : ''}`}>
        <input
          ref={inputRef}
          className="form-input"
          aria-label={`New ${child} in ${parent.title}`}
          aria-invalid={Boolean(error)}
          placeholder={`New ${child}`}
          maxLength={200}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
        />
      </div>
      <div className="goal-add-form__buttons">
        <Button type="submit" size="sm" disabled={isSaving}>
          Add
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onAddWithDetails(parent, title.trim())}>
          Details
        </Button>
        <button type="button" className="goal-icon-btn" aria-label={`Stop adding ${child}s`} onClick={() => setAddingTo(null)}>
          <CloseIcon size={18} />
        </button>
      </div>
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
