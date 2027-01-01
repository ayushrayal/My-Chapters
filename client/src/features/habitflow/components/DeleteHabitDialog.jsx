import { useState } from 'react';
import { Button } from '../../../components/common/Button.jsx';
import { Modal } from '../../../components/common/Modal.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { DeleteDialog } from '../../spendwise/components/DeleteDialog.jsx';
import { plural } from '../../spendwise/utils/format.js';
import { yearOf } from '../utils/habits.js';

/** With closed years behind it, deleting a habit asks what should happen to them. */
export function DeleteHabitDialog({ habit, today, onDelete, onClose }) {
  const { toast } = useToast();
  const [history, setHistory] = useState('keep');
  const [isDeleting, setIsDeleting] = useState(false);
  const year = yearOf(today);
  const firstYear = yearOf(habit.startDate);
  const recorded = habit.stats.successful + habit.stats.unsuccessful;

  if (habit.lastYear !== null || firstYear >= year) {
    const inside = habit.lastYear !== null ? ' and its whole history' : recorded > 0 ? ` and its ${plural(recorded, 'check-in')}` : '';
    return <DeleteDialog title="Delete habit" message={`Delete “${habit.name}”${inside}? This cannot be undone.`} onDelete={() => onDelete('delete')} onClose={onClose} />;
  }

  const closed = firstYear === year - 1 ? String(firstYear) : `${firstYear} to ${year - 1}`;
  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(history);
      onClose();
    } catch (error) {
      toast.error(error.message);
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen
      size="sm"
      title="Delete habit"
      subtitle={habit.name}
      onClose={() => !isDeleting && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete} isLoading={isDeleting}>
            Delete
          </Button>
        </>
      }
    >
      <p className="habit-state__note">The habit and its {year} check-ins are deleted. This cannot be undone. What about its history?</p>
      <div className="habit-history" role="radiogroup" aria-label="Earlier years">
        {[
          ['keep', `Keep ${closed}`, 'Still there when you look back, read-only'],
          ['delete', 'Delete everything', `Also removes all check-ins of ${closed}`]
        ].map(([id, title, detail]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={history === id}
            className={`goal-when__option ${history === id ? 'goal-when__option--active' : ''}`}
            onClick={() => setHistory(id)}
          >
            <strong>{title}</strong>
            <span>{detail}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
