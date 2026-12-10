import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
    <div>
      <h1 className="font-heading text-2xl font-bold tracking-tight text-soil sm:text-[28px]">{title}</h1>
      {subtitle && <p className="mt-1 text-base text-ink-muted">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);
