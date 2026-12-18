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
  variant?: 'primary' | 'warn' | 'danger';
  loading?: boolean;
  error?: string | null;
}

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  error = null,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md" closeDisabled={loading}>
    <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
      <h2 className="font-heading text-lg font-bold text-ink">{title}</h2>
      <ModalCloseButton onClick={onClose} />
    </div>
    <div className="space-y-3 px-5 py-4 text-sm text-ink">
      <div className="leading-relaxed">{message}</div>
      {details && (
        <div className="rounded-sm border border-border bg-soil-tint/60 p-3 text-xs text-ink-muted">
          {details}
        </div>
      )}
      {error && <ErrorState variant="inline" message={error} />}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-soil-tint/40 px-5 py-3.5">
      <Button variant="secondary" onClick={onClose} disabled={loading}>
        {cancelLabel}
      </Button>
      <Button variant={variant} onClick={onConfirm} loading={loading}>
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);
