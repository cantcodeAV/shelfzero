import React from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action }) => (
  <div className="rounded-lg border border-line bg-surface p-8 text-center">
    <p className="text-lg font-semibold text-ink">{title}</p>
    {description && <p className="mt-1 text-base text-ink-muted">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);
