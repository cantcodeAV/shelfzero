import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface SearchableOption {
  value: string;
  label: string;
  subtitle?: string;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  label?: string;
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  noResultsText?: string;
  clearLabel?: string;
  clearable?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  label,
  options,
  value,
  onChange,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  noResultsText = 'Nothing found',
  clearLabel = 'Clear',
  clearable = false,
  disabled = false,
  error,
  hint,
  required,
  className = '',
}) => {
  const triggerId = useId();
  const listboxId = useId();
  const msgId = `${triggerId}-msg`;
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = useMemo(() => options.find((o) => o.value === value) ?? null, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const t = window.setTimeout(() => searchRef.current?.focus(), 0);
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('mousedown', handleOutside);
    };
  }, [open]);

  const selectOption = (opt: SearchableOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) selectOption(target);
    }
  };

  return (
    <div ref={rootRef} className={`relative space-y-1.5 ${className}`} onKeyDown={handleKeyDown}>
      {label && (
        <label htmlFor={triggerId} className="block text-sm font-bold text-ink">
          {label}
          {required && (
            <span aria-hidden="true" className="ml-1 text-brick">
              *
            </span>
          )}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          id={triggerId}
          type="button"
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          onClick={() => !disabled && setOpen((v) => !v)}
          className={`flex min-h-[50px] w-full items-center justify-between gap-2 rounded-sm border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink ${
            error
              ? 'border-brick bg-surface'
              : open
                ? 'border-moss bg-surface ring-2 ring-focus/20'
                : 'border-border-strong bg-surface hover:border-border-strong'
          }`}
        >
          <span className={`min-w-0 truncate ${selected ? 'font-medium text-ink' : 'text-ink-muted'}`}>
            {selected ? selected.label : placeholder}
          </span>
          <Icon
            name="chevron-down"
            className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {clearable && selected && !disabled && (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={() => onChange('')}
            className="absolute right-8 inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-muted hover:bg-soil-tint hover:text-ink"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-md border border-border bg-surface p-2 shadow-md">
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="mb-1.5 min-h-[40px] w-full rounded-sm border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-moss focus:outline-none"
          />
          <ul id={listboxId} role="listbox" className="max-h-60 space-y-0.5 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-ink-muted">{noResultsText}</li>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <li key={opt.value} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectOption(opt)}
                      className={`flex min-h-[50px] w-full items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isSelected
                          ? 'bg-moss-tint font-semibold text-moss-dark'
                          : isActive
                            ? 'bg-soil-tint text-ink'
                            : 'text-ink hover:bg-soil-tint/70'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block break-words">{opt.label}</span>
                        {opt.subtitle && (
                          <span className="block text-xs font-normal text-ink-muted">{opt.subtitle}</span>
                        )}
                      </span>
                      {isSelected && <Icon name="check" className="h-4 w-4 shrink-0 text-moss" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {error ? (
        <p id={msgId} role="alert" className="text-xs font-medium text-brick">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
};
