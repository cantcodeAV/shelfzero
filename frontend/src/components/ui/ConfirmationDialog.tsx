import React from 'react';
import { Button } from './Button';
import { ErrorState } from './ErrorState';
import { Modal, ModalCloseButton } from './Modal';

export interface ConfirmationDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: React.ReactNode;
  details?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'next' | 'warn' | 'danger';
  loading?: boolean;
  error?: string | null;
}

/** Asks before anything that cannot be undone with one tap. Says what will happen in plain words. */
export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Go back',
  variant = 'primary',
  loading = false,
  error = null,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-lg" closeDisabled={loading}>
    <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5 sm:px-6">
      <h2 className="text-xl font-extrabold text-ink">{title}</h2>
      <ModalCloseButton onClick={onClose} />
    </div>
    <div className="space-y-4 overflow-y-auto px-5 pb-5 text-base text-ink sm:px-6">
      <div>{message}</div>
      {details && <div className="rounded-md bg-soil-tint p-4 text-sm text-ink">{details}</div>}
      {error && <ErrorState variant="inline" message={error} />}
    </div>
    <div className="flex flex-col-reverse gap-2.5 border-t border-border px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
      <Button variant="secondary" onClick={onClose} disabled={loading}>
        {cancelLabel}
      </Button>
      <Button variant={variant === 'primary' ? 'next' : variant} onClick={onConfirm} loading={loading}>
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);
