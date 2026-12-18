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
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-moss">
          {eyebrow}
        </div>
      )}
      <h1 className="font-heading text-[26px] font-extrabold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[32px]">
        {title}
      </h1>
      {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-[15px]">{subtitle}</p>}
    </div>
    {action && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">{action}</div>}
  </div>
);
