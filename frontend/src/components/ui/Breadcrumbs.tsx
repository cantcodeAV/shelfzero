import React from 'react';
import { Link } from 'react-router-dom';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items, className = '' }) => {
  if (!items || items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className={`text-xs text-ink-muted ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex min-w-0 max-w-full items-center gap-1">
              {idx > 0 && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="h-3.5 w-3.5 shrink-0 text-ink-muted/70"
                >
                  <path
                    d="M6 3.5L10.5 8L6 12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {item.to && !isLast ? (
                <Link
                  to={item.to}
                  className="inline-flex min-h-[28px] max-w-full items-center rounded-xs px-1 py-0.5 font-medium leading-relaxed text-ink-muted underline-offset-2 transition-colors hover:text-moss hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span className="break-words">{item.label}</span>
                </Link>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={`inline-flex min-h-[28px] max-w-full items-center px-1 py-0.5 leading-relaxed break-words ${
                    isLast ? 'font-semibold text-ink' : 'font-medium text-ink-muted'
                  }`}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
