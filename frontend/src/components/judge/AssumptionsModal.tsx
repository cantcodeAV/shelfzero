import React from 'react';
import { BookOpen, AlertCircle, Database, Sliders, X } from 'lucide-react';
import { useShelfZeroState } from '../../hooks';

export const AssumptionsModal: React.FC = () => {
  const { assumptions, assumptionsOpen, setAssumptionsOpen } = useShelfZeroState();
  if (!assumptionsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-md">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5 text-soil" />
            <div>
              <h2 className="font-heading text-xl font-bold text-soil">
                Data Sources, Freshness Guide &amp; Notes
              </h2>
              <p className="text-sm text-ink-muted">
                Verified agricultural data sources and calibration settings
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => setAssumptionsOpen(false)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-soil bg-surface text-soil hover:bg-soil-tint"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto bg-bg p-6 text-base leading-relaxed text-ink">
          {/* Crop Freshness Reference Table */}
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="mb-3 flex items-center gap-2 text-base font-semibold text-soil">
              <Sliders className="h-4 w-4 text-soil" />
              <span>Crop Freshness Reference (ICAR / NHB / USDA)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-ink-muted">
                  <tr>
                    <th className="py-2 pr-3">Crop</th>
                    <th className="py-2 pr-3">Best Temp</th>
                    <th className="py-2 pr-3">Q10</th>
                    <th className="py-2 pr-3">Best Humidity</th>
                    <th className="py-2 pr-3">Base Freshness</th>
                    <th className="py-2">Storage Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-ink">
                  <tr>
                    <td className="py-2 pr-3 font-semibold text-soil">Tomato</td>
                    <td className="py-2 pr-3">12°C</td>
                    <td className="py-2 pr-3">2.4</td>
                    <td className="py-2 pr-3">85–95%</td>
                    <td className="py-2 pr-3">96h (4 days)</td>
                    <td className="py-2">Crush-sensitive, chill damage below 10°C</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-semibold text-soil">Onion</td>
                    <td className="py-2 pr-3">2°C</td>
                    <td className="py-2 pr-3">1.8</td>
                    <td className="py-2 pr-3">65–70%</td>
                    <td className="py-2 pr-3">360h (15 days)</td>
                    <td className="py-2">Strong odor (keep separate), rot above 75% RH</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-semibold text-soil">Potato</td>
                    <td className="py-2 pr-3">7°C</td>
                    <td className="py-2 pr-3">1.9</td>
                    <td className="py-2 pr-3">90–95%</td>
                    <td className="py-2 pr-3">480h (20 days)</td>
                    <td className="py-2">Heavy bottom cargo, keep away from tomato gas</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="mb-2 flex items-center gap-2 text-base font-semibold text-soil">
              <Database className="h-4 w-4 text-soil" />
              <span>Offline-Safe Data Snapshots</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              {(assumptions?.data_sources ?? []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="mb-2 flex items-center gap-2 text-base font-semibold text-soil">
              <Sliders className="h-4 w-4 text-soil" />
              <span>Modeling Assumptions</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              {(assumptions?.assumptions ?? []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-border border-l-4 border-l-ochre bg-ochre-tint p-4">
            <div className="mb-2 flex items-center gap-2 text-base font-semibold text-ochre">
              <AlertCircle className="h-4 w-4 text-ochre" />
              <span>Known Limitations &amp; Production Notes</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              {(assumptions?.limitations ?? []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
