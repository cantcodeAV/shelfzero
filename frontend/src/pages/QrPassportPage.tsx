import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Icon } from '../components/ui/Icon';
import { usePassport, useShelfZeroState } from '../hooks';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { FARMER_T } from '../utils/farmerTranslations';
import { shelfZeroApi } from '../services/api';
import {
  friendlyCrop,
  friendlyDateTime,
  friendlyMessage,
  friendlyPlace,
  friendlyStage,
} from '../utils/friendlyNames';
import type { LotJourneyResponse, PassportAuditResponse } from '../types/shelfzero';

export const QrPassportPage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, trucks, role } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const t = FARMER_T[language];

  const activeLotId = routeLotId ?? lots[0]?.lot_id ?? '';
  const { passport, loading, error, refetch } = usePassport(activeLotId || null);
  const [journey, setJourney] = useState<LotJourneyResponse | null>(null);
  const [auditResult, setAuditResult] = useState<PassportAuditResponse | null>(null);
  const [auditing, setAuditing] = useState<boolean>(false);

  const lot = lots.find((l) => l.lot_id === activeLotId);
  const assignedTruck = trucks.find((t) => t.lot_ids.includes(activeLotId));

  // Clear dry-run audit only when switching lots (never on 2s WebSocket ticks)
  useEffect(() => {
    setAuditResult(null);
  }, [activeLotId]);

  // Refetch passport & live 10-stage journey when lot state mutates
  useEffect(() => {
    void refetch();
    if (activeLotId) {
      shelfZeroApi
        .getLotJourney(activeLotId)
        .then(setJourney)
        .catch(() => setJourney(null));
    }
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

  if (!activeLotId || (role === 'farmer' && !loading && !passport && error)) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <section className="rounded-sm border border-border bg-surface p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-moss-tint text-moss">
            <Icon name="shield" className="h-6 w-6" />
          </div>
          <h1 className="mt-3 font-heading text-xl font-semibold text-soil">
            {t.noPassportTitle}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            {error ? error : t.noPassportSub}
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
          >
            <Icon name="sprout" className="h-4 w-4" />
            <span>{t.goLogHarvestBtn}</span>
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* 10-STAGE CROP JOURNEY & SETTLEMENT STATUS */}
      {journey && (
        <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="font-heading text-lg font-semibold text-soil">
                My Crop Journey (Farm to Payment)
              </h2>
              <p className="text-sm text-ink-muted">
                Live progress updated automatically as Aggregator, Storage, Transport, and Operator actions happen.
              </p>
            </div>
            {journey.plan && (
              <span className="rounded-full bg-moss-tint px-3 py-1 text-xs font-semibold text-moss">
                Plan: {journey.plan.label} (Est. ₹{journey.plan.expected_net_inr.toLocaleString('en-IN')})
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {journey.stages.map((st, idx) => (
              <div
                key={st.key}
                className={`rounded-sm border p-3 text-sm ${st.done
                    ? 'border-moss bg-moss-tint text-ink'
                    : 'border-border bg-bg text-ink-muted'
                  }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Step {idx + 1}</span>
                  <span>{st.done ? 'Done' : st.optional ? 'Optional' : 'Pending'}</span>
                </div>
                <div className="mt-1 font-semibold">{st.label}</div>
              </div>
            ))}
          </div>

          {journey.settlements.length > 0 && (
            <div className="mt-4 rounded-sm border border-border bg-bg p-3.5 text-sm">
              <div className="font-semibold text-soil">Payment &amp; Deductions</div>
              {journey.settlements.map((s) => (
                <div key={s.settlement_id} className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {s.buyer_name} · Gross ₹{s.gross_amount_inr.toLocaleString('en-IN')} · Net Due ₹
                    {s.net_distributable_inr.toLocaleString('en-IN')}
                  </span>
                  <span className="rounded-full bg-moss-tint px-2.5 py-0.5 text-xs font-semibold text-moss">
                    Paid ₹{s.paid_amount_inr.toLocaleString('en-IN')} ({s.status})
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* HEADER: SAFE RECORD OF YOUR CROP */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
                Safe Record of Your Crop
              </h1>
              {chainValid ? (
                <span className="inline-flex items-center rounded-full border border-moss bg-moss-tint px-3.5 py-1 text-sm font-semibold text-moss">
                  Verified Safe ({passport?.block_count ?? 0} entries)
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-brick bg-brick-tint px-3.5 py-1 text-sm font-semibold text-brick">
                  Record changed: mismatch ({auditResult?.compromised_event_id})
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
                      {l.farmer_name} ({friendlyCrop(l.crop)}, {l.quantity_q}q)
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => void runCryptographicAudit(false)}
                disabled={auditing || loading}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-moss px-5 py-2 text-base font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
              >
                <Icon name="refresh" className="h-4 w-4" />
                <span>Verify record</span>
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
              <span className="mt-2 text-sm font-bold text-soil">
                {passport.farmer_name}
              </span>
              <span className="text-sm capitalize text-ink-muted">
                {passport.crop} · {passport.quantity_q}q
              </span>
            </div>
          )}
        </div>
      </section>

      {/* BODY: CHRONOLOGICAL RECORD TIMELINE + HANDOVER */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <section className="rounded-sm border border-border bg-surface p-4 sm:p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-lg font-semibold text-soil">
              Verified Crop History Timeline
            </h2>
            {auditResult?.simulated_tamper && (
              <span className="rounded-sm border border-brick bg-brick-tint px-2.5 py-1 text-sm font-semibold text-brick">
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
                  className={`relative rounded-sm border p-4 ${isCompromised
                    ? 'border-brick bg-brick-tint'
                    : isRescue
                      ? 'border-moss bg-moss-tint'
                      : isCrisis
                        ? 'border-ochre bg-ochre-tint'
                        : 'border-border bg-bg'
                    }`}
                >
                  <span
                    className={`absolute -left-[25px] top-5 h-3.5 w-3.5 rounded-sm border-2 border-surface ${isCompromised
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
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 tabular-nums text-sm font-semibold text-soil">
                        Step {idx + 1}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${isRescue
                          ? 'bg-moss text-surface'
                          : isCrisis
                            ? 'bg-brick text-surface'
                            : 'border border-border bg-surface text-ink'
                          }`}
                      >
                        {friendlyStage(blk.stage)}
                      </span>
                    </div>
                    <span className="tabular-nums text-sm text-ink-muted">
                      {friendlyDateTime(blk.ts)}
                    </span>
                  </div>

                  <p className="mt-2 text-base text-ink">{friendlyMessage(blk.details)}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Handover & Settlement Summary */}
        <section className="flex flex-col xl:col-span-4">
          <div className="flex flex-1 flex-col justify-between rounded-sm border border-border bg-surface p-5">
            <div>
              <div className="font-heading text-lg font-semibold text-soil">
                Transport &amp; Handover
              </div>

              {assignedTruck ? (
                <div className="mt-3 space-y-2 rounded-sm border border-border bg-bg p-4 text-base">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink">{friendlyPlace(assignedTruck.truck_id)}</span>
                    {assignedTruck.rerouted && (
                      <span className="rounded-full bg-moss px-2.5 py-0.5 text-sm font-semibold text-surface">
                        Rerouted
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-ink-muted">
                    Driver: <strong className="text-ink">{assignedTruck.driver_name}</strong>
                    <br />
                    Vehicle: {assignedTruck.vehicle_type}
                    <br />
                    Destination: <strong className="text-moss">{friendlyPlace(assignedTruck.destination_id)}</strong>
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
                  <strong className="text-moss">{friendlyPlace(lot?.location.node_id)}</strong> ({lot?.storage_tier})
                  waiting for dispatch to <strong className="text-ink">{friendlyPlace(lot?.destination_id)}</strong>.
                </div>
              )}
            </div>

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
