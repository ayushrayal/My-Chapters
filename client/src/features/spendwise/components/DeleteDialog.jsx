import { useState } from 'react';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { useToast } from '../../../context/ToastContext.jsx';

/** Asks before deleting. Stays open with an error toast if the delete fails. */
export function DeleteDialog({ title, message, onDelete, onClose }) {
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async () => {
    setIsDeleting(true);
    try {
      await onDelete();
      onClose();
    } catch (error) {
      toast.error(error?.message || 'Could not delete. Please try again.');
      setIsDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      isOpen
      title={title}
      message={message}
      confirmLabel="Delete"
      confirmVariant="danger"
      isLoading={isDeleting}
      onConfirm={handleConfirm}
      onClose={onClose}
    />
  );
}
