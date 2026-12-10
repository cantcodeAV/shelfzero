import React from 'react';
import { BookOpen, AlertCircle, Database, Sliders, X } from 'lucide-react';
import { useShelfZeroState } from '../../hooks';

export const AssumptionsModal: React.FC = () => {
  const { assumptions, assumptionsOpen, setAssumptionsOpen } = useShelfZeroState();
  if (!assumptionsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Engineering Assumptions, Data Sources & Limitations
              </h2>
              <p className="text-xs text-slate-400">
                Transparent calibration disclosure for Problem Statement AG-06
              </p>
            </div>
          </div>
          <button
            onClick={() => setAssumptionsOpen(false)}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-6 text-xs leading-relaxed text-slate-300">
          {/* Q10 Biological Calibration Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
            <div className="mb-2.5 flex items-center gap-2 font-bold text-emerald-300">
              <Sliders className="h-4 w-4" />
              <span>ICAR / NHB / FAO Q10 Biological Decay Reference Parameters</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-1.5">Crop</th>
                    <th className="py-1.5">T_ref</th>
                    <th className="py-1.5">Q10</th>
                    <th className="py-1.5">Optimal RH</th>
                    <th className="py-1.5">Base RSL</th>
                    <th className="py-1.5">Compatibility Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-slate-200">
                  <tr>
                    <td className="py-1.5 font-bold text-rose-300">Tomato</td>
                    <td>12°C</td>
                    <td>2.4</td>
                    <td>85–95%</td>
                    <td>96h</td>
                    <td>Crush-sensitive, Ethylene producer, Chill &lt;10°C</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-bold text-purple-300">Onion</td>
                    <td>2°C</td>
                    <td>1.8</td>
                    <td>65–70%</td>
                    <td>360h</td>
                    <td>Strong odor (isolate), High-RH rot &gt;75%</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-bold text-amber-300">Potato</td>
                    <td>7°C</td>
                    <td>1.9</td>
                    <td>90–95%</td>
                    <td>480h</td>
                    <td>Heavy bottom-deck cargo, Ethylene sensitive</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
            <div className="mb-2 flex items-center gap-2 font-bold text-sky-300">
              <Database className="h-4 w-4" />
              <span>Dated Offline-Safe Data Snapshots</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5">
              {(assumptions?.data_sources ?? []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
            <div className="mb-2 flex items-center gap-2 font-bold text-emerald-300">
              <Sliders className="h-4 w-4" />
              <span>Modeling Assumptions</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5">
              {(assumptions?.assumptions ?? []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-4">
            <div className="mb-2 flex items-center gap-2 font-bold text-amber-300">
              <AlertCircle className="h-4 w-4" />
              <span>Known Prototype Limitations & Production Requirements</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-amber-100/90">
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
