import { useState } from 'react';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { countInside, findParent, levelOf } from '../utils/goals.js';
import { plural } from '../../spendwise/utils/format.js';

/** What deleting `node` does to the item it sits in, when that is not obvious. */
function describeEffect(goal, node) {
  const parent = findParent(goal, node.id);
  if (!parent) return '';
  const others = parent.children.filter((item) => item.id !== node.id);
  if (others.length === 0) return parent.isCompleted ? ` “${parent.title}” will no longer be completed, because nothing is left inside it.` : '';
  const isLastOpen = !node.isCompleted && others.every((item) => item.isCompleted);
  return isLastOpen ? ` “${parent.title}” will then be completed, because everything else in it is done.` : '';
}

export function DeleteGoalDialog({ goal, node, onConfirm, onClose }) {
  const [isDeleting, setIsDeleting] = useState(false);
  const { name } = levelOf(node);
  const inside = countInside(node);

  const handleConfirm = async () => {
    setIsDeleting(true);
    await onConfirm();
  };

  return (
    <ConfirmDialog
      isOpen
      title={`Delete ${name}`}
      message={`Delete “${node.title}”${inside > 0 ? ` and the ${plural(inside, 'item')} inside it` : ''}? This cannot be undone.${describeEffect(goal, node)}`}
      confirmLabel="Delete"
      confirmVariant="danger"
      isLoading={isDeleting}
      onConfirm={handleConfirm}
      onClose={() => !isDeleting && onClose()}
    />
  );
}
