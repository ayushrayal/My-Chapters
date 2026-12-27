import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Select } from '../../../components/common/Select.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { useCategories, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { dateError, newRequestId, parseAmount } from '../utils/format.js';
import { AmountInput } from './AmountInput.jsx';
import { FormModal } from './FormModal.jsx';

const LABELS = { expense: 'Expense', income: 'Income', saving: 'Savings' };

function CategoryField({ type, value, onChange, error }) {
  const { data: categories = [] } = useCategories(type);
  const runAction = useSpendwiseAction();
  const [newName, setNewName] = useState(null); // null while the new-category row is closed
  const [newError, setNewError] = useState(null);
  const [isAdding, setIsAdding] = useState(false);

  const addCategory = async () => {
    if (!newName.trim()) {
      setNewError('Enter a category name');
      return;
    }
    setIsAdding(true);
    setNewError(null);
    try {
      const category = await runAction(() => spendwiseApi.createCategory(type, newName.trim()));
      onChange(category);
      setNewName(null);
    } catch (failure) {
      setNewError(failure.message);
    } finally {
      setIsAdding(false);
    }
  };

  // A category added a moment ago is selected before the list reloads
  const options = categories.map((category) => ({ value: category.id, label: category.name }));
  if (value && !options.some((option) => option.value === value.id)) options.push({ value: value.id, label: value.name });
  const other = categories.find((category) => category.isSystem);

  return (
    <div className="spend-category-field">
      <Select
        label="Category"
        name="categoryId"
        required
        options={options}
        value={value?.id || other?.id || ''}
        onChange={(event) => {
          const option = options.find((item) => item.value === event.target.value);
          onChange({ id: option.value, name: option.label });
        }}
        error={error}
      />
      {newName === null ? (
        <button type="button" className="spend-link-btn" onClick={() => setNewName('')}>
          + New category
        </button>
      ) : (
        <div className="spend-category-field__new">
          <Input
            name="newCategory"
            aria-label="New category name"
            placeholder="Category name"
            maxLength={60}
            autoFocus
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault(); // add the category, not the whole form
                addCategory();
              }
            }}
            error={newError}
          />
          <Button variant="secondary" onClick={addCategory} isLoading={isAdding}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}

/** Add or edit one expense, additional income or savings record. */
export function EntryFormModal({ kind, entry = null, today, onClose }) {
  const runAction = useSpendwiseAction();
  const label = LABELS[kind];
  const [requestId] = useState(newRequestId);
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [category, setCategory] = useState(entry?.category || null); // null = the default, Other
  const [date, setDate] = useState(entry?.date || today);
  const [note, setNote] = useState(entry?.note || '');

  const validate = () => {
    const parsed = parseAmount(amount);
    return {
      errors: { amount: parsed.error, date: dateError(date, today) },
      values: { amount: parsed.value, date, note: note.trim(), ...(category && { categoryId: category.id }) }
    };
  };

  return (
    <FormModal
      title={entry ? `Edit ${label}` : `Add ${label}`}
      submitLabel={entry ? 'Save Changes' : `Add ${label}`}
      validate={validate}
      onSave={(values) =>
        entry
          ? runAction(() => spendwiseApi[kind].update(entry.id, values), `${label} updated.`)
          : runAction(() => spendwiseApi[kind].create({ ...values, requestId }), `${label} added.`)
      }
      onClose={onClose}
    >
      {(errors) => (
        <>
          <AmountInput value={amount} onChange={(event) => setAmount(event.target.value)} error={errors.amount} autoFocus />
          {kind !== 'saving' && (
            <CategoryField type={kind} value={category} onChange={setCategory} error={errors.categoryId} />
          )}
          <Input
            label="Date"
            name="date"
            type="date"
            max={today}
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            error={errors.date}
          />
          <Textarea
            label="Note (optional)"
            name="note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            error={errors.note}
          />
        </>
      )}
    </FormModal>
  );
}
