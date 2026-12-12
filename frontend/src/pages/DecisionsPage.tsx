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

        <div className="overflow-x-auto rounded-sm border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
              <tr>
                <th className="px-3 py-2.5">Buyer / Plant Name</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Capacity</th>
                <th className="px-3 py-2.5">Tomato (₹/q)</th>
                <th className="px-3 py-2.5">Onion (₹/q)</th>
                <th className="px-3 py-2.5">Potato (₹/q)</th>
                <th className="px-3 py-2.5">Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums text-ink">
              {filteredBuyers.map((b) => (
                <tr key={b.buyer_id} className="hover:bg-bg">
                  <td className="px-3 py-3 font-sans font-semibold text-ink">
                    {b.name}
                  </td>
                  <td className="px-3 py-3 font-sans capitalize text-ink-muted">
                    {b.category.replace('_', ' ')}
                  </td>
                  <td className="px-3 py-3 font-medium text-ink">
                    {b.intake_capacity_q}q
                  </td>
                  <td className="px-3 py-3 font-semibold text-moss">
                    {b.offer_inr_per_q.tomato !== undefined ? `₹${b.offer_inr_per_q.tomato}` : '-'}
                  </td>
                  <td className="px-3 py-3 font-semibold text-moss">
                    {b.offer_inr_per_q.onion !== undefined ? `₹${b.offer_inr_per_q.onion}` : '-'}
                  </td>
                  <td className="px-3 py-3 font-semibold text-moss">
                    {b.offer_inr_per_q.potato !== undefined ? `₹${b.offer_inr_per_q.potato}` : '-'}
                  </td>
                  <td className="px-3 py-3">
                    <a
                      href={`tel:${b.contact.replace(/[^+\d]/g, '')}`}
                      className="font-semibold text-soil hover:underline"
                    >
                      {b.contact}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
