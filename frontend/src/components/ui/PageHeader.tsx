import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, eyebrow, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
    <div className="min-w-0">
      {eyebrow && (
        <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-moss">
          {eyebrow}
        </div>
      )}
      <h1 className="font-heading text-2xl font-bold tracking-tight text-ink sm:text-[28px]">
        {title}
      </h1>
      {subtitle && <p className="mt-1.5 max-w-3xl text-sm text-ink-muted sm:text-[15px]">{subtitle}</p>}
    </div>
    {action && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{action}</div>}
  </div>
);
