import { useState } from 'react';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { FormModal } from '../../spendwise/components/FormModal.jsx';

/** Title, target date and note: the same small form for every level. `node` is null when adding. */
export function PlanFormModal({ name, node = null, initialTitle = '', year, onSave, onClose }) {
  const [title, setTitle] = useState(node?.title || initialTitle);
  const [targetDate, setTargetDate] = useState(node?.targetDate || '');
  const [description, setDescription] = useState(node?.description || '');

  const validate = () => ({
    errors: { title: title.trim() ? undefined : 'Enter a title' },
    values: { title: title.trim(), targetDate: targetDate || null, description: description.trim() }
  });

  return (
    <FormModal
      title={node ? `Edit ${name}` : `Add ${name}`}
      submitLabel={node ? 'Save changes' : `Add ${name}`}
      validate={validate}
      onSave={onSave}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Input
            label="Title"
            name="title"
            required
            maxLength={200}
            autoFocus
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={errors.title}
          />
          <DateField
            label="Target date (optional)"
            value={targetDate}
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            onChange={setTargetDate}
            error={errors.targetDate}
            isInline
          />
          <Textarea
            label="Note (optional)"
            name="description"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            error={errors.description}
          />
        </>
      )}
    </FormModal>
  );
}
