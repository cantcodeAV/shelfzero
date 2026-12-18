import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warn' | 'danger' | 'info';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-moss text-on-moss border border-moss shadow-xs hover:bg-moss-dark active:scale-[0.99] disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  secondary:
    'bg-surface text-ink border border-border shadow-xs hover:border-border-strong hover:bg-soil-tint/70 active:scale-[0.99] disabled:bg-disabled disabled:text-disabled-ink',
  ghost:
    'bg-transparent text-moss border border-transparent hover:bg-moss-tint/80 active:scale-[0.99] disabled:text-disabled-ink disabled:hover:bg-transparent',
  warn:
    'bg-ochre-tint text-ochre border border-ochre/35 hover:bg-ochre/15 active:scale-[0.99] disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  danger:
    'bg-brick-tint text-brick border border-brick/35 hover:bg-brick/15 active:scale-[0.99] disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  info:
    'bg-info-tint text-info border border-info/35 hover:bg-info/15 active:scale-[0.99] disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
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
  type = 'button',
  className = '',
  children,
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={`inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold leading-snug transition-all duration-150 disabled:cursor-not-allowed ${
      SIZE_CLASSES[size]
    } ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
    {...rest}
  >
    {loading && (
      <span
        aria-hidden="true"
        className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    )}
    <span className="inline-flex items-center justify-center gap-2 text-center">{children}</span>
  </button>
);
