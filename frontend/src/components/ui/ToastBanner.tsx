import React from 'react';
import { Icon } from './Icon';

export type ToastTone = 'success' | 'warn' | 'danger' | 'info';

export interface ToastBannerProps {
  tone?: ToastTone;
  title?: string;
  message: React.ReactNode;
  onDismiss?: () => void;
  action?: React.ReactNode;
  className?: string;
}

const TONE_MAP: Record<ToastTone, { border: string; bg: string; text: string; icon: 'check' | 'alert' | 'info' }> = {
  success: { border: 'border-moss/40 border-l-4 border-l-moss', bg: 'bg-moss-tint/85', text: 'text-moss', icon: 'check' },
  warn: { border: 'border-ochre/40 border-l-4 border-l-ochre', bg: 'bg-ochre-tint/85', text: 'text-ochre', icon: 'alert' },
  danger: { border: 'border-brick/40 border-l-4 border-l-brick', bg: 'bg-brick-tint/85', text: 'text-brick', icon: 'alert' },
  info: { border: 'border-info/40 border-l-4 border-l-info', bg: 'bg-info-tint/85', text: 'text-info', icon: 'info' },
};

export const ToastBanner: React.FC<ToastBannerProps> = ({
  tone = 'info',
  title,
  message,
  onDismiss,
  action,
  className = '',
}) => {
  const cfg = TONE_MAP[tone];
  const isAlert = tone === 'danger' || tone === 'warn';
  return (
    <div
      role={isAlert ? 'alert' : 'status'}
      aria-live={isAlert ? 'assertive' : 'polite'}
      className={`sz-animate-enter flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${cfg.border} ${cfg.bg} ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon name={cfg.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.text}`} />
        <div className="min-w-0 leading-snug">
          {title && <div className={`font-semibold ${cfg.text}`}>{title}</div>}
          <div className={`font-medium ${title ? 'text-ink text-xs mt-0.5' : cfg.text}`}>{message}</div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-surface/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
