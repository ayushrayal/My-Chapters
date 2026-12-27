import { useId, useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Modal } from '../../../components/common/Modal.jsx';

/**
 * Modal form used by every SpendWise dialog.
 * `validate` returns { errors } or { values }; `onSave(values)` may reject with
 * { message, fieldErrors }. Fields are rendered by `children(errors)`.
 */
export function FormModal({ title, subtitle, submitLabel, validate, onSave, onClose, children }) {
  const formId = useId();
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // A save in progress must finish before the dialog can close, so its result is never hidden
  const close = () => {
    if (!isSaving) onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError(null);
    const { errors: found, values } = validate();
    const invalid = Object.fromEntries(Object.entries(found || {}).filter(([, message]) => message));
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;

    setIsSaving(true);
    try {
      await onSave(values);
      onClose();
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {};
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setFormError(error?.message || 'Could not save. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      title={title}
      subtitle={subtitle}
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} isLoading={isSaving}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} className="spend-form" onSubmit={handleSubmit} onChange={() => setErrors({})} noValidate>
        {formError && (
          <div className="alert alert--error" role="alert">
            <p>{formError}</p>
          </div>
        )}
        {children(errors)}
      </form>
    </Modal>
  );
}
