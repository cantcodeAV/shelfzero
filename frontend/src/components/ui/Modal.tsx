import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

interface BaseOverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

export const Modal: React.FC<BaseOverlayProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-3xl',
}) => {
  useEscapeClose(open, onClose);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`sz-animate-modal relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-[18px] border border-border bg-surface text-ink shadow-xl ${maxWidthClass}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
};

export const Drawer: React.FC<BaseOverlayProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  useEscapeClose(open, onClose);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`sz-animate-drawer flex h-full w-full flex-col border-l border-border bg-surface text-ink shadow-2xl ${maxWidthClass}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
};

export const ModalCloseButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick,
  label = 'Close dialog',
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-soil hover:border-soil hover:bg-soil-tint"
  >
    <Icon name="close" className="h-5 w-5" />
  </button>
);
