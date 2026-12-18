import React from 'react';
import { Tabs, type TabItem } from './Tabs';

export interface SegmentedControlProps<T extends string = string> {
  options: { id: T; label: React.ReactNode; badge?: number | string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel = 'View selector',
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <Tabs
      items={options as TabItem[]}
      activeId={value}
      onChange={(id) => onChange(id as T)}
      ariaLabel={ariaLabel}
      variant="segmented"
      className={className}
    />
  );
}
