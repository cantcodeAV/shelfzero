import React, { useId, useRef } from 'react';

export interface TabItem {
  id: string;
  label: React.ReactNode;
  badge?: number | string;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  variant?: 'underline' | 'segmented';
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onChange,
  ariaLabel,
  variant = 'underline',
  className = '',
}) => {
  const baseId = useId();
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const enabledIndices = items.map((it, i) => (!it.disabled ? i : -1)).filter((i) => i >= 0);
    if (enabledIndices.length === 0) return;
    const pos = enabledIndices.indexOf(idx);

    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = enabledIndices[(pos + 1) % enabledIndices.length];
    } else if (e.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      nextIdx = enabledIndices[0];
    } else if (e.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }
    if (nextIdx !== null) {
      e.preventDefault();
      btnRefs.current[nextIdx]?.focus();
      onChange(items[nextIdx].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={
        variant === 'segmented'
          ? `inline-flex max-w-full flex-wrap gap-1 rounded-[14px] border border-border/75 bg-wash/80 p-1 ${className}`
          : `flex max-w-full flex-wrap gap-1 border-b border-border/80 ${className}`
      }
    >
      {items.map((item, idx) => {
        const selected = item.id === activeId;
        const tabCls =
          variant === 'segmented'
            ? selected
              ? 'bg-surface text-ink shadow-xs'
              : 'text-ink-muted hover:text-ink'
            : selected
              ? 'border-b-2 border-moss text-ink'
              : 'border-b-2 border-transparent text-ink-muted hover:text-ink';

        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            id={`${baseId}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onClick={() => !item.disabled && onChange(item.id)}
            className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[10px] px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-[13px] disabled:cursor-not-allowed disabled:opacity-50 ${tabCls}`}
          >
            <span className="break-words text-center">{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`rounded-full px-2 py-0.5 tabular-nums text-[11px] font-bold ${
                  selected ? 'bg-moss-tint text-moss' : 'bg-soil-tint text-ink-muted'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
