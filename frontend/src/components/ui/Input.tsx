import React, { forwardRef, useId } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      required,
      leftAdornment,
      rightAdornment,
      wrapperClassName = '',
      className = '',
      id,
      disabled,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const messageId = `${inputId}-msg`;

    return (
      <div className={`space-y-1.5 ${wrapperClassName}`}>
        {label && (
          <label htmlFor={inputId} className="block text-sm font-bold text-ink">
            {label}
            {required && (
              <span aria-hidden="true" className="ml-1 text-brick">
                *
              </span>
            )}
          </label>
        )}
        <div
          className={`flex min-h-[50px] items-center gap-2 rounded-sm border px-3 transition-colors ${
            error
              ? 'border-brick bg-surface focus-within:ring-2 focus-within:ring-brick/30'
              : disabled
                ? 'border-border bg-disabled text-disabled-ink'
                : 'border-border-strong bg-surface focus-within:border-moss focus-within:ring-2 focus-within:ring-focus/20'
          }`}
        >
          {leftAdornment && <span className="shrink-0 text-ink-muted">{leftAdornment}</span>}
          <input
            ref={ref}
            id={inputId}
            required={required}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? messageId : undefined}
            className={`w-full min-w-0 bg-transparent py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none disabled:cursor-not-allowed disabled:text-disabled-ink ${className}`}
            {...rest}
          />
          {rightAdornment && <span className="shrink-0 text-ink-muted">{rightAdornment}</span>}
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
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    { label, hint, error, required, wrapperClassName = '', className = '', id, disabled, rows = 3, ...rest },
    ref,
  ) => {
    const autoId = useId();
    const areaId = id ?? autoId;
    const messageId = `${areaId}-msg`;

    return (
      <div className={`space-y-1.5 ${wrapperClassName}`}>
        {label && (
          <label htmlFor={areaId} className="block text-sm font-bold text-ink">
            {label}
            {required && (
              <span aria-hidden="true" className="ml-1 text-brick">
                *
              </span>
            )}
          </label>
        )}
        <textarea
          ref={ref}
          id={areaId}
          rows={rows}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={`w-full rounded-sm border px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink ${
            error
              ? 'border-brick bg-surface focus:ring-2 focus:ring-brick/30'
              : 'border-border-strong bg-surface focus:border-moss focus:ring-2 focus:ring-focus/20'
          } ${className}`}
          {...rest}
        />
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
Textarea.displayName = 'Textarea';
