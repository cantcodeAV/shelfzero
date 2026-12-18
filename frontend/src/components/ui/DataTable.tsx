import React, { useEffect, useMemo, useState } from 'react';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Pagination } from './Pagination';
import { SkeletonCard } from './Skeleton';

export type SortablePrimitive = string | number | Date | null | undefined;

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => SortablePrimitive;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  loading?: boolean;
  loadingLabel?: string;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  rowAriaLabel?: (row: T) => string;
  pageSize?: number;
  resetPageKey?: string | number;
  mobileLayout?: 'cards' | 'scroll';
  caption?: string;
  className?: string;
}

function isMissingSortValue(v: SortablePrimitive): boolean {
  if (v === null || v === undefined || v === '') return true;
  if (typeof v === 'number' && Number.isNaN(v)) return true;
  if (v instanceof Date && Number.isNaN(v.getTime())) return true;
  return false;
}

function parseSortableDate(v: SortablePrimitive): number | null {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(v.trim())) {
    const parsed = Date.parse(v);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function compareSortValues(av: SortablePrimitive, bv: SortablePrimitive, dir: 'asc' | 'desc'): number {
  const aMissing = isMissingSortValue(av);
  const bMissing = isMissingSortValue(bv);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  let cmp = 0;
  if (typeof av === 'number' && typeof bv === 'number') {
    cmp = av - bv;
  } else {
    const ad = parseSortableDate(av);
    const bd = parseSortableDate(bv);
    if (ad !== null && bd !== null) {
      cmp = ad - bd;
    } else {
      cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    }
  }
  return dir === 'asc' ? cmp : -cmp;
}

function shouldIgnoreRowActivation(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, a, input, select, textarea, [role="button"], [role="link"]'));
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  loadingLabel = 'Loading',
  error = null,
  onRetry,
  emptyTitle = 'No records',
  emptyDescription,
  emptyAction,
  onRowClick,
  rowAriaLabel,
  pageSize = 0,
  resetPageKey,
  mobileLayout = 'cards',
  caption,
  className = '',
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  useEffect(() => {
    setPage(1);
  }, [rows.length, resetPageKey, sortKey, sortDir]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getter = col.sortValue;
    return [...rows].sort((a, b) => compareSortValues(getter(a), getter(b), sortDir));
  }, [rows, columns, sortKey, sortDir]);

  const effectiveTotalPages = pageSize > 0 ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
  const safePage = Math.min(Math.max(1, page), effectiveTotalPages);

  useEffect(() => {
    if (page > effectiveTotalPages) {
      setPage(effectiveTotalPages);
    }
  }, [page, effectiveTotalPages]);

  const visibleRows = useMemo(() => {
    if (!pageSize || pageSize <= 0) return sortedRows;
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, pageSize, safePage]);

  if (loading) {
    return <SkeletonCard rows={4} ariaLabel={loadingLabel} className={className} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} className={className} />;
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
        className={className}
      />
    );
  }

  const toggleSort = (col: DataTableColumn<T>) => {
    const nextDir = sortKey === col.key ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc';
    setSortKey(col.key);
    setSortDir(nextDir);
    setPage(1);
    const labelText = typeof col.header === 'string' ? col.header : col.key;
    setSortAnnouncement(`Sorted by ${labelText}, ${nextDir === 'asc' ? 'ascending' : 'descending'}`);
  };

  const handleRowKeyDown = (e: React.KeyboardEvent, row: T) => {
    if (!onRowClick || shouldIgnoreRowActivation(e.target)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onRowClick(row);
    }
  };

  const sortableCols = columns.filter((c) => Boolean(c.sortValue));

  return (
    <div className={`rounded-lg border border-border bg-surface ${className}`}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {sortAnnouncement}
      </div>

      {/* Responsive mobile stacked cards (< 640px) showing all column fields without horizontal clipping */}
      {mobileLayout === 'cards' && (
        <div className="sm:hidden">
          {sortableCols.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-border bg-soil-tint/50 px-3.5 py-2.5 text-xs">
              <label className="font-semibold text-ink-muted" htmlFor="mobile-table-sort">
                Sort:
              </label>
              <select
                id="mobile-table-sort"
                value={sortKey ? `${sortKey}:${sortDir}` : ''}
                onChange={(e) => {
                  if (!e.target.value) {
                    setSortKey(null);
                    setSortAnnouncement('Sort cleared');
                    return;
                  }
                  const [k, d] = e.target.value.split(':') as [string, 'asc' | 'desc'];
                  setSortKey(k);
                  setSortDir(d);
                  setPage(1);
                  const col = columns.find((c) => c.key === k);
                  const labelText = col && typeof col.header === 'string' ? col.header : k;
                  setSortAnnouncement(`Sorted by ${labelText}, ${d === 'asc' ? 'ascending' : 'descending'}`);
                }}
                className="min-h-[38px] rounded-xs border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <option value="">Default order</option>
                {sortableCols.map((col) => {
                  const lbl = typeof col.header === 'string' ? col.header : col.key;
                  return (
                    <React.Fragment key={col.key}>
                      <option value={`${col.key}:asc`}>{lbl} (A→Z / Low→High)</option>
                      <option value={`${col.key}:desc`}>{lbl} (Z→A / High→Low)</option>
                    </React.Fragment>
                  );
                })}
              </select>
            </div>
          )}
          <div className="divide-y divide-border/80">
            {visibleRows.map((row, idx) => (
              <div
                key={rowKey(row, idx)}
                tabIndex={onRowClick ? 0 : undefined}
                role={onRowClick ? 'button' : undefined}
                aria-label={onRowClick && rowAriaLabel ? rowAriaLabel(row) : undefined}
                onClick={
                  onRowClick
                    ? (e) => {
                        if (!shouldIgnoreRowActivation(e.target)) onRowClick(row);
                      }
                    : undefined
                }
                onKeyDown={onRowClick ? (e) => handleRowKeyDown(e, row) : undefined}
                className={`space-y-2 px-4 py-3.5 text-sm ${
                  onRowClick
                    ? 'cursor-pointer transition-colors hover:bg-soil-tint/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus'
                    : ''
                }`}
              >
                {columns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-3">
                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      {col.header}
                    </span>
                    <div className="min-w-0 text-right text-ink">{col.render(row)}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full semantic table (desktop/tablet, or all widths when mobileLayout === 'scroll') */}
      <div className={`${mobileLayout === 'cards' ? 'hidden sm:block' : 'block'} overflow-x-auto`}>
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="border-b border-border bg-soil-tint/60 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <tr>
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const justifyCls =
                  col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : 'justify-between';
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      col.sortValue ? (isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined
                    }
                    className={`${col.sortValue ? 'px-2.5 py-1' : 'px-4 py-3'} ${alignCls} ${col.className ?? ''}`}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={`inline-flex min-h-[44px] w-full items-center ${justifyCls} gap-1.5 rounded-xs px-1.5 py-1.5 font-semibold uppercase tracking-wider text-ink-muted transition-colors hover:bg-soil-tint hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
                      >
                        <span>{col.header}</span>
                        <span aria-hidden="true" className="shrink-0 text-[10px]">
                          {isSorted ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}
                        </span>
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {visibleRows.map((row, idx) => (
              <tr
                key={rowKey(row, idx)}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick && rowAriaLabel ? rowAriaLabel(row) : undefined}
                onClick={
                  onRowClick
                    ? (e) => {
                        if (!shouldIgnoreRowActivation(e.target)) onRowClick(row);
                      }
                    : undefined
                }
                onKeyDown={onRowClick ? (e) => handleRowKeyDown(e, row) : undefined}
                className={
                  onRowClick
                    ? 'cursor-pointer transition-colors hover:bg-soil-tint/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus'
                    : 'transition-colors hover:bg-soil-tint/30'
                }
              >
                {columns.map((col) => {
                  const alignCls =
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                  return (
                    <td key={col.key} className={`px-4 py-3 align-middle text-ink ${alignCls} ${col.className ?? ''}`}>
                      {col.render(row)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageSize > 0 && (
        <Pagination
          page={safePage}
          pageSize={pageSize}
          totalItems={sortedRows.length}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
