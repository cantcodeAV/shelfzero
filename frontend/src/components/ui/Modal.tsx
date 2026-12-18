import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

interface BaseOverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  closeDisabled?: boolean;
}

let openOverlayCount = 0;
let previousBodyOverflow = '';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useOverlayAccessibility(
  open: boolean,
  onClose: () => void,
  containerRef: React.RefObject<HTMLDivElement>,
  closeDisabled?: boolean,
) {
  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    if (openOverlayCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openOverlayCount += 1;

    const focusTimer = window.setTimeout(() => {
      const panel = containerRef.current;
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const firstFocusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panel.focus();
      }
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabled) {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const panel = containerRef.current;
        if (!panel) return;
        const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      openOverlayCount = Math.max(0, openOverlayCount - 1);
      if (openOverlayCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open, onClose, containerRef, closeDisabled]);
}

export const Modal: React.FC<BaseOverlayProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-3xl',
  closeDisabled = false,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayAccessibility(open, onClose, panelRef, closeDisabled);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-backdrop/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (!closeDisabled && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`sz-animate-modal relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl border border-border bg-surface text-ink shadow-lg outline-none ${maxWidthClass}`}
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
  closeDisabled = false,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayAccessibility(open, onClose, panelRef, closeDisabled);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-backdrop/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (!closeDisabled && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`sz-animate-drawer flex h-full w-full flex-col border-l border-border bg-surface text-ink shadow-lg outline-none ${maxWidthClass}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
};

export const ModalCloseButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick,
  label = 'Close',
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-ink-muted transition-colors hover:border-border-strong hover:bg-soil-tint hover:text-ink"
  >
    <Icon name="close" className="h-5 w-5" />
  </button>
);
