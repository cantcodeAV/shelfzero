import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_NAV, SERVICES_ITEM, toolsByGroup, type NavItem } from '../components/layout/nav';
import { Icon, PageHeader } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { l3, useWords } from '../lib/words';
import { shelfZeroApi } from '../services/api';

interface Status {
  text: string;
  urgent: boolean;
}

/** Says on the tool itself when something inside is waiting. */
function useToolStatus(): Record<string, Status | undefined> {
  const { productRole, lots, authSession } = useShelfZeroState();
  const { w, num } = useWords();
  const [unread, setUnread] = useState(0);
  const [warnings, setWarnings] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    shelfZeroApi
      .getNotifications({ unread_only: true })
      .then((r) => live && setUnread(r.unread_count ?? 0))
      .catch(() => undefined);
    shelfZeroApi
      .getWeatherWarnings()
      .then((r) => live && setWarnings(Array.isArray(r.warnings) ? r.warnings.length : null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [productRole]);

  const mine = productRole === 'farmer' ? lots.filter((l) => l.farmer_id === authSession?.farmer_id) : lots;
  const red = mine.filter((l) => l.risk_status === 'RED').length;

  return {
    '/rescue':
      red > 0
        ? {
            text:
              red === 1
                ? w(l3('1 crop needs a quick sale', '१ पीक लवकर विकायला हवे', '1 फसल जल्दी बेचनी है'))
                : w(l3('{n} crops need a quick sale', '{n} पिके लवकर विकायला हवीत', '{n} फसलें जल्दी बेचनी हैं'), { n: num(red) }),
            urgent: true,
          }
        : undefined,
    '/weather':
      warnings === null
        ? undefined
        : warnings > 0
          ? { text: w(l3('{n} warnings now', 'आत्ता {n} इशारे', 'अभी {n} चेतावनी'), { n: num(warnings) }), urgent: true }
          : { text: w(l3('No danger now', 'आत्ता धोका नाही', 'अभी कोई ख़तरा नहीं')), urgent: false },
    '/notifications': unread > 0 ? { text: w(l3('{n} new', '{n} नवीन', '{n} नए'), { n: num(unread) }), urgent: true } : undefined,
  };
}

const ToolRow: React.FC<{ item: NavItem; status?: Status }> = ({ item, status }) => {
  const { w } = useWords();
  return (
    <Link
      to={item.to}
      className="group flex min-h-[84px] items-center gap-4 px-4 py-3.5 transition-colors hover:bg-soil-tint/60 sm:px-5"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-moss-tint text-moss transition-colors group-hover:bg-moss group-hover:text-marigold">
        <Icon name={item.icon} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-snug">{w(item.label)}</span>
        <span className="block text-sm leading-snug text-ink-muted">{w(item.about)}</span>
        {status && (
          <span
            className={`mt-1.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
              status.urgent ? 'bg-marigold text-on-marigold' : 'bg-moss-tint text-moss-dark'
            }`}
          >
            {status.text}
          </span>
        )}
      </span>
      <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-muted" />
    </Link>
  );
};

/** Every other tool, on shelves named after what the person wants. */
export const ServicesPage: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];
  const status = useToolStatus();

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        title={w(SERVICES_ITEM.label)}
        subtitle={w(l3('What do you need help with?', 'तुम्हाला कशात मदत हवी आहे?', 'आपको किस काम में मदद चाहिए?'))}
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {toolsByGroup(nav.more).map((g) => (
          <section key={g.id} className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
            <div className="flex items-center gap-3 bg-soil-tint px-4 py-3 sm:px-5">
              <Icon name={g.icon} className="h-6 w-6 shrink-0 text-moss" />
              <div>
                <h2 className="text-lg font-extrabold leading-tight">{w(g.label)}</h2>
                <p className="text-sm leading-snug text-ink-muted">{w(g.hint)}</p>
              </div>
            </div>
            <div className="divide-y divide-border">
              {g.items.map((i) => (
                <ToolRow key={i.to} item={i} status={status[i.to]} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <section>
        <h2 className="mb-3 text-lg font-bold">{w(l3('Your daily work', 'तुमचे रोजचे काम', 'आपका रोज़ का काम'))}</h2>
        <div className="flex flex-wrap gap-2.5">
          {nav.main.map((i) => (
            <Link
              key={i.to}
              to={i.to}
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold hover:bg-soil-tint"
            >
              <Icon name={i.icon} className="h-5 w-5 text-moss" />
              {w(i.label)}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};
