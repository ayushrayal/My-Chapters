import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { EditIcon, TrashIcon } from '../../../components/common/Icons.jsx';
import { useSpendwiseAction } from '../hooks/useSpendwise.js';
import { spendwiseApi } from '../services/spendwise.api.js';
import { formatDate, formatMoney } from '../utils/format.js';
import { DeleteDialog } from './DeleteDialog.jsx';
import { EntryFormModal } from './EntryFormModal.jsx';

/** History of expenses, income or savings with edit and delete. */
export function EntryList({ kind, query, today, emptyText }) {
  const runAction = useSpendwiseAction();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { items, hasNextPage, isFetchingNextPage, fetchNextPage, isPlaceholderData } = query;

  if (items.length === 0) return <p className="spend-empty-text">{emptyText}</p>;

  const describe = (entry) => `${entry.category?.name || 'Savings'} ${formatMoney(entry.amount)}, ${formatDate(entry.date)}`;

  return (
    <>
      <ul className={`spend-rows ${isPlaceholderData ? 'spend-rows--updating' : ''}`}>
        {items.map((entry) => (
          <li key={entry.id} className="spend-row">
            <div className="spend-row__main">
              <span className="spend-row__title">{entry.category?.name || formatDate(entry.date)}</span>
              <span className="spend-row__detail">
                {[entry.category && formatDate(entry.date), entry.note].filter(Boolean).join(' · ')}
              </span>
            </div>
            <span className="spend-row__amount">{formatMoney(entry.amount)}</span>
            <div className="spend-row__actions">
              <IconButton size="sm" ariaLabel={`Edit ${describe(entry)}`} onClick={() => setEditing(entry)}>
                <EditIcon size={15} />
              </IconButton>
              <IconButton size="sm" ariaLabel={`Delete ${describe(entry)}`} onClick={() => setDeleting(entry)}>
                <TrashIcon size={15} />
              </IconButton>
            </div>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <Button variant="secondary" isFullWidth isLoading={isFetchingNextPage} onClick={() => fetchNextPage()} className="spend-more">
          Show more
        </Button>
      )}

      {editing && <EntryFormModal kind={kind} entry={editing} today={today} onClose={() => setEditing(null)} />}
      {deleting && (
        <DeleteDialog
          title="Delete record"
          message={`Delete ${describe(deleting)}? Your balance will be updated. This cannot be undone.`}
          onDelete={() => runAction(() => spendwiseApi[kind].remove(deleting.id), 'Record deleted.')}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
