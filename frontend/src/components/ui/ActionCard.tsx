import React from 'react';
import { ChevronRight } from 'lucide-react';

interface ActionCardProps {
  icon: React.ReactNode;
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
    className={`flex min-h-[72px] w-full items-center justify-between gap-4 rounded-sm border border-border bg-surface p-5 text-left transition-colors hover:border-soil hover:bg-soil-tint/40 ${className}`}
  >
    <div className="flex items-start gap-4">
      <span className="mt-0.5 text-soil">{icon}</span>
      <div>
        <div className="font-heading text-lg font-semibold text-ink">{title}</div>
        <div className="mt-0.5 text-base text-ink-muted">{description}</div>
      </div>
    </div>
    <ChevronRight className="h-5 w-5 shrink-0 text-soil" />
  </button>
);
