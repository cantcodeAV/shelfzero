import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warn' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-moss text-surface border border-moss shadow-xs hover:bg-moss-dark active:scale-[0.99] disabled:opacity-50',
  secondary:
    'bg-surface text-ink border border-border shadow-xs hover:border-soil/40 hover:bg-soil-tint/70 active:scale-[0.99] disabled:opacity-50',
  ghost:
    'bg-transparent text-moss border border-transparent hover:bg-moss-tint/80 active:scale-[0.99] disabled:opacity-50',
  warn:
    'bg-ochre-tint text-ochre border border-ochre/30 hover:bg-ochre/15 active:scale-[0.99] disabled:opacity-50',
  danger:
    'bg-brick-tint text-brick border border-brick/30 hover:bg-brick/15 active:scale-[0.99] disabled:opacity-50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 py-1.5 text-xs',
  md: 'min-h-[44px] px-5 py-2 text-sm',
  lg: 'min-h-[48px] px-6 py-2.5 text-base',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}) => (
  <button
    disabled={disabled || loading}
    className={`inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold transition-all duration-150 ${
      SIZE_CLASSES[size]
    } ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
    {...rest}
  >
    {loading && (
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    )}
    {children}
  </button>
);
