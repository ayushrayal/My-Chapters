import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Select } from '../../../components/common/Select.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { useCategories, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { dateError, newRequestId, parseAmount } from '../utils/format.js';
import { AmountInput } from './AmountInput.jsx';
import { FormModal } from './FormModal.jsx';

const LABELS = { expense: 'Expense', income: 'Income', saving: 'Savings' };

/** Category select with a row to add a new one. A new expense category also needs its budget. */
function CategoryField({ type, value, onChange, error }) {
  const { data: categories = [] } = useCategories(type);
  const runAction = useSpendwiseAction();
  const [newName, setNewName] = useState(null); // null while the new-category row is closed
  const [newBudget, setNewBudget] = useState('');
  const [newErrors, setNewErrors] = useState({});
  const [isAdding, setIsAdding] = useState(false);

  const addCategory = async () => {
    const budget = type === 'expense' ? parseAmount(newBudget, 'Budget amount') : {};
    const errors = { name: newName.trim() ? undefined : 'Enter a category name', budget: budget.error };
    setNewErrors(errors);
    if (errors.name || errors.budget) return;
    setIsAdding(true);
    try {
      const category = await runAction(() => spendwiseApi.createCategory(type, { name: newName.trim(), ...(budget.value && { budget: budget.value }) }));
      onChange(category);
      setNewName(null);
      setNewBudget('');
    } catch (failure) {
      const fieldErrors = failure.fieldErrors || {};
      setNewErrors(fieldErrors.name || fieldErrors.budget ? fieldErrors : { name: failure.message });
    } finally {
      setIsAdding(false);
    }
  };

  const addOnEnter = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault(); // add the category, not the whole form
      addCategory();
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
            onKeyDown={addOnEnter}
            error={newErrors.name}
          />
          {type === 'expense' && (
            <AmountInput
              label={null}
              name="newCategoryBudget"
              aria-label="New category budget"
              placeholder="Budget"
              value={newBudget}
              onChange={(event) => setNewBudget(event.target.value)}
              onKeyDown={addOnEnter}
              error={newErrors.budget}
            />
          )}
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
          <DateField
            label="Date"
            min="2000-01-01"
            max={today}
            required
            isClearable={false}
            isInline
            value={date}
            onChange={setDate}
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
