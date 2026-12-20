import React from 'react';

/**
 * next: the one thing to do now on this screen (yellow, like the landing page). Use it once per screen.
 * primary: a good or safe action in a list or a form.
 */
export type ButtonVariant = 'next' | 'primary' | 'secondary' | 'ghost' | 'warn' | 'danger' | 'info';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  next: 'sz-next font-bold',
  primary:
    'bg-moss text-on-moss font-bold hover:bg-moss-dark disabled:bg-disabled disabled:text-disabled-ink',
  secondary:
    'bg-surface text-ink font-semibold border border-border-strong hover:bg-soil-tint disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  ghost: 'bg-transparent text-moss font-semibold hover:bg-moss-tint disabled:text-disabled-ink disabled:hover:bg-transparent',
  warn: 'bg-ochre-tint text-ochre font-semibold border border-ochre/30 hover:border-ochre/60 disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  danger:
    'bg-surface text-brick font-semibold border border-brick/40 hover:bg-brick-tint disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
  info: 'bg-info-tint text-info font-semibold border border-info/30 hover:border-info/60 disabled:bg-disabled disabled:text-disabled-ink disabled:border-border',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[42px] rounded-sm px-4 py-1.5 text-sm',
  md: 'min-h-[48px] rounded-md px-5 py-2 text-sm',
  lg: 'min-h-[56px] rounded-md px-6 py-2.5 text-lg',
};

/** Same look for links that act as buttons. */
export function buttonClass({ variant = 'secondary', size = 'md', fullWidth = false }: ButtonStyleOptions = {}): string {
  return `inline-flex items-center justify-center gap-2 text-center leading-snug transition-colors disabled:cursor-not-allowed ${
    SIZE_CLASSES[size]
  } ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''}`;
}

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
    className={`${buttonClass({ variant, size, fullWidth })} ${className}`}
    {...rest}
  >
    {loading && (
      <span
        aria-hidden="true"
        className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    )}
    <span className="inline-flex items-center justify-center gap-2">{children}</span>
  </button>
);
