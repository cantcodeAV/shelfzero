import React from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({ label, htmlFor, hint, children }) => (
  <div className="space-y-1.5">
    <label htmlFor={htmlFor} className="block text-base font-medium text-ink">
      {label}
    </label>
    {children}
    {hint && <p className="text-sm text-ink-muted">{hint}</p>}
  </div>
);

