import { useState } from 'react';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';

/** Asks before something is deleted for good. Stays open if the deletion fails. */
export function DeleteDialog({ title, message, onDelete, onClose }) {
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async () => {
    setIsDeleting(true);
    try {
      await onDelete();
      onClose();
    } catch (error) {
      toast.error(parseApiError(error).message);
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
      onClose={isDeleting ? undefined : onClose}
    />
  );
}
