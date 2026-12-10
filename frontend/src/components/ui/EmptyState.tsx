import React from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action }) => (
  <div className="rounded-lg border border-border bg-surface p-8 text-center">
    <p className="font-heading text-lg font-semibold text-soil">{title}</p>
    {description && <p className="mt-1 text-base text-ink-muted">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);
