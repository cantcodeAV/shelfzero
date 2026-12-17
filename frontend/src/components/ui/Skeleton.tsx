import React from 'react';

export const SkeletonLine: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div aria-hidden="true" className={`skeleton-bar ${className}`} />
);

export const SkeletonCard: React.FC<{ rows?: number; className?: string }> = ({
  rows = 3,
  className = '',
}) => (
  <div
    role="status"
    aria-label="Loading content"
    className={`space-y-3 rounded-sm border border-border bg-surface p-5 ${className}`}
  >
    <SkeletonLine className="h-5 w-1/3" />
    {Array.from({ length: rows }).map((_, idx) => (
      <SkeletonLine key={idx} className={`h-4 ${idx === rows - 1 ? 'w-2/3' : 'w-full'}`} />
    ))}
    <span className="sr-only">Loading...</span>
  </div>
);
