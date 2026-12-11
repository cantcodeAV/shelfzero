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
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* HEADER: SAFE RECORD OF YOUR CROP */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <QrCode className="h-6 w-6 text-soil" />
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
                Safe Record of Your Crop
              </h1>
              {chainValid ? (
                <span className="inline-flex items-center gap-1.5 rounded-sm bg-moss-tint px-3 py-1 text-sm font-semibold text-moss">
                  <ShieldCheck className="h-4 w-4" />
                  Verified Safe ({passport?.block_count ?? 0} entries)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-sm bg-brick-tint px-3 py-1 text-sm font-semibold text-brick">
                  <ShieldAlert className="h-4 w-4" />
                  Record changed — mismatch ({auditResult?.compromised_event_id})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-base">
              <label className="flex items-center gap-2 font-medium text-ink">
                <span>Crop batch:</span>
                <select
                  value={activeLotId}
                  onChange={(e) => navigate(`/passport/${e.target.value}`)}
                  className="min-h-[48px] rounded-sm border border-border bg-bg px-3 py-2 tabular-nums text-sm text-ink"
                >
                  {lots.map((l) => (
                    <option key={l.lot_id} value={l.lot_id}>
                      {l.lot_id} — {l.farmer_name} ({l.crop}, {l.quantity_q}q, {l.status})
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => void runCryptographicAudit(false)}
                disabled={auditing || loading}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-sm bg-moss px-4 py-2 text-base font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Verify record</span>
              </button>

              <button
                type="button"
                onClick={() => void runCryptographicAudit(true)}
                disabled={auditing || loading}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-sm border border-soil bg-surface px-4 py-2 text-base font-semibold text-soil hover:bg-soil-tint disabled:opacity-50"
                title="Tests tamper detection on a cloned copy without modifying real data"
              >
                <AlertOctagon className="h-4 w-4 text-brick" />
                <span>Test tamper check</span>
              </button>
            </div>

            {passport && (
              <div className="mt-2 grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-sm border border-border bg-bg p-3.5">
                  <div className="text-sm text-ink-muted">Farmer</div>
                  <div className="mt-0.5 text-base font-bold text-ink">{passport.farmer_name}</div>
                </div>
                <div className="rounded-sm border border-border bg-bg p-3.5">
                  <div className="text-sm text-ink-muted">Crop &amp; Grade</div>
                  <div className="mt-0.5 text-base font-bold capitalize text-ink">
                    {passport.crop} • {passport.quantity_q}q (Grade {passport.grade})
                  </div>
                </div>
                <div className="rounded-sm border border-border bg-bg p-3.5">
                  <div className="text-sm text-ink-muted">Status</div>
                  <div className="mt-0.5 tabular-nums text-base font-bold text-moss">
                    {passport.status} ({passport.risk_status})
                  </div>
                </div>
                <div className="rounded-sm border border-border bg-bg p-3.5">
                  <div className="text-sm text-ink-muted">Freshness Left</div>
                  <div className="mt-0.5 tabular-nums text-base font-bold text-ink">
                    {lot ? `${lot.rsl_hours.toFixed(1)}h (${lot.temp_c}°C)` : 'Verified'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Scannable QR Code Card */}
          {passport && (
            <div className="flex flex-col items-center rounded-sm border border-border bg-surface p-4 text-ink">
              <QRCodeSVG
                value={`${window.location.origin}/passport/${passport.lot_id}`}
                size={136}
                level="M"
              />
              <span className="mt-2 tabular-nums text-sm font-bold text-soil">
                {passport.lot_id}
              </span>
              <span className="tabular-nums text-sm text-ink-muted" title={passport.qr_payload}>
                {passport.latest_hash.slice(0, 18)}...
              </span>
            </div>
          )}
        </div>
      </section>

      {/* BODY: CHRONOLOGICAL RECORD TIMELINE + HANDOVER */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <section className="rounded-sm border border-border bg-surface p-4 sm:p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-soil" />
              <h2 className="font-heading text-lg font-semibold text-soil">
                Verified Crop History Timeline
              </h2>
            </div>
            {auditResult?.simulated_tamper && (
              <span className="rounded-sm bg-brick-tint px-2.5 py-1 text-sm font-semibold text-brick">
                Tamper test active
              </span>
            )}
          </div>

          <div className="relative space-y-4 pl-5 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-0.5 before:bg-border">
            {(passport?.blocks ?? []).map((blk, idx) => {
              const blockAudit = auditResult?.block_audits.find((a) => a.event_id === blk.event_id);
              const isCompromised = blockAudit ? !blockAudit.valid : false;
              const isRescue = blk.stage.startsWith('RESCUE_');
              const isCrisis = blk.stage === 'CRISIS_DETECTED';

              return (
                <div
                  key={blk.event_id}
                  className={`relative rounded-sm border p-4 ${
                    isCompromised
                      ? 'border-border border-l-4 border-l-brick bg-brick-tint'
                      : isRescue
                      ? 'border-moss/30 bg-moss-tint'
                      : isCrisis
                      ? 'border-border border-l-4 border-l-ochre bg-ochre-tint'
                      : 'border-border bg-bg'
                  }`}
                >
                  <span
                    className={`absolute -left-[25px] top-5 h-3.5 w-3.5 rounded-full border-2 border-surface ${
                      isCompromised
                        ? 'bg-brick'
                        : isRescue
                        ? 'bg-moss'
                        : isCrisis
                        ? 'bg-ochre'
                        : 'bg-soil'
                    }`}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-sm border border-border bg-surface px-2.5 py-0.5 tabular-nums text-sm font-semibold text-soil">
                        #{idx} • {blk.event_id}
                      </span>
                      <span
                        className={`rounded-sm px-2.5 py-0.5 tabular-nums text-sm font-semibold ${
                          isRescue
                            ? 'bg-moss text-surface'
                            : isCrisis
                            ? 'bg-brick text-surface'
                            : 'border border-border bg-surface text-ink'
                        }`}
                      >
                        {blk.stage}
                      </span>
                    </div>
                    <span className="tabular-nums text-sm text-ink-muted">{blk.ts}</span>
                  </div>

                  <p className="mt-2 text-base text-ink">{blk.details}</p>

                  <div className="mt-3 space-y-1 rounded-sm border border-border bg-surface p-3 tabular-nums text-sm">
                    <div className="flex items-center gap-1.5 truncate text-ink-muted">
                      <Hash className="h-4 w-4 shrink-0 text-soil" />
                      <span>prev:</span>
                      <span className="truncate text-ink">{blk.prev_hash}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate text-moss">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>seal:</span>
                      <span className="truncate font-semibold">{blk.payload_hash}</span>
                    </div>
                    {isCompromised && blockAudit && (
                      <div className="mt-1.5 rounded-sm bg-brick-tint p-2 text-brick">
                        Mismatch detected: expected {blockAudit.expected_payload_hash.slice(0, 16)}... ≠ stored{' '}
                        {blockAudit.actual_payload_hash.slice(0, 16)}...
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Handover & Settlement Summary */}
        <section className="space-y-4 xl:col-span-4">
          <div className="rounded-sm border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-lg font-semibold text-soil">
              <Truck className="h-5 w-5 text-soil" />
              <span>Transport &amp; Handover</span>
            </div>

            {assignedTruck ? (
              <div className="mt-3 space-y-2 rounded-sm border border-border bg-bg p-4 text-base">
                <div className="flex items-center justify-between">
                  <span className="tabular-nums font-bold text-ink">{assignedTruck.truck_id}</span>
                  {assignedTruck.rerouted && (
                    <span className="rounded-sm bg-moss px-2.5 py-0.5 text-sm font-semibold text-surface">
                      Rerouted
                    </span>
                  )}
                </div>
                <div className="text-sm text-ink-muted">
                  Driver: <strong className="text-ink">{assignedTruck.driver_name}</strong>
                  <br />
                  Vehicle: {assignedTruck.vehicle_type}
                  <br />
                  Destination: <strong className="text-moss">{assignedTruck.destination_id}</strong>
                  <br />
                  Travel time: <strong className="tabular-nums text-ink">{assignedTruck.eta_hours}h</strong>
                  <br />
                  Conditions:{' '}
                  <strong className="tabular-nums text-ink">
                    {assignedTruck.temp_c}°C / {assignedTruck.rh_pct}% RH
                  </strong>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-sm border border-border bg-bg p-4 text-base text-ink-muted">
                Currently at{' '}
                <strong className="tabular-nums text-moss">{lot?.location.node_id}</strong> ({lot?.storage_tier})
                waiting for dispatch to <strong className="text-ink">{lot?.destination_id}</strong>.
              </div>
            )}

            {lot && (
              <div className="mt-4 rounded-sm border border-moss/30 bg-moss-tint p-4 text-base">
                <div className="text-sm font-semibold text-moss">
                  Earnings Summary
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span className="text-ink-muted">Usual selling:</span>
                  <span className="tabular-nums text-ink">
                    ₹{lot.baseline_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-sm">
                  <span className="text-ink">With ShelfZero:</span>
                  <span className="tabular-nums font-bold text-ink">
                    ₹{lot.shelfzero_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="mt-2.5 flex justify-between border-t border-moss/25 pt-2 font-bold text-moss">
                  <span>Extra earned:</span>
                  <span className="tabular-nums">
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
