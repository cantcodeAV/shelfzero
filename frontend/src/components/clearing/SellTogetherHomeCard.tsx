import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import type { FarmerLanguage } from '../../types/shelfzero';
import { formatInr, tt } from './clearingText';
import { useMyClearingOffers } from './useMyClearingOffers';

/** Farmer Home entry point: a bold offer banner when an offer waits, nothing when there is none (Sell together stays in All services and on the Sell page). */
export const SellTogetherHomeCard: React.FC<{ language: FarmerLanguage }> = ({ language: lang }) => {
  const navigate = useNavigate();
  const { active, pendingForMe, loading } = useMyClearingOffers(true);

  if (loading) return null;

  const lots = active.flatMap((o) => o.my_lots);
  const totalGain = lots.reduce((s, l) => s + Math.max(0, l.gain_inr ?? 0), 0);

  if (lots.length > 0) {
    return (
      <section
        aria-label={tt('offerTitle', lang)}
        className="relative overflow-hidden rounded-lg border border-moss/30 bg-gradient-to-r from-moss-tint via-surface to-surface p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-moss text-on-moss">
              <Icon name="sprout" className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-moss">{tt('navLabel', lang)}</span>
                {pendingForMe > 0 && (
                  <span className="rounded-full bg-brick px-2 py-0.5 text-xs font-bold text-white">{pendingForMe}</span>
                )}
              </div>
              <p className="font-heading text-lg font-bold leading-snug text-ink sm:text-xl">
                {tt('homeTeaser', lang)}{' '}
                <span className="text-moss">{formatInr(totalGain, lang, true)}</span> {tt('homeTeaserMore', lang)}
              </p>
              <p className="text-xs text-ink-muted">{tt('estimateNote', lang)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/together')}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-moss px-5 text-sm font-bold text-on-moss shadow-sm hover:bg-moss-dark"
          >
            {tt('reviewOffer', lang)}
            <Icon name="arrow-right" className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  }

  return null;
};
