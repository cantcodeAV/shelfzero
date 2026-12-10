import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warn';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand text-white border border-brand hover:bg-brand-hover disabled:opacity-50',
  secondary:
    'bg-surface text-ink border border-line hover:border-ink-muted hover:bg-canvas disabled:opacity-50',
  ghost:
    'bg-transparent text-brand border border-transparent hover:bg-brand-tint disabled:opacity-50',
  warn:
    'bg-warn-tint text-warn border border-warn-border hover:bg-warn/10 disabled:opacity-50',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  fullWidth = false,
  className = '',
  children,
  ...rest
}) => (
  <button
    className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md px-4 py-2.5 text-base font-semibold transition-colors ${
      VARIANT_CLASSES[variant]
    } ${fullWidth ? 'w-full' : ''} ${className}`}
    {...rest}
  >
    {children}
  </button>
);
