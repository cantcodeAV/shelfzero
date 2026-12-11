import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warn';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-moss text-surface border border-moss hover:bg-moss-dark disabled:opacity-50',
  secondary:
    'bg-surface text-soil border border-soil hover:bg-soil-tint disabled:opacity-50',
  ghost:
    'bg-transparent text-moss border border-transparent hover:bg-moss-tint disabled:opacity-50',
  warn:
    'bg-ochre-tint text-ochre border border-ochre hover:bg-soil-tint disabled:opacity-50',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  fullWidth = false,
  className = '',
  children,
  ...rest
}) => (
  <button
    className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-sm px-4 py-2.5 text-base font-semibold transition-colors ${
      VARIANT_CLASSES[variant]
    } ${fullWidth ? 'w-full' : ''} ${className}`}
    {...rest}
  >
    {children}
  </button>
);
