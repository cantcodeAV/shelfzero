import React from 'react';
import { Link } from 'react-router-dom';
import { ROLE_NAV, SERVICES_ITEM, type NavItem } from '../components/layout/nav';
import { Icon, PageHeader } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { l3, useWords } from '../lib/words';

const Tile: React.FC<{ item: NavItem }> = ({ item }) => {
  const { w } = useWords();
  return (
    <Link
      to={item.to}
      className="flex items-center gap-4 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-soil-tint/50 sm:p-5"
    >
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-moss-tint text-moss">
        <Icon name={item.icon} className="h-7 w-7" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-snug">{w(item.label)}</span>
        <span className="block text-sm text-ink-muted">{w(item.about)}</span>
      </span>
      <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-muted" />
    </Link>
  );
};

/** Every feature with a plain name and one line about what it does. */
export const ServicesPage: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader title={w(SERVICES_ITEM.label)} subtitle={w(SERVICES_ITEM.about)} />
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{w(l3('Used most', 'जास्त वापरले जाणारे', 'सबसे ज़्यादा इस्तेमाल'))}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {nav.main.map((i) => (
            <Tile key={i.to} item={i} />
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{w(l3('Also here for you', 'तुमच्यासाठी आणखी', 'आपके लिए और भी'))}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {nav.more.map((i) => (
            <Tile key={i.to} item={i} />
          ))}
        </div>
      </section>
    </div>
  );
};
