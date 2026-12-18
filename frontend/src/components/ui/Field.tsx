import React from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
}) => (
  <div className="space-y-1.5">
    <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink sm:text-[15px]">
      {label}
      {required && (
        <span aria-hidden="true" className="ml-1 text-brick">
          *
        </span>
      )}
    </label>
    {children}
    {error ? (
      <p role="alert" className="text-xs font-medium text-brick">
        {error}
      </p>
    ) : hint ? (
      <p className="text-xs text-ink-muted">{hint}</p>
    ) : null}
  </div>
);
