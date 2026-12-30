import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { useMemospaceActions } from '../hooks/useMemospace.js';
import { getRenderer } from '../templates/registry.js';

const MAX_NAME_LENGTH = 40;

/** A gallery template, shown like a memory: use it for a new memory, or give it another name. */
export function TemplateCard({ template, onUse }) {
  const { toast } = useToast();
  const { renameTemplate } = useMemospaceActions();
  const [name, setName] = useState(null); // null while not renaming
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const { Preview, description } = getRenderer(template.type);

  const stopRenaming = () => {
    setName(null);
    setError(null);
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Template name is required');
      return;
    }
    setIsSaving(true);
    try {
      await renameTemplate(template.id, name.trim());
      toast.success('Template renamed');
      stopRenaming();
    } catch (failure) {
      setError(parseApiError(failure).message);
    }
    setIsSaving(false);
  };

  return (
    <article className="memory-card memo-template">
      <div className="memory-card__cover">
        <Preview />
      </div>
      {name === null ? (
        <>
          <h2 className="memory-card__title">{template.name}</h2>
          <p className="memo-template__description">{description}</p>
          <div className="memo-template__actions">
            <Button onClick={() => onUse(template.id)} aria-label={`Use ${template.name}`}>
              Use
            </Button>
            <Button variant="secondary" onClick={() => setName(template.name)} aria-label={`Rename ${template.name}`}>
              Rename
            </Button>
          </div>
        </>
      ) : (
        <form className="memo-template__form" onSubmit={handleSubmit} noValidate>
          <Input
            label="Template name"
            name="templateName"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            error={error}
            hint="Only the name changes. Your memories keep working."
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
          />
          <div className="memo-template__actions">
            <Button type="submit" isLoading={isSaving}>
              Save name
            </Button>
            <Button variant="secondary" disabled={isSaving} onClick={stopRenaming}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}
