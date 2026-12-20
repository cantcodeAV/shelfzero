import React from 'react';

export type CardVariant = 'default' | 'elevated' | 'muted' | 'accent';

export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  variant?: CardVariant;
  padded?: boolean;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'border-border bg-surface shadow-xs',
  elevated: 'border-border bg-elevated shadow-sm',
  muted: 'border-border bg-soil-tint/60',
  accent: 'border-moss/25 bg-moss-tint/60',
};

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  action,
  variant = 'default',
  padded = true,
  className = '',
  children,
  ...rest
}) => (
  <div
    className={`rounded-lg border text-ink ${VARIANT_CLASSES[variant]} ${padded ? 'p-5 sm:p-6' : ''} ${className}`}
    {...rest}
  >
    {(title || subtitle || action) && (
      <div className={`${padded ? 'mb-4' : 'px-5 pt-5 sm:px-6'} flex flex-wrap items-start justify-between gap-3`}>
        <div className="min-w-0">
          {title && <h2 className="text-lg font-bold text-ink">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    )}
    {children}
  </div>
);
