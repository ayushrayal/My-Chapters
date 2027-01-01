import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { EditIcon } from '../../../components/common/Icons.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';

/** A habit's description, edited in place. It is the one thing that can always be changed. */
export function HabitDescription({ description, canEdit, onSave }) {
  const [draft, setDraft] = useState(null); // null while reading
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const close = () => {
    setDraft(null);
    setError(null);
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    const next = draft.trim();
    if (next === description) return close();
    setError(null);
    setIsSaving(true);
    try {
      await onSave(next);
      return close();
    } catch (failure) {
      return setError(failure.fieldErrors?.description || failure.message);
    } finally {
      setIsSaving(false);
    }
  };

  if (draft !== null) {
    return (
      <form className="habit-description-form" onSubmit={handleSubmit}>
        <Textarea
          label="Description"
          name="description"
          rows={2}
          maxLength={500}
          autoFocus
          disabled={isSaving}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && !isSaving && close()}
          error={error}
        />
        <div className="habit-description-form__actions">
          <Button type="submit" size="sm" isLoading={isSaving}>
            Save
          </Button>
          <Button variant="secondary" size="sm" disabled={isSaving} onClick={close}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  if (!description && !canEdit) return null;
  return (
    <div className="habit-description">
      <p>{description || 'No description yet'}</p>
      {canEdit && (
        <button type="button" className="goal-icon-btn habit-description__edit" aria-label="Edit description" title="Edit description" onClick={() => setDraft(description)}>
          <EditIcon size={16} />
        </button>
      )}
    </div>
  );
}
