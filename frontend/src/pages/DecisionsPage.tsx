import React, { useState } from 'react';
import { FarmerSellBuyView } from '../components/farmer/FarmerSellBuyView';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { useShelfZeroState } from '../hooks';
import { DispatchPage } from './DispatchPage';

export const DecisionsPage: React.FC = () => {
  const { secondaryBuyers, role } = useShelfZeroState();
  const [buyerTierFilter, setBuyerTierFilter] = useState<number | 'all'>('all');

  if (role === 'farmer') {
    return <FarmerSellBuyView />;
  }

  const filteredBuyers =
    buyerTierFilter === 'all'
      ? secondaryBuyers
      : secondaryBuyers.filter((b) => b.tier === buyerTierFilter);

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      <div className="border-b border-border pb-2.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
          Market Prices &amp; Shared Transport
        </h1>
      </div>

      <RealDataIntelligencePanel mode="market" />

      <div className="-mx-4 sm:-mx-5">
        <DispatchPage />
      </div>

      {/* Backup Buyers & Processing Plants (sorted into Prices & Sharing) */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Backup Buyers &amp; Processing Plants ({filteredBuyers.length})
          </h2>

          <div className="flex flex-wrap rounded-full border border-border bg-bg p-1 text-sm font-semibold">
            {(
              [
                ['all', 'All'],
                [2, 'Nearby (<30km)'],
                [3, 'Processing'],
                [4, 'Food Bank'],
              ] as const
            ).map(([t, lbl]) => (
              <button
                key={String(t)}
                type="button"
                onClick={() => setBuyerTierFilter(t)}
                className={`min-h-[38px] rounded-full px-3.5 py-1 ${buyerTierFilter === t
                  ? 'bg-moss text-surface'
                  : 'bg-surface text-soil hover:bg-soil-tint'
                  }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredBuyers.map((b, idx) => (
            <div
              key={b.buyer_id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-bg p-4 text-sm ${filteredBuyers.length % 2 === 1 && idx === filteredBuyers.length - 1
                ? 'md:col-span-2'
                : ''
                }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-soil-tint px-2.5 py-0.5 tabular-nums text-sm font-semibold text-soil">
                    Option {b.tier}
                  </span>
                  <span className="text-base font-bold text-ink">{b.name}</span>
                </div>
                <div className="mt-1 text-sm text-ink-muted">
                  <span className="capitalize text-ink">{b.category.replace('_', ' ')}</span> • Capacity:{' '}
                  <strong className="text-ink">{b.intake_capacity_q}q</strong> • Contact:{' '}
                  <span className="tabular-nums">{b.contact}</span>
                </div>
              </div>

              <div className="text-right tabular-nums text-sm">
                {Object.entries(b.offer_inr_per_q).map(([crop, price]) => (
                  <div key={crop} className="font-semibold text-moss">
                    <span className="capitalize font-normal text-ink-muted">{crop}:</span> ₹{price}/q
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
