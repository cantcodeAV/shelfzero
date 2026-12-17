import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { CropVisual, PageHeader } from '../components/ui';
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
import type { EnrichedPassportView, LotJourneyResponse, PassportAuditResponse } from '../types/shelfzero';

export const QrPassportPage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, trucks, role, productRole } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const t = FARMER_T[language];
  const isFarmerView = productRole === 'farmer';

  const activeLotId = routeLotId ?? lots[0]?.lot_id ?? '';
  const { passport, loading, error, refetch } = usePassport(activeLotId || null);
  const [journey, setJourney] = useState<LotJourneyResponse | null>(null);
  const [enriched, setEnriched] = useState<EnrichedPassportView | null>(null);
  const [auditResult, setAuditResult] = useState<PassportAuditResponse | null>(null);
  const [auditing, setAuditing] = useState<boolean>(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const lot = lots.find((l) => l.lot_id === activeLotId);
  const assignedTruck = trucks.find((t) => t.lot_ids.includes(activeLotId));

  // Clear dry-run audit only when switching lots (never on 2s WebSocket ticks)
  useEffect(() => {
    setAuditResult(null);
  }, [activeLotId]);

  // Refetch passport, enriched metadata & live 10-stage journey when lot state mutates
  useEffect(() => {
    void refetch();
    if (activeLotId) {
      shelfZeroApi
        .getLotJourney(activeLotId)
        .then(setJourney)
        .catch(() => setJourney(null));
      shelfZeroApi
        .getEnrichedPassport(activeLotId)
        .then(setEnriched)
        .catch(() => setEnriched(null));
    }
  }, [activeLotId, lot?.status, lot?.risk_status, lot?.rescue_tier_applied, lot?.pooled, refetch]);

  const handleConsentToggle = async (shareName: boolean, shareVillage: boolean) => {
    if (!activeLotId) return;
    setSavingConsent(true);
    try {
      await shelfZeroApi.updatePassportConsent(activeLotId, {
        share_farmer_name: shareName,
        share_village: shareVillage,
      });
      const updated = await shelfZeroApi.getEnrichedPassport(activeLotId);
      setEnriched(updated);
    } finally {
      setSavingConsent(false);
    }
  };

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

  const completedStages = journey?.stages.filter((s) => s.done).length ?? 0;
  const totalStages = journey?.stages.length ?? 10;

  return (
    <div className="mx-auto w-full max-w-[1160px] space-y-6 p-4 sm:p-6">
      <PageHeader
        eyebrow={isFarmerView ? (language === 'mr' ? 'देयके आणि नोंद' : language === 'hi' ? 'भुगतान और रिकॉर्ड' : 'Payments & Record') : 'Traceability Ledger'}
        title={
          isFarmerView
            ? language === 'mr'
              ? 'माझे पैसे व पिकाची नोंद'
              : language === 'hi'
                ? 'मेरे भुगतान व फसल रिकॉर्ड'
                : 'Payments & Crop Record'
            : 'Safe Record of Your Crop'
        }
        subtitle={
          isFarmerView
            ? 'Track every stage from farm harvest to settlement and share a QR quality record.'
            : 'Verified chronological ledger of custody, storage conditions, and settlement status.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {chainValid ? (
              <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-moss/30 bg-moss-tint px-3 py-1.5 text-xs font-semibold text-moss-dark">
                <span className="h-1.5 w-1.5 rounded-full bg-moss" />
                Verified Safe ({passport?.block_count ?? 0} entries)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-brick/40 bg-brick-tint px-3 py-1.5 text-xs font-semibold text-brick">
                <span className="h-1.5 w-1.5 rounded-full bg-brick" />
                Record mismatch ({auditResult?.compromised_event_id})
              </span>
            )}
            <button
              type="button"
              onClick={() => void runCryptographicAudit(false)}
              disabled={auditing || loading}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] bg-moss px-4 py-2 text-sm font-semibold text-surface shadow-xs transition-colors hover:bg-moss-dark disabled:opacity-50"
            >
              <Icon name="refresh" className="h-4 w-4" />
              <span>Verify record</span>
            </button>
          </div>
        }
      />

      {/* HEADER: CROP STORY CARD + QR SHARE */}
      <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              {passport && <CropVisual crop={passport.crop as 'tomato' | 'onion' | 'potato'} size="md" />}
              <label className="flex min-w-[230px] flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <span>Crop batch</span>
                <select
                  value={activeLotId}
                  onChange={(e) => navigate(`/passport/${e.target.value}`)}
                  className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3.5 text-sm font-semibold text-ink"
                >
                  {lots.map((l) => (
                    <option key={l.lot_id} value={l.lot_id}>
                      {l.farmer_name} ({friendlyCrop(l.crop)}, {l.quantity_q}q)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {passport && (
              <div className="grid grid-cols-2 divide-y divide-border/60 rounded-[12px] border border-border/70 bg-bg/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">Farmer</div>
                  <div className="mt-0.5 text-sm font-bold text-ink">{passport.farmer_name}</div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">Crop &amp; Grade</div>
                  <div className="mt-0.5 text-sm font-bold capitalize text-ink">
                    {passport.crop} · {passport.quantity_q}q (Grade {passport.grade})
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">Status</div>
                  <div className="mt-0.5 text-sm font-bold text-moss-dark">
                    {isFarmerView
                      ? passport.risk_status === 'RED'
                        ? 'Needs quick sale'
                        : passport.risk_status === 'AMBER'
                          ? 'Watch carefully'
                          : 'Fresh & Safe'
                      : `${passport.status} (${passport.risk_status})`}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">Freshness Left</div>
                  <div className="mt-0.5 tabular-nums text-sm font-bold text-ink">
                    {lot ? `${lot.rsl_hours.toFixed(1)}h (${lot.temp_c}°C)` : 'Verified'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Scannable QR Code Card */}
          {passport && (
            <div className="flex w-full flex-col items-center rounded-[14px] border border-border/75 bg-bg/70 p-4 text-ink sm:w-auto sm:min-w-[200px]">
              <div className="rounded-[10px] bg-surface p-2 shadow-xs">
                <QRCodeSVG
                  value={`${window.location.origin}/public/verify/${passport.lot_id}`}
                  size={128}
                  level="M"
                />
              </div>
              <span className="mt-2.5 text-sm font-bold text-ink">
                {passport.farmer_name}
              </span>
              <span className="text-xs capitalize text-ink-muted">
                {passport.crop} · {passport.quantity_q}q
              </span>
              <a
                href={`/public/verify/${encodeURIComponent(passport.lot_id)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-2 text-xs font-semibold text-moss underline hover:text-moss-dark"
              >
                Open Public QR Page →
              </a>
            </div>
          )}
        </div>
      </section>

      {/* FARM-TO-PAYMENT STEPPER & SETTLEMENT STATUS */}
      {journey && (
        <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-bold tracking-tight text-ink">
                My Crop Journey (Farm to Payment)
              </h2>
              <p className="text-xs text-ink-muted">
                {completedStages} of {totalStages} milestones completed
              </p>
            </div>
            {journey.plan && (
              <span className="rounded-[8px] border border-moss/30 bg-moss-tint px-3 py-1 text-xs font-semibold text-moss-dark tabular-nums">
                Plan: {journey.plan.label} (Est. ₹{journey.plan.expected_net_inr.toLocaleString('en-IN')})
              </span>
            )}
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-bg">
            <div
              className="h-full rounded-full bg-moss transition-all duration-500"
              style={{ width: `${Math.max(8, Math.round((completedStages / Math.max(1, totalStages)) * 100))}%` }}
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {journey.stages.map((st, idx) => (
              <div
                key={st.key}
                className={`inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs ${
                  st.done
                    ? 'border-moss/40 bg-moss-tint/60 font-semibold text-moss-dark'
                    : 'border-border/75 bg-bg/60 text-ink-muted'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    st.done ? 'bg-moss text-surface' : 'bg-border/60 text-ink-muted'
                  }`}
                >
                  {st.done ? '✓' : idx + 1}
                </span>
                <span>{st.label}</span>
              </div>
            ))}
          </div>

          {journey.settlements.length > 0 && (
            <div className="mt-4 space-y-2 rounded-[12px] border border-border/75 bg-bg/50 p-4 text-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Payment &amp; Deductions
              </div>
              {journey.settlements.map((s) => (
                <div key={s.settlement_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">
                    {s.buyer_name} · Gross ₹{s.gross_amount_inr.toLocaleString('en-IN')} · Net Due ₹
                    {s.net_distributable_inr.toLocaleString('en-IN')}
                  </span>
                  <span className="rounded-[8px] bg-moss-tint px-2.5 py-0.5 text-xs font-bold text-moss-dark tabular-nums">
                    Paid ₹{s.paid_amount_inr.toLocaleString('en-IN')} ({s.status})
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* P2.4 Public Privacy Consent & Lineage Controls */}
      {enriched && (
        <section className="rounded-[16px] border border-border/75 bg-surface p-5 text-sm shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-base font-bold text-ink">
                {isFarmerView
                  ? 'Privacy Controls for QR Sharing'
                  : `Public QR Privacy & Lineage Controls (${enriched.lot_id})`}
              </h3>
              <p className="text-xs text-ink-muted">
                {isFarmerView
                  ? `Payment Status: ${enriched.settlement_status === 'NOT_SETTLED' ? 'Pending settlement' : enriched.settlement_status}`
                  : `Root Lot: ${enriched.root_lot_id}${enriched.parent_lot_id ? ` (split from ${enriched.parent_lot_id})` : ''} · Variety: ${enriched.variety} · Settlement: ${enriched.settlement_status}`}
              </p>
            </div>
            {(role === 'farmer' || role === 'operator') && (
              <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-ink">
                <label className="flex min-h-[40px] cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border accent-moss"
                    disabled={savingConsent}
                    checked={enriched.farmer_identity.consent.share_farmer_name}
                    onChange={(e) =>
                      void handleConsentToggle(
                        e.target.checked,
                        enriched.farmer_identity.consent.share_village,
                      )
                    }
                  />
                  <span>Show farmer name on public QR page</span>
                </label>
                <label className="flex min-h-[40px] cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border accent-moss"
                    disabled={savingConsent}
                    checked={enriched.farmer_identity.consent.share_village}
                    onChange={(e) =>
                      void handleConsentToggle(
                        enriched.farmer_identity.consent.share_farmer_name,
                        e.target.checked,
                      )
                    }
                  />
                  <span>Show village on public QR page</span>
                </label>
              </div>
            )}
          </div>
          <div className="mt-2.5 border-t border-border/60 pt-2.5">
            <button
              type="button"
              onClick={() => setShowTechDetails((v) => !v)}
              className="text-xs font-semibold text-moss hover:text-moss-dark"
            >
              {showTechDetails ? 'Hide verification & lineage details ▲' : 'Show verification & lineage details ▼'}
            </button>
            {showTechDetails && (
              <div className="mt-2 space-y-1.5 rounded-[10px] border border-ochre/40 bg-ochre-tint px-3.5 py-2.5 text-xs text-ink">
                <div>
                  Root Batch: <strong>{enriched.root_lot_id}</strong>
                  {enriched.parent_lot_id ? ` (split from ${enriched.parent_lot_id})` : ''} · Variety: {enriched.variety}
                </div>
                <div>{enriched.integrity_disclaimer}</div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* BODY: CHRONOLOGICAL RECORD TIMELINE + HANDOVER */}
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-ink">
              Verified Crop History Timeline
            </h2>
            {auditResult?.simulated_tamper && (
              <span className="rounded-[8px] border border-brick bg-brick-tint px-2.5 py-1 text-xs font-semibold text-brick">
                Tamper test active
              </span>
            )}
          </div>

          <div className="relative space-y-3 pl-5 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-px before:bg-border">
            {(passport?.blocks ?? []).map((blk, idx) => {
              const blockAudit = auditResult?.block_audits.find((a) => a.event_id === blk.event_id);
              const isCompromised = blockAudit ? !blockAudit.valid : false;
              const isRescue = blk.stage.startsWith('RESCUE_');
              const isCrisis = blk.stage === 'CRISIS_DETECTED';

              return (
                <div
                  key={blk.event_id}
                  className={`relative rounded-[12px] border p-4 ${isCompromised
                    ? 'border-brick bg-brick-tint/60'
                    : isRescue
                      ? 'border-moss/50 bg-moss-tint/50'
                      : isCrisis
                        ? 'border-ochre/60 bg-ochre-tint/50'
                        : 'border-border/75 bg-bg/60'
                    }`}
                >
                  <span
                    className={`absolute -left-[24px] top-5 h-3 w-3 rounded-full border-2 border-surface ${isCompromised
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
                      <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 tabular-nums text-xs font-semibold text-soil">
                        Step {idx + 1}
                      </span>
                      <span
                        className={`rounded-[6px] px-2.5 py-0.5 text-xs font-semibold ${isRescue
                          ? 'bg-moss text-surface'
                          : isCrisis
                            ? 'bg-brick text-surface'
                            : 'border border-border bg-surface text-ink'
                          }`}
                      >
                        {friendlyStage(blk.stage)}
                      </span>
                    </div>
                    <span className="tabular-nums text-xs text-ink-muted">
                      {friendlyDateTime(blk.ts)}
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-ink">{friendlyMessage(blk.details)}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Handover & Settlement Summary */}
        <section className="flex flex-col xl:col-span-4">
          <div className="flex flex-1 flex-col justify-between rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs">
            <div>
              <div className="font-heading text-base font-bold text-ink">
                Transport &amp; Handover
              </div>

              {assignedTruck ? (
                <div className="mt-3 space-y-2 rounded-[12px] border border-border/75 bg-bg/60 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink">{friendlyPlace(assignedTruck.truck_id)}</span>
                    {assignedTruck.rerouted && (
                      <span className="rounded-[6px] bg-moss px-2 py-0.5 text-xs font-semibold text-surface">
                        Rerouted
                      </span>
                    )}
                  </div>
                  <div className="text-xs leading-relaxed text-ink-muted">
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
                <div className="mt-3 rounded-[12px] border border-border/75 bg-bg/60 p-4 text-sm text-ink-muted">
                  Currently at{' '}
                  <strong className="text-moss">{friendlyPlace(lot?.location.node_id)}</strong> ({lot?.storage_tier})
                  waiting for dispatch to <strong className="text-ink">{friendlyPlace(lot?.destination_id)}</strong>.
                </div>
              )}
            </div>

            {lot && (
              <div className="mt-4 rounded-[12px] border border-moss/30 bg-moss-tint/60 p-4 text-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-moss-dark">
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
                <div className="mt-2.5 flex justify-between border-t border-moss/25 pt-2 font-bold text-moss-dark">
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
