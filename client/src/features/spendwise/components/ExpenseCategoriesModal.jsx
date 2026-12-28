import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { useCategories, useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatMoney, parseAmount } from '../utils/format.js';
import { AmountInput } from './AmountInput.jsx';
import { DeleteDialog } from './DeleteDialog.jsx';
import { FormModal } from './FormModal.jsx';
import { SectionState } from './SectionState.jsx';

/** Add or edit an expense category. A budget is always required. */
function CategoryFormModal({ category = null, onClose }) {
  const runAction = useSpendwiseAction();
  const [name, setName] = useState(category?.name || '');
  const [budget, setBudget] = useState(category?.budget ? String(category.budget) : '');
  const isSystem = Boolean(category?.isSystem);

  const validate = () => {
    const parsed = parseAmount(budget, 'Budget amount');
    return {
      errors: { name: name.trim() ? undefined : 'Category name is required', budget: parsed.error },
      values: { budget: parsed.value, ...(!isSystem && { name: name.trim() }) }
    };
  };

  return (
    <FormModal
      title={category ? 'Edit Category' : 'Add Category'}
      submitLabel={category ? 'Save Changes' : 'Add Category'}
      validate={validate}
      onSave={(values) =>
        category
          ? runAction(() => spendwiseApi.updateCategory('expense', category.id, values), 'Category updated.')
          : runAction(() => spendwiseApi.createCategory('expense', values), 'Category added.')
      }
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Input
            label="Category name"
            name="name"
            placeholder="e.g. Family"
            maxLength={60}
            required
            disabled={isSystem}
            autoFocus={!category}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
            hint={isSystem ? 'The default category keeps its name.' : undefined}
          />
          <AmountInput
            label="Budget amount"
            name="budget"
            autoFocus={Boolean(category)}
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            error={errors.budget}
            hint="For one salary cycle. It carries forward to every new cycle."
          />
        </>
      )}
    </FormModal>
  );
}

/** Expense categories with their budgets. The form and delete dialogs replace the list while open. */
export function ExpenseCategoriesModal({ onClose, onDeleted }) {
  const query = useCategories('expense');
  const runAction = useSpendwiseAction();
  const [dialog, setDialog] = useState(null); // { name: 'form' | 'delete', category? }
  const back = () => setDialog(null);

  if (dialog?.name === 'form') return <CategoryFormModal category={dialog.category} onClose={back} />;
  if (dialog?.name === 'delete') {
    const { id, name } = dialog.category;
    return (
      <DeleteDialog
        title="Delete category"
        message={`Delete ${name} and its budget? Its expenses move to Other and count towards the Other budget.`}
        onDelete={async () => {
          await runAction(() => spendwiseApi.deleteCategory('expense', id), 'Category deleted. Its records moved to Other.');
          onDeleted?.(id);
        }}
        onClose={back}
      />
    );
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Categories & Budgets"
      subtitle="Each budget is for one salary cycle."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
          <Button onClick={() => setDialog({ name: 'form' })}>+ Add Category</Button>
        </>
      }
    >
      <SectionState query={query}>
        <ul className="spend-rows">
          {query.data?.map((category) => (
            <li key={category.id} className="spend-row">
              <div className="spend-row__main">
                <span className="spend-row__title">{category.name}</span>
                <span className="spend-row__detail">
                  {category.itemCount} {category.itemCount === 1 ? 'expense' : 'expenses'}
                </span>
              </div>
              {category.budget === null ? (
                <span className="spend-row__amount spend-row__amount--missing">No budget</span>
              ) : (
                <span className="spend-row__amount">{formatMoney(category.budget)}</span>
              )}
              <div className="spend-row__actions">
                <IconButton size="sm" ariaLabel={`Edit ${category.name}`} onClick={() => setDialog({ name: 'form', category })}>
                  <EditIcon size={15} />
                </IconButton>
                {!category.isSystem && (
                  <IconButton size="sm" ariaLabel={`Delete ${category.name}`} onClick={() => setDialog({ name: 'delete', category })}>
                    <TrashIcon size={15} />
                  </IconButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      </SectionState>
    </Modal>
  );
}
