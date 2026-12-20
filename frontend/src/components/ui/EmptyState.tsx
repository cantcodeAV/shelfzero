import React from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, icon, action, className = '' }) => (
  <div className={`rounded-lg border border-border bg-surface px-6 py-10 text-center text-ink ${className}`}>
    {icon && (
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-soil-tint text-soil">
        {icon}
      </div>
    )}
    <p className="text-lg font-bold text-ink">{title}</p>
    {description && <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">{description}</p>}
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);
