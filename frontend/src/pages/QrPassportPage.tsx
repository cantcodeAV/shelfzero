import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Breadcrumbs, Button, CropVisual, EmptyState, MetricStrip, PageHeader, Select, SkeletonCard, StatusBadge } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useFarmerActions, usePassport, useShelfZeroState } from '../hooks';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { cropName, FARMER_T, fmtDigits } from '../utils/farmerTranslations';
import { shelfZeroApi } from '../services/api';
import {
  friendlyCrop,
  friendlyDateTime,
  friendlyMessage,
  friendlyPlace,
  friendlyStage,
  friendlyStatus,
} from '../utils/friendlyNames';
import type { EnrichedPassportView, LotJourneyResponse, PassportAuditResponse } from '../types/shelfzero';

export const QrPassportPage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, trucks, role, productRole } = useShelfZeroState();
  const { speakText } = useFarmerActions();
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
  const latestTrip = journey?.trips?.[0] ?? enriched?.transport_events?.[0] ?? null;

  const timelineItems = React.useMemo(() => {
    const struct = enriched?.structured_events ?? [];
    if (struct.length > 0) {
      return struct;
    }
    return (passport?.blocks ?? []).map((blk) => ({
      event_id: blk.event_id,
      ts: blk.ts,
      actor: lot?.farmer_name ?? passport?.farmer_name ?? 'Producer',
      organization: 'LEDGER',
      event_type: blk.stage,
      source: 'traceability_blocks',
      evidence_ref: blk.event_id,
      location: lot?.location.node_id ?? '',
      quantity_q: lot?.quantity_q ?? passport?.quantity_q,
      payload_hash: blk.payload_hash,
      details: blk.details,
    }));
  }, [enriched?.structured_events, passport?.blocks, lot, passport]);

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

  const chainValid: boolean | null = auditResult
    ? auditResult.chain_valid
    : (passport ? passport.chain_valid : null);

  if (!activeLotId || (role === 'farmer' && !loading && !passport && error)) {
    return (
      <div data-no-translate="true" className="mx-auto max-w-2xl p-6">
        <EmptyState
          icon={<Icon name="shield" className="h-6 w-6" />}
          title={t.noPassportTitle}
          description={error ? error : t.noPassportSub}
          action={
            <Button variant="primary" onClick={() => navigate(isFarmerView ? '/farmer' : '/login')}>
              <Icon name="sprout" className="h-4 w-4" />
              <span>{t.goLogHarvestBtn}</span>
            </Button>
          }
        />
      </div>
    );
  }

  const completedStages = journey?.stages.filter((s) => s.done).length ?? 0;
  const totalStages = journey?.stages.length ?? 10;

  const localizeMilestone = (rawLabel: string): string => {
    if (language === 'en') return rawLabel;
    const MR: Record<string, string> = {
      'Harvest registered': 'काढणी नोंद झाली',
      'Collection requested / accepted': 'संकलन विनंती / मंजूर',
      'Collected by aggregator': 'गटाने माल संकलित केला',
      'Storage booking confirmed': 'गोदाम बुकिंग निश्चित',
      'Received into storage': 'गोदामात माल जमा',
      'Released from storage': 'गोदामातून माल बाहेर',
      'Transport assigned': 'वाहतूक ट्रक ठरवला',
      'Picked up / in transit': 'वाहतूक सुरू आहे',
      'Delivered to buyer': 'खरेदीदाराकडे पोहोचले',
      'Awaiting delivery confirmation': 'पोहोचण्याची पुष्टी बाकी',
      'Delivery confirmed': 'माल पोहोचल्याची पुष्टी',
      'Settlement calculated / paid': 'हिशोब / पैसे जमा',
    };
    const HI: Record<string, string> = {
      'Harvest registered': 'फसल दर्ज हो गई',
      'Collection requested / accepted': 'संग्रह अनुरोध / स्वीकृत',
      'Collected by aggregator': 'समूह ने उपज एकत्र की',
      'Storage booking confirmed': 'स्टोरेज बुकिंग पक्की',
      'Received into storage': 'स्टोरेज में जमा',
      'Released from storage': 'स्टोरेज से निकाला गया',
      'Transport assigned': 'ट्रक तय हो गया',
      'Picked up / in transit': 'रास्ते में / परिवहन जारी',
      'Delivered to buyer': 'खरीदार को डिलीवरी हुई',
      'Awaiting delivery confirmation': 'डिलीवरी पुष्टि बाकी',
      'Delivery confirmed': 'डिलीवरी पक्की हुई',
      'Settlement calculated / paid': 'भुगतान / हिसाब पूरा',
    };
    return (language === 'mr' ? MR[rawLabel] : HI[rawLabel]) ?? rawLabel;
  };

  const handleSpeakRecord = () => {
    if (!passport) return;
    const cLabel = cropName(passport.crop, language);
    const extra = lot ? Math.max(0, Math.round(lot.shelfzero_net_inr - lot.baseline_net_inr)) : 0;
    const msg =
      language === 'mr'
        ? `${passport.farmer_name} यांची ${fmtDigits(passport.quantity_q, 'mr')} क्विंटल ${cLabel} नोंद. ${fmtDigits(completedStages, 'mr')} पैकी ${fmtDigits(totalStages, 'mr')} टप्पे नोंदवले आहेत.${extra > 0 ? ` शेल्व्हझिरोमुळे अंदाजे ${fmtDigits(extra, 'mr')} रुपये जास्त फायदा.` : ''}`
        : language === 'hi'
          ? `${passport.farmer_name} का ${fmtDigits(passport.quantity_q, 'hi')} क्विंटल ${cLabel} रिकॉर्ड। ${fmtDigits(totalStages, 'hi')} में से ${fmtDigits(completedStages, 'hi')} चरण दर्ज हैं।${extra > 0 ? ` शेल्फज़ीरो से अनुमानित ${fmtDigits(extra, 'hi')} रुपये अतिरिक्त लाभ।` : ''}`
          : `${passport.farmer_name}'s ${passport.quantity_q} quintal ${cLabel} record. ${completedStages} of ${totalStages} stages completed.${extra > 0 ? ` Estimated ${extra} rupees extra gain with ShelfZero.` : ''}`;
    speakText(msg);
  };

  return (
    <div data-no-translate="true" className="sz-shell">
      <Breadcrumbs
        items={[
          { label: isFarmerView ? t.navHome : 'Workspace', to: isFarmerView ? '/farmer' : '/' },
          { label: isFarmerView ? (language === 'mr' ? 'माझे पैसे व पिकाची नोंद' : language === 'hi' ? 'मेरे भुगतान व फसल रिकॉर्ड' : 'Payments & Record') : 'Traceability Ledger' },
        ]}
      />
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
            ? language === 'mr'
              ? 'शेतापासून ते पेमेंटपर्यंत प्रत्येक टप्पा पहा आणि QR नोंद शेअर करा.'
              : language === 'hi'
                ? 'खेत से भुगतान तक हर चरण देखें और QR गुणवत्ता रिकॉर्ड साझा करें।'
                : 'Track every stage from farm harvest to settlement and share a QR quality record.'
            : 'Verified chronological ledger of custody, storage conditions, and settlement status.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {auditing ? (
              <StatusBadge
                tone="info"
                label={language === 'mr' ? 'तपासणी सुरू आहे...' : language === 'hi' ? 'सत्यापन जारी...' : 'Verifying'}
              />
            ) : timelineItems.length === 0 || chainValid === null || enriched?.verification_state === 'NOT_VERIFIED' ? (
              <StatusBadge
                tone="neutral"
                label={
                  language === 'mr'
                    ? 'अद्याप प्रमाणित नाही'
                    : language === 'hi'
                      ? 'अभी सत्यापित नहीं'
                      : 'Not verified'
                }
              />
            ) : chainValid ? (
              <StatusBadge
                tone="success"
                label={
                  language === 'mr'
                    ? `साखळी प्रमाणित (${timelineItems.length} नोंदी)`
                    : language === 'hi'
                      ? `चेन सत्यापित (${timelineItems.length} प्रविष्टियां)`
                      : `Verified (${timelineItems.length} custody entries)`
                }
              />
            ) : (
              <StatusBadge
                tone="danger"
                label={
                  language === 'mr'
                    ? `तपासणी अयशस्वी (${auditResult?.compromised_event_id ?? 'chain discrepancy'})`
                    : language === 'hi'
                      ? `सत्यापन विफल (${auditResult?.compromised_event_id ?? 'chain discrepancy'})`
                      : `Failed (${auditResult?.compromised_event_id ?? 'chain discrepancy'})`
                }
              />
            )}
            <StatusBadge
              tone={enriched?.physical_inspection_status === 'VERIFIED' ? 'success' : 'warning'}
              label={
                enriched?.physical_inspection_status === 'VERIFIED'
                  ? language === 'mr'
                    ? `प्रत्यक्ष तपासणी: नोंदलेली (${fmtDigits(enriched?.inspections?.length ?? 1, language)})`
                    : language === 'hi'
                      ? `भौतिक जांच: दर्ज (${fmtDigits(enriched?.inspections?.length ?? 1, language)})`
                      : `Physical Inspection: Recorded (${enriched?.inspections?.length ?? 1})`
                  : language === 'mr'
                    ? 'प्रत्यक्ष तपासणी: अपूर्ण'
                    : language === 'hi'
                      ? 'भौतिक जांच: असत्यापित'
                      : 'Physical Inspection: Unverified'
              }
            />
            {isFarmerView && passport && (
              <Button variant="secondary" onClick={handleSpeakRecord}>
                <Icon name="speaker" className="h-4 w-4 text-moss" />
                <span>{t.readAloud}</span>
              </Button>
            )}
            <Button
              variant="primary"
              loading={auditing}
              disabled={auditing || loading}
              onClick={() => void runCryptographicAudit(false)}
            >
              <Icon name="refresh" className="h-4 w-4" />
              <span>
                {language === 'mr' ? 'नोंद तपासा' : language === 'hi' ? 'रिकॉर्ड जांचें' : 'Verify record'}
              </span>
            </Button>
          </div>
        }
      />

      {/* HEADER: CROP STORY CARD + QR SHARE */}
      <section className="rounded-lg border border-border/80 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              {passport && <CropVisual crop={passport.crop as 'tomato' | 'onion' | 'potato'} size="md" />}
              <Select
                label={language === 'mr' ? 'पीक बॅच' : language === 'hi' ? 'फसल बैच' : 'Crop batch'}
                value={activeLotId}
                onChange={(e) => navigate(`/passport/${e.target.value}`)}
                wrapperClassName="min-w-[230px] flex-1"
                options={lots.map((l) => ({
                  value: l.lot_id,
                  label: `${l.farmer_name} (${friendlyCrop(l.crop)}, ${l.quantity_q}q)`,
                }))}
              />
            </div>

            {passport && (
              <div className="grid grid-cols-2 divide-y divide-border/60 rounded-md border border-border/70 bg-bg/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">{language === 'mr' ? 'शेतकरी' : language === 'hi' ? 'किसान' : 'Farmer'}</div>
                  <div className="mt-0.5 text-sm font-bold text-ink">{passport.farmer_name}</div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">{language === 'mr' ? 'पीक व दर्जा' : language === 'hi' ? 'फसल व ग्रेड' : 'Crop & Grade'}</div>
                  <div className="mt-0.5 text-sm font-bold text-ink">
                    <span className="capitalize">{passport.crop}</span> · <span className="sz-num">{passport.quantity_q} q</span> ({passport.grade})
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">{language === 'mr' ? 'स्थिती' : language === 'hi' ? 'स्थिति' : 'Status'}</div>
                  <div className="mt-0.5 text-sm font-bold text-moss-dark">
                    {isFarmerView
                      ? passport.risk_status === 'RED'
                        ? (language === 'mr' ? 'तातडीची विक्री' : language === 'hi' ? 'तुरंत बिक्री' : 'Needs quick sale')
                        : passport.risk_status === 'AMBER'
                          ? (language === 'mr' ? 'लक्ष ठेवा' : language === 'hi' ? 'ध्यान रखें' : 'Watch carefully')
                          : (language === 'mr' ? 'ताजे व सुरक्षित' : language === 'hi' ? 'ताज़ा व सुरक्षित' : 'Fresh & Safe')
                      : `${passport.status} (${passport.risk_status})`}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-ink-muted">{language === 'mr' ? 'शिल्लक ताजेपणा' : language === 'hi' ? 'बची ताज़गी' : 'Freshness Left'}</div>
                  <div className="mt-0.5 tabular-nums text-sm font-bold text-ink">
                    {lot ? `${(lot.effective_rsl_hours ?? lot.rsl_hours).toFixed(1)}h (${lot.temp_c}°C)` : 'Verified'}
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
              <span className="text-xs text-ink-muted">
                <span className="capitalize">{passport.crop}</span> · <span className="sz-num">{passport.quantity_q} q</span>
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
                {language === 'mr'
                  ? 'पिकाचा प्रवास (शेतापासून पेमेंटपर्यंत)'
                  : language === 'hi'
                    ? 'फसल की यात्रा (खेत से भुगतान तक)'
                    : 'My Crop Journey (Farm to Payment)'}
              </h2>
              <p className="text-xs text-ink-muted">
                {language === 'mr'
                  ? `${completedStages}/${totalStages} टप्पे पूर्ण`
                  : language === 'hi'
                    ? `${completedStages}/${totalStages} चरण पूरे`
                    : `${completedStages} of ${totalStages} milestones completed`}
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
            {journey.stages.map((st, idx) => {
              const stageStatus = st.status ?? (st.done ? 'completed' : 'pending');
              const pillCls =
                stageStatus === 'completed'
                  ? 'border-moss/40 bg-moss-tint/60 font-semibold text-moss-dark'
                  : stageStatus === 'in_progress'
                    ? 'border-ochre/50 bg-ochre-tint/70 font-semibold text-ochre'
                    : stageStatus === 'skipped'
                      ? 'border-dashed border-border/60 bg-bg/40 text-ink-muted/75'
                      : 'border-border/75 bg-bg/60 text-ink-muted';
              const circleCls =
                stageStatus === 'completed'
                  ? 'bg-moss text-surface'
                  : stageStatus === 'in_progress'
                    ? 'bg-ochre text-surface'
                    : 'bg-border/60 text-ink-muted';
              const symbol =
                stageStatus === 'completed' ? '✓' : stageStatus === 'in_progress' ? '••' : stageStatus === 'skipped' ? '—' : idx + 1;
              return (
                <div
                  key={st.key}
                  className={`inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs ${pillCls}`}
                >
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${circleCls}`}>
                    {symbol}
                  </span>
                  <span>{localizeMilestone(st.label)}</span>
                  {stageStatus === 'in_progress' && (
                    <span className="rounded bg-surface/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                      {language === 'mr' ? 'सुरू आहे' : language === 'hi' ? 'प्रगति पर' : 'In Progress'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {journey.inventory_breakdown && (
            <MetricStrip
              className="mt-4"
              columns={6}
              items={[
                { label: language === 'mr' ? 'एकूण काढणी' : language === 'hi' ? 'कुल कटाई' : 'Harvested', value: `${journey.inventory_breakdown.harvested_qty_q} q` },
                { label: language === 'mr' ? 'उपलब्ध साठा' : language === 'hi' ? 'उपलब्ध स्टॉक' : 'Available Open', value: `${journey.inventory_breakdown.available_qty_q} q`, tone: 'moss' },
                { label: language === 'mr' ? 'राखीव / एकत्रित' : language === 'hi' ? 'आरक्षित / समूहित' : 'Reserved / Pooled', value: `${(journey.inventory_breakdown.reserved_qty_q + journey.inventory_breakdown.allocated_qty_q).toFixed(1)} q` },
                { label: language === 'mr' ? 'वाहतूक सुरू' : language === 'hi' ? 'मार्ग में' : 'In Transit', value: `${journey.inventory_breakdown.dispatched_qty_q} q`, tone: 'ochre' },
                { label: language === 'mr' ? 'व्यापारी विक्री' : language === 'hi' ? 'व्यावसायिक बिक्री' : 'Comm. Sold', value: `${journey.inventory_breakdown.sold_qty_q} q` },
                { label: language === 'mr' ? 'वाचवलेले पीक' : language === 'hi' ? 'बचाई गई उपज' : 'Rescued', value: `${journey.inventory_breakdown.rescued_qty_q ?? 0} q`, tone: 'moss' },
              ]}
            />
          )}

          {journey.settlements.length > 0 && (
            <div className="mt-4 space-y-2 rounded-[12px] border border-border/75 bg-bg/50 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Payment &amp; Deductions
                </span>
                {journey.settlement_summary && (
                  <span className="font-mono text-xs text-ink-muted">
                    Balance Due: ₹{journey.settlement_summary.balance_due_inr.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              {journey.settlements.map((s) => (
                <div key={s.settlement_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">
                    {s.buyer_name} · Gross ₹{s.gross_amount_inr.toLocaleString('en-IN')} · Net Due ₹
                    {s.net_distributable_inr.toLocaleString('en-IN')}
                  </span>
                  <span
                    className={`rounded-[8px] px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      s.status === 'PAID'
                        ? 'bg-moss-tint text-moss-dark'
                        : 'bg-ochre-tint text-ochre'
                    }`}
                  >
                    Paid ₹{s.paid_amount_inr.toLocaleString('en-IN')} ({friendlyStatus(s.status)})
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
                  ? language === 'mr'
                    ? 'QR शेअरिंग गोपनीयता नियंत्रण'
                    : language === 'hi'
                      ? 'QR साझाकरण गोपनीयता नियंत्रण'
                      : 'Privacy Controls for QR Sharing'
                  : `Public QR Privacy & Lineage Controls (${enriched.lot_id})`}
              </h3>
              <p className="text-xs text-ink-muted">
                {isFarmerView
                  ? language === 'mr'
                    ? `पेमेंट स्थिती: ${enriched.settlement_status === 'NOT_SETTLED' ? 'पेमेंट प्रलंबित' : friendlyStatus(enriched.settlement_status)}`
                    : language === 'hi'
                      ? `भुगतान स्थिति: ${enriched.settlement_status === 'NOT_SETTLED' ? 'भुगतान लंबित' : friendlyStatus(enriched.settlement_status)}`
                      : `Payment Status: ${enriched.settlement_status === 'NOT_SETTLED' ? 'Pending settlement' : enriched.settlement_status}`
                  : `Root Lot: ${enriched.root_lot_id}${enriched.parent_lot_id ? ` (split from ${enriched.parent_lot_id})` : ''} · Variety: ${enriched.variety}${!enriched.variety_recorded && enriched.category_reference_variety ? ` (category ref: ${enriched.category_reference_variety})` : ''} · Origin: ${enriched.farmer_identity.village} · Settlement: ${enriched.settlement_status}`}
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
                  <span>
                    {language === 'mr'
                      ? 'QR पानावर माझे नाव दाखवा'
                      : language === 'hi'
                        ? 'QR पेज पर मेरा नाम दिखाएं'
                        : 'Show farmer name on public QR page'}
                  </span>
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
                  <span>
                    {language === 'mr'
                      ? 'QR पानावर गावाचे नाव दाखवा'
                      : language === 'hi'
                        ? 'QR पेज पर गांव का नाम दिखाएं'
                        : 'Show village on public QR page'}
                  </span>
                </label>
              </div>
            )}
          </div>
          <div className="mt-2.5 border-t border-border/60 pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>
                {language === 'mr'
                  ? 'डिजिटल नोंदी नोंदवल्यापासून छेडछाड-प्रतिरोधक आहेत; प्रत्यक्ष मालाच्या गुणवत्तेची खात्री तपासणी नोंद दर्शवते.'
                  : language === 'hi'
                    ? 'डिजिटल रिकॉर्ड दर्ज होने के बाद छेड़छाड़-रोधी हैं; वास्तविक गुणवत्ता की पुष्टि जांच प्रविष्टि दिखाती है।'
                    : enriched.integrity_disclaimer}
              </span>
              <button
                type="button"
                onClick={() => setShowTechDetails((v) => !v)}
                className="shrink-0 font-semibold text-moss hover:text-moss-dark"
              >
                {showTechDetails
                  ? language === 'mr' ? 'मूळ तपशील लपवा ▲' : language === 'hi' ? 'मूल विवरण छिपाएं ▲' : 'Hide lineage details ▲'
                  : language === 'mr' ? 'मूळ तपशील पहा ▼' : language === 'hi' ? 'मूल विवरण देखें ▼' : 'Show lineage details ▼'}
              </button>
            </div>
            {showTechDetails && (
              <div className="mt-2 space-y-1.5 rounded-[10px] border border-ochre/40 bg-ochre-tint px-3.5 py-2.5 text-xs text-ink">
                <div>
                  Root Batch: <strong>{enriched.root_lot_id}</strong>
                  {enriched.parent_lot_id ? ` (split from ${enriched.parent_lot_id})` : ''} · Variety: {enriched.variety} · Latest Hash:{' '}
                  <span className="font-mono">{enriched.latest_hash?.slice(0, 18) || 'Not hashed'}</span>
                </div>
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
              {language === 'mr'
                ? 'प्रमाणित पिकाचा इतिहास'
                : language === 'hi'
                  ? 'सत्यापित फसल इतिहास'
                  : 'Verified Crop History Timeline'}
            </h2>
            {auditResult?.simulated_tamper && (
              <span className="rounded-[8px] border border-brick bg-brick-tint px-2.5 py-1 text-xs font-semibold text-brick">
                Tamper test active
              </span>
            )}
          </div>

          {loading && timelineItems.length === 0 ? (
            <SkeletonCard rows={4} />
          ) : timelineItems.length === 0 ? (
            <EmptyState
              icon={<Icon name="shield" className="h-5 w-5" />}
              title="No custody events recorded yet"
              description="This batch does not yet have persisted custody events or verification hashes."
            />
          ) : (
            <div className="relative space-y-3 pl-5 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-px before:bg-border">
              {timelineItems.map((ev, idx) => {
                const blockAudit = auditResult?.block_audits.find((a) => a.event_id === ev.event_id);
                const isCompromised = blockAudit ? !blockAudit.valid : false;
                const isRescue = ev.event_type.startsWith('RESCUE_');
                const isCrisis = ev.event_type === 'CRISIS_DETECTED';

                return (
                  <div
                    key={`${ev.event_id}-${idx}`}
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
                          {language === 'mr' ? `टप्पा ${fmtDigits(idx + 1, language)}` : language === 'hi' ? `चरण ${fmtDigits(idx + 1, language)}` : `Step ${idx + 1}`}
                        </span>
                        <span
                          className={`rounded-[6px] px-2.5 py-0.5 text-xs font-semibold ${isRescue
                            ? 'bg-moss text-surface'
                            : isCrisis
                              ? 'bg-brick text-surface'
                              : 'border border-border bg-surface text-ink'
                            }`}
                        >
                          {friendlyStage(ev.event_type, language)}
                        </span>
                        <span className="rounded-[6px] bg-bg px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                          {ev.organization} · {ev.actor}
                        </span>
                      </div>
                      <span className="tabular-nums text-xs text-ink-muted">
                        {friendlyDateTime(ev.ts) || 'Timestamp unrecorded'}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-ink">{friendlyMessage(ev.details)}</p>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                      {ev.location && (
                        <span>
                          Location: <strong className="text-ink">{friendlyPlace(ev.location)}</strong>
                        </span>
                      )}
                      {ev.quantity_q != null && (
                        <span>
                          Qty: <strong className="tabular-nums text-ink">{ev.quantity_q}q</strong>
                        </span>
                      )}
                      <span>Source: {ev.source}</span>
                      {ev.payload_hash && (
                        <span className="font-mono">Hash: {String(ev.payload_hash).slice(0, 12)}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Handover & Settlement Summary */}
        <section className="flex flex-col xl:col-span-4">
          <div className="flex flex-1 flex-col justify-between rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs">
            <div>
              <div className="font-heading text-base font-bold text-ink">
                {language === 'mr' ? 'वाहतूक व सुपूर्दगी' : language === 'hi' ? 'परिवहन और हैंडओवर' : 'Transport & Handover'}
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
              ) : latestTrip ? (
                <div className="mt-3 space-y-1.5 rounded-[12px] border border-border/75 bg-bg/60 p-4 text-xs leading-relaxed text-ink-muted">
                  <div className="flex items-center justify-between">
                    <strong className="text-sm text-ink">{latestTrip.trip_id}</strong>
                    <span className="rounded-[6px] bg-moss-tint px-2 py-0.5 font-semibold text-moss-dark">
                      {friendlyStage(`TRIP_${latestTrip.status}`)}
                    </span>
                  </div>
                  <div>
                    Route:{' '}
                    <strong className="text-ink">
                      {friendlyPlace(latestTrip.origin_id) || 'Origin hub'} →{' '}
                      {friendlyPlace(latestTrip.destination_id) || 'Destination market'}
                    </strong>
                  </div>
                </div>
              ) : loading && !lot && !enriched ? (
                <div className="mt-3">
                  <SkeletonCard rows={2} />
                </div>
              ) : (
                <div className="mt-3 rounded-[12px] border border-border/75 bg-bg/60 p-4 text-sm text-ink-muted">
                  {(() => {
                    const locLabel = friendlyPlace(lot?.location?.node_id) || friendlyPlace(lot?.farmer_id);
                    const destLabel = friendlyPlace(lot?.destination_id);
                    const tierLabel = lot?.storage_tier ? ` (${lot.storage_tier})` : '';
                    if (!locLabel && !destLabel) {
                      return 'Handover and transport location details are not recorded yet for this batch.';
                    }
                    if (!destLabel) {
                      return (
                        <>
                          Currently held at <strong className="text-moss">{locLabel}</strong>
                          {tierLabel}. Target destination pending selection.
                        </>
                      );
                    }
                    return (
                      <>
                        Currently at <strong className="text-moss">{locLabel || 'origin facility'}</strong>
                        {tierLabel}
                        {lot?.status === 'DELIVERED' || lot?.status === 'SOLD'
                          ? ` · handover completed for `
                          : ` · awaiting dispatch to `}
                        <strong className="text-ink">{destLabel}</strong>.
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {lot && (
              <div className="mt-4 rounded-[12px] border border-moss/30 bg-moss-tint/60 p-4 text-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-moss-dark">
                  {language === 'mr'
                    ? 'अंदाजे नफा तुलना (सामान्य विक्रीपेक्षा)'
                    : language === 'hi'
                      ? 'अनुमानित लाभ तुलना (सामान्य बिक्री से)'
                      : 'Modeled Impact Estimate (vs Ambient)'}
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span className="text-ink-muted">
                    {language === 'mr' ? 'सामान्य विक्री:' : language === 'hi' ? 'सामान्य बिक्री:' : 'Usual selling:'}
                  </span>
                  <span className="sz-num text-ink">
                    ₹{fmtDigits(Math.round(lot.baseline_net_inr).toLocaleString('en-IN'), language)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-sm">
                  <span className="text-ink">
                    {language === 'mr' ? 'ShelfZero सह:' : language === 'hi' ? 'ShelfZero के साथ:' : 'With ShelfZero:'}
                  </span>
                  <span className="sz-num font-bold text-ink">
                    ₹{fmtDigits(Math.round(lot.shelfzero_net_inr).toLocaleString('en-IN'), language)}
                  </span>
                </div>
                <div className="mt-2.5 flex justify-between border-t border-moss/25 pt-2 font-bold text-moss-dark">
                  <span>{language === 'mr' ? 'जास्त कमाई:' : language === 'hi' ? 'अतिरिक्त कमाई:' : 'Extra earned:'}</span>
                  <span className="sz-num">
                    +₹{fmtDigits(Math.round(Math.max(0, lot.shelfzero_net_inr - lot.baseline_net_inr)).toLocaleString('en-IN'), language)}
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
