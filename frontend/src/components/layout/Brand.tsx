import React from 'react';
import { Link } from 'react-router-dom';

export const LeafMark: React.FC<{ className?: string }> = ({ className = 'h-8 w-8' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" className="fill-moss" />
    <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" className="fill-ochre" />
  </svg>
);

export const Brand: React.FC<{ to: string; label?: string }> = ({ to, label = 'ShelfZero' }) => (
  <Link to={to} aria-label={label} className="inline-flex min-h-[44px] items-center gap-2 rounded-sm">
    <LeafMark className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
    <span className="font-brand text-lg font-extrabold sm:text-xl">
      <span className="text-moss">Shelf</span>
      <span className="text-ochre">Zero</span>
    </span>
  </Link>
);
