import React from 'react';
import { Button } from './Button';
import { Icon } from './Icon';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  variant?: 'inline' | 'card';
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  onRetry,
  retryLabel = 'Retry',
  variant = 'card',
  className = '',
}) => {
  if (variant === 'inline') {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-brick/40 bg-brick-tint px-4 py-3 text-sm text-brick ${className}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon name="alert" className="h-4 w-4 shrink-0" />
          <span className="font-medium break-words">{message}</span>
        </div>
        {onRetry && (
          <Button size="sm" variant="danger" onClick={onRetry}>
            {retryLabel}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`rounded-lg border border-brick/35 bg-brick-tint/60 p-6 text-center text-ink ${className}`}
    >
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brick-tint text-brick">
        <Icon name="alert" className="h-5 w-5" />
      </div>
      {title && <p className="font-heading text-base font-bold text-brick sm:text-lg">{title}</p>}
      <p className="mx-auto mt-1 max-w-md text-sm text-ink">{message}</p>
      {onRetry && (
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="danger" onClick={onRetry}>
            <Icon name="refresh" className="h-4 w-4" />
            <span>{retryLabel}</span>
          </Button>
        </div>
      )}
    </div>
  );
};
