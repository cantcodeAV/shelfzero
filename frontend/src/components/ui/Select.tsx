import React, { forwardRef, useId } from 'react';
import { Icon } from './Icon';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      required,
      options,
      children,
      wrapperClassName = '',
      className = '',
      id,
      disabled,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const selectId = id ?? autoId;
    const messageId = `${selectId}-msg`;

    return (
      <div className={`space-y-1.5 ${wrapperClassName}`}>
        {label && (
          <label htmlFor={selectId} className="block text-sm font-bold text-ink">
            {label}
            {required && (
              <span aria-hidden="true" className="ml-1 text-brick">
                *
              </span>
            )}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            required={required}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? messageId : undefined}
            className={`min-h-[50px] w-full appearance-none rounded-sm border py-2 pl-3 pr-9 text-sm font-medium text-ink transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink ${
              error
                ? 'border-brick bg-surface focus:ring-2 focus:ring-brick/30'
                : 'border-border-strong bg-surface focus:border-moss focus:ring-2 focus:ring-focus/20'
            } ${className}`}
            {...rest}
          >
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ink-muted">
            <Icon name="chevron-down" className="h-4 w-4" />
          </span>
        </div>
        {error ? (
          <p id={messageId} role="alert" className="text-xs font-medium text-brick">
            {error}
          </p>
        ) : hint ? (
          <p id={messageId} className="text-xs text-ink-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  },
);
Select.displayName = 'Select';
