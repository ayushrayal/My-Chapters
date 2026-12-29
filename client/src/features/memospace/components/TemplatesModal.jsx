import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { useMemospaceActions } from '../hooks/useMemospace.js';
import { getRenderer } from '../templates/registry.js';

const MAX_NAME_LENGTH = 40;

function TemplateRow({ template, onUse }) {
  const { toast } = useToast();
  const { renameTemplate } = useMemospaceActions();
  const [name, setName] = useState(null); // null while not renaming
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const { Preview, description } = getRenderer(template.type);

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
      setName(null);
    } catch (failure) {
      setError(parseApiError(failure).message);
    }
    setIsSaving(false);
  };

  return (
    <li className="template-row">
      <div className="template-row__preview">
        <Preview />
      </div>
      {name === null ? (
        <>
          <h3 className="template-row__name">{template.name}</h3>
          <p className="template-row__description">{description}</p>
          <div className="memo-actions">
            <Button onClick={() => onUse(template.id)}>Use this template</Button>
            <Button variant="secondary" onClick={() => setName(template.name)}>
              Rename
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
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
          <div className="memo-actions template-row__form-actions">
            <Button type="submit" isLoading={isSaving}>
              Save name
            </Button>
            <Button
              variant="secondary"
              disabled={isSaving}
              onClick={() => {
                setName(null);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

export function TemplatesModal({ templates, onUse, onClose }) {
  return (
    <Modal isOpen onClose={onClose} title="Gallery templates" subtitle="How a memory is shown when you open it">
      {templates.length === 0 ? (
        <EmptyState title="No templates available" subtitle="Please check again later." />
      ) : (
        <ul className="template-list">
          {templates.map((template) => (
            <TemplateRow key={template.id} template={template} onUse={onUse} />
          ))}
        </ul>
      )}
    </Modal>
  );
}
