import React from 'react';
import { Button } from './Button';

export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  pageSize,
  totalItems,
  onPageChange,
  className = '',
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  if (totalItems <= pageSize) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <nav
      aria-label="Table pagination"
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-soil-tint/30 px-4 py-2.5 text-xs text-ink-muted ${className}`}
    >
      <span className="tabular-nums font-medium">
        Showing <strong className="text-ink">{start}</strong>–<strong className="text-ink">{end}</strong> of{' '}
        <strong className="text-ink">{totalItems}</strong>
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label={`Previous page, go to page ${Math.max(1, page - 1)}`}
          className="min-h-[44px] sm:min-h-[40px]"
        >
          ← Previous
        </Button>
        <span className="px-2 font-semibold tabular-nums text-ink" aria-live="polite">
          {page} / {totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label={`Next page, go to page ${Math.min(totalPages, page + 1)}`}
          className="min-h-[44px] sm:min-h-[40px]"
        >
          Next →
        </Button>
      </div>
    </nav>
  );
};
