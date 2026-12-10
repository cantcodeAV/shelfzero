import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertOctagon,
  CheckCircle2,
  Hash,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { usePassport, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { PassportAuditResponse } from '../types/shelfzero';

export const QrPassportPage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, trucks } = useShelfZeroState();

  const activeLotId = routeLotId ?? 'LOT-NSK-104';
  const { passport, loading, refetch } = usePassport(activeLotId);
  const [auditResult, setAuditResult] = useState<PassportAuditResponse | null>(null);
  const [auditing, setAuditing] = useState<boolean>(false);

  const lot = lots.find((l) => l.lot_id === activeLotId);
  const assignedTruck = trucks.find((t) => t.lot_ids.includes(activeLotId));

  // Clear dry-run audit only when switching lots (never on 2s WebSocket ticks)
  useEffect(() => {
    setAuditResult(null);
  }, [activeLotId]);

  // Refetch passport only when the lot's lifecycle/risk/rescue state actually mutates
  useEffect(() => {
    void refetch();
  }, [activeLotId, lot?.status, lot?.risk_status, lot?.rescue_tier_applied, lot?.pooled, refetch]);

  const runCryptographicAudit = async (simulateTamper: boolean) => {
    setAuditing(true);
    try {
      const res = await shelfZeroApi.auditPassport(activeLotId, simulateTamper);
      setAuditResult(res);
    } finally {
      setAuditing(false);
    }
  };

  const chainValid = auditResult ? auditResult.chain_valid : (passport?.chain_valid ?? true);

  return (
    <div className="space-y-5 p-4">
      {/* HEADER: QR PASSPORT IDENTITY & SHA-256 VERIFICATION STATUS */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <QrCode className="h-6 w-6 text-emerald-400" />
              <h1 className="text-xl font-extrabold text-white">
                Tamper-Evident SHA-256 Lot Passport
              </h1>
              {chainValid ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  VERIFIED IMMUTABLE ({passport?.block_count ?? 0} BLOCKS)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-500/20 px-3 py-1 text-xs font-extrabold text-rose-200 sz-pulse-red">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  TAMPER DETECTED — HASH MISMATCH ({auditResult?.compromised_event_id})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <label className="flex items-center gap-1.5 font-bold">
                <span>Inspect Lot:</span>
                <select
                  value={activeLotId}
                  onChange={(e) => navigate(`/passport/${e.target.value}`)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white"
                >
                  {lots.map((l) => (
                    <option key={l.lot_id} value={l.lot_id}>
                      {l.lot_id} — {l.farmer_name} ({l.crop}, {l.quantity_q}q, {l.status})
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={() => void runCryptographicAudit(false)}
                disabled={auditing || loading}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-Verify SHA-256 Chain</span>
              </button>

              <button
                onClick={() => void runCryptographicAudit(true)}
                disabled={auditing || loading}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                title="Non-destructively mutates a cloned block in memory to demonstrate cryptographic tamper detection"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
                <span>Simulate 1-Byte Tamper Attack (Audit Test)</span>
              </button>
            </div>

            {passport && (
              <div className="mt-2 grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Farmer / FPO</div>
                  <div className="mt-0.5 text-xs font-bold text-white">{passport.farmer_name}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Commodity &amp; Grade</div>
                  <div className="mt-0.5 text-xs font-bold capitalize text-white">
                    {passport.crop} • {passport.quantity_q}q (Grade {passport.grade})
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Lifecycle Status</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-emerald-300">
                    {passport.status} ({passport.risk_status})
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Freshness Remaining</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-sky-300">
                    {lot ? `${lot.rsl_hours.toFixed(1)}h RSL (${lot.temp_c}°C)` : 'Verified'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Scannable High-Contrast QR Code Card */}
          {passport && (
            <div className="flex flex-col items-center rounded-2xl border border-slate-700 bg-white p-4 text-slate-900 shadow-xl">
              <QRCodeSVG
                value={`${window.location.origin}/passport/${passport.lot_id}`}
                size={132}
                level="M"
              />
              <span className="mt-2 font-mono text-[11px] font-extrabold text-slate-900">
                {passport.lot_id}
              </span>
              <span className="font-mono text-[9px] text-slate-500" title={passport.qr_payload}>
                {passport.latest_hash.slice(0, 22)}...
              </span>
            </div>
          )}
        </div>
      </section>

      {/* BODY: CHRONOLOGICAL SHA-256 BLOCKCHAIN TIMELINE + DRIVER HANDOVER */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left 8 cols: Hash-Chained Provenance Blocks */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 xl:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-extrabold text-white">
                Cryptographic Provenance Chain (sha256(prev_hash + lot_id + stage + ts + details))
              </h2>
            </div>
            {auditResult?.simulated_tamper && (
              <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                DRY-RUN TAMPER AUDIT ACTIVE
              </span>
            )}
          </div>

          <div className="relative space-y-4 pl-4 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-0.5 before:bg-slate-800">
            {(passport?.blocks ?? []).map((blk, idx) => {
              const blockAudit = auditResult?.block_audits.find((a) => a.event_id === blk.event_id);
              const isCompromised = blockAudit ? !blockAudit.valid : false;
              const isRescue = blk.stage.startsWith('RESCUE_');
              const isCrisis = blk.stage === 'CRISIS_DETECTED';

              return (
                <div
                  key={blk.event_id}
                  className={`relative rounded-xl border p-4 transition ${
                    isCompromised
                      ? 'border-rose-500 bg-rose-950/35'
                      : isRescue
                      ? 'border-emerald-500/50 bg-emerald-950/20'
                      : isCrisis
                      ? 'border-amber-500/50 bg-amber-950/20'
                      : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <span
                    className={`absolute -left-[22px] top-5 h-3 w-3 rounded-full border-2 border-slate-950 ${
                      isCompromised
                        ? 'bg-rose-500'
                        : isRescue
                        ? 'bg-emerald-400'
                        : isCrisis
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                    }`}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                        BLOCK #{idx} • {blk.event_id}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                          isRescue
                            ? 'bg-emerald-500 text-slate-950'
                            : isCrisis
                            ? 'bg-rose-500 text-white'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {blk.stage}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">{blk.ts}</span>
                  </div>

                  <p className="mt-2 text-xs font-medium text-slate-200">{blk.details}</p>

                  <div className="mt-3 space-y-1 rounded-lg border border-slate-800/90 bg-slate-900/90 p-2.5 font-mono text-[10px]">
                    <div className="flex items-center gap-1.5 truncate text-slate-400">
                      <Hash className="h-3 w-3 shrink-0 text-slate-500" />
                      <span>prev_hash:</span>
                      <span className="truncate text-slate-300">{blk.prev_hash}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate text-emerald-400">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>payload_hash:</span>
                      <span className="truncate font-semibold">{blk.payload_hash}</span>
                    </div>
                    {isCompromised && blockAudit && (
                      <div className="mt-1 rounded bg-rose-950/80 p-1.5 text-rose-200">
                        ⚠️ Expected digest from mutated payload: {blockAudit.expected_payload_hash} ≠ stored{' '}
                        {blockAudit.actual_payload_hash}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right 4 cols: Transporter & Buyer Handover Summary */}
        <section className="space-y-4 xl:col-span-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
              <Truck className="h-4 w-4 text-sky-400" />
              <span>FEFO Driver &amp; Cold-Chain Handover</span>
            </div>

            {assignedTruck ? (
              <div className="mt-3 space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-extrabold text-white">{assignedTruck.truck_id}</span>
                  {assignedTruck.rerouted && (
                    <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                      AUTONOMOUS REROUTE
                    </span>
                  )}
                </div>
                <div className="text-slate-300">
                  Driver: <strong className="text-white">{assignedTruck.driver_name}</strong>
                  <br />
                  Vehicle: {assignedTruck.vehicle_type}
                  <br />
                  Active Destination: <strong className="text-emerald-300">{assignedTruck.destination_id}</strong>
                  <br />
                  ETA: <strong className="font-mono text-white">{assignedTruck.eta_hours}h</strong>
                  <br />
                  Live Crate Telemetry:{' '}
                  <strong className="font-mono text-sky-300">
                    {assignedTruck.temp_c}°C / {assignedTruck.rh_pct}% RH
                  </strong>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300">
                Currently stationed at node{' '}
                <strong className="font-mono text-emerald-300">{lot?.location.node_id}</strong> ({lot?.storage_tier} tier)
                awaiting FEFO dispatch to <strong className="text-white">{lot?.destination_id}</strong>.
              </div>
            )}

            {lot && (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4 text-xs">
                <div className="text-[10px] font-bold uppercase text-emerald-300">
                  Counterfactual Value Settlement
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span className="text-slate-400">Shadow Naive Baseline:</span>
                  <span className="font-mono text-slate-300">
                    ₹{lot.baseline_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-slate-300">ShelfZero Realized / Projected:</span>
                  <span className="font-mono font-bold text-white">
                    ₹{lot.shelfzero_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="mt-2 border-t border-emerald-500/20 pt-2 flex justify-between font-bold text-emerald-400">
                  <span>Value Preserved:</span>
                  <span className="font-mono">
                    +₹{Math.max(0, lot.shelfzero_net_inr - lot.baseline_net_inr).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
