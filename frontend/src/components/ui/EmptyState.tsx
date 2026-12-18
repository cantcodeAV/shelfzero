import React from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  action,
  className = '',
}) => (
  <div
    className={`rounded-lg border border-border bg-surface p-8 text-center text-ink ${className}`}
  >
    {icon && (
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-soil-tint text-soil">
        {icon}
      </div>
    )}
    <p className="font-heading text-lg font-semibold text-ink">{title}</p>
    {description && <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);
