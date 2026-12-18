import React from 'react';
import { Icon } from './Icon';

interface ActionCardProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  onClick?: () => void;
  className?: string;
}

export const ActionCard: React.FC<ActionCardProps> = ({
  icon,
  title,
  description,
  onClick,
  className = '',
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex min-h-[72px] w-full items-center justify-between gap-4 rounded-md border border-border bg-surface p-5 text-left transition-colors duration-150 hover:border-border-strong hover:bg-soil-tint ${className}`}
  >
    <div className="flex min-w-0 items-start gap-3">
      {icon && <span className="mt-0.5 shrink-0 text-moss">{icon}</span>}
      <div className="min-w-0">
        <div className="font-heading text-base font-semibold text-ink sm:text-lg">{title}</div>
        <div className="mt-0.5 text-sm text-ink-muted">{description}</div>
      </div>
    </div>
    <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-moss" />
  </button>
);
