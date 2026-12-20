import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ConfirmationDialog, CropVisual, Drawer, EmptyState, Icon, ModalCloseButton, PageHeader, SkeletonCard, StatusPill, Tabs, ToastBanner } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { l3, useWords } from '../lib/words';
import { shelfZeroApi } from '../services/api';
import type { SurplusOverviewResponse } from '../types/shelfzero';
import { friendlyDateTime, friendlyStatus } from '../utils/friendlyNames';

export const RescueNetworkPage: React.FC = () => {
  const { productRole, refreshState, tickCount } = useShelfZeroState();
  const { w, num, money, crop, weight } = useWords();
  const [data, setData] = useState<SurplusOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRescue, setPendingRescue] = useState<{
    kind: 'execute';
    lotId: string;
    tier: 1 | 2 | 3 | 4 | 5;
    targetId?: string;
    targetName: string;
    action: 'APPROVE' | 'COMPLETE' | 'DISPOSE';
    disposalMode?: 'COMPOST' | 'AUTHORIZED_DISPOSAL' | 'QUARANTINE';
    qtyQ: number;
    salvageInr: number;
  } | {
    kind: 'update';
    rescueId: string;
    status: 'DISPATCHED' | 'COMPLETED' | 'CANCELLED';
    label: string;
    maxQtyQ?: number;
  } | null>(null);
  const [receiptQty, setReceiptQty] = useState<string>('');
  const [receiptSpoilage, setReceiptSpoilage] = useState<string>('0');
  const [receiverName, setReceiverName] = useState<string>('');
  const [receiptProof, setReceiptProof] = useState<string>('');
  const [authDisposalRef, setAuthDisposalRef] = useState<string>('');
  const [rescueTab, setRescueTab] = useState<'queue' | 'operations'>('queue');
  const [capacityDrawerOpen, setCapacityDrawerOpen] = useState<boolean>(false);

  const load = useCallback(async () => {
    try {
      const res = await shelfZeroApi.getRescueSurplusOverview();
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load surplus rescue network');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  const handleExecuteRescue = async (
    lotId: string,
    tier: 1 | 2 | 3 | 4 | 5,
    targetId?: string,
    action: 'APPROVE' | 'COMPLETE' | 'DISPOSE' = 'APPROVE',
    disposalMode?: 'COMPOST' | 'AUTHORIZED_DISPOSAL' | 'QUARANTINE',
    authorizedDisposalRef?: string,
  ) => {
    setBusyKey(`${lotId}-${tier}`);
    setError(null);
    setNotice(null);
    try {
      const rec = await shelfZeroApi.executeRescueOperation(lotId, {
        tier,
        target_id: targetId,
        action,
        disposal_mode: disposalMode,
        authorized_disposal_ref: authorizedDisposalRef,
      });
      setNotice(
        rec.status === 'QUARANTINED'
          ? `${lotId} is kept aside until it is checked.`
          : rec.status === 'DISPOSED'
          ? disposalMode === 'AUTHORIZED_DISPOSAL' ? `Saved. ${rec.spoilage_loss_q} quintal will be thrown away safely.` : `Saved. ${rec.spoilage_loss_q} quintal goes to compost.`
          : rec.status === 'OFFERED' ? `We asked the farmer about ${rec.target_name}. Nothing moves before they say yes.` : `Done. ${rec.quantity_q} quintal goes to ${rec.target_name}.`,
      );
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateOp = async (
    rescueId: string,
    status: string,
    extras?: { received_qty_q?: number; spoilage_loss_q?: number; receiver_name?: string; proof_note?: string },
  ) => {
    setBusyKey(rescueId);
    setError(null);
    try {
      await shelfZeroApi.updateRescueOperation(rescueId, { status, ...extras });
      setNotice(`Updated rescue operation ${rescueId} -> ${status}.`);
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update rescue operation');
    } finally {
      setBusyKey(null);
    }
  };

  const canExecute = productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator';
  const canUpdateStatus = productRole === 'aggregator' || productRole === 'buyer' || productRole === 'operator';

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        action={
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <button
                type="button"
                onClick={() => setCapacityDrawerOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
              >
                <Icon name="info" className="h-3.5 w-3.5" />
                <span>{w(l3('Who has space ({n})', 'कोणाकडे जागा आहे ({n})', 'किसके पास जगह है ({n})'), { n: num(data.buyer_capacities.length) })}</span>
              </button>
            )}
            <Button variant="secondary" onClick={() => void load()}>
              {w(l3('Refresh', 'ताजे करा', 'ताज़ा करें'))}
            </Button>
          </div>
        }
      />

      <div
        data-no-translate="true"
        className="flex flex-wrap items-start gap-3 rounded-md border border-moss/25 bg-moss-tint/55 px-4 py-3 text-xs text-ink sm:items-center"
      >
        <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-moss sm:mt-0" />
        <p className="min-w-0 flex-1 leading-relaxed">
          <strong className="text-moss-dark">
            {w(l3('Nothing moves until the farmer says yes.', 'शेतकऱ्याच्या होकाराशिवाय काहीही हलत नाही.', 'किसान की हाँ के बिना कुछ नहीं भेजा जाता।'))}
          </strong>{' '}
          {w(
            l3(
              'Choices 1 to 3 pay you money. Choice 4 is a gift to a food bank and pays ₹0. You see who receives it before you say yes.',
              'पर्याय १ ते ३ मध्ये पैसे मिळतात. पर्याय ४ म्हणजे अन्न बँकेला दान, त्यात ₹० मिळतात. हो म्हणण्याआधी कोणाला जाते ते दिसते.',
              'विकल्प 1 से 3 में पैसे मिलते हैं। विकल्प 4 फ़ूड बैंक को दान है, उसमें ₹0 मिलते हैं। हाँ कहने से पहले दिखेगा कि किसे जाएगा।',
            ),
          )}
        </p>
      </div>

      {error && (
        <div className="rounded-md bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {loading || !data ? (
        <SkeletonCard rows={4} />
      ) : (
        <>
          {/* CALM HAIRLINE RESCUE TELEMETRY STRIP (replaces 13 stacked KPI + funnel + buyer boxes) */}
          <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-4 sm:divide-y-0">
            <div className="px-5 py-4">
              <div className="text-xs font-semibold text-ink-muted">{w(l3('May spoil soon', 'लवकर खराब होऊ शकते', 'जल्दी खराब हो सकता है'))}</div>
              <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
                {weight(data.totals.at_risk_q ?? 0)}
              </div>
              <div className="text-xs text-ink-muted">
                {w(l3('{q} can be saved', '{q} वाचवता येईल', '{q} बचाया जा सकता है'), { q: weight(data.totals.eligible_q ?? 0) })}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-semibold text-ink-muted">{w(l3('Being sold', 'विक्री सुरू', 'बिक्री चालू'))}</div>
              <div className="mt-1 sz-num text-2xl font-extrabold text-ochre">
                {weight(data.totals.committed_qty_q ?? 0)}
              </div>
              <div className="text-xs text-ink-muted">
                {w(l3('About {inr}', 'सुमारे {inr}', 'लगभग {inr}'), { inr: money(Math.round(data.totals.potential_recovery_value_inr ?? 0)) })}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-semibold text-ink-muted">{w(l3('Saved', 'वाचवले', 'बचाया'))}</div>
              <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
                {weight(data.totals.received_q ?? data.totals.recovered_qty_q)}
              </div>
              <div className="text-xs text-ink-muted">
                {w(l3('{inr} received', '{inr} मिळाले', '{inr} मिले'), { inr: money(data.totals.confirmed_value_recovered_inr ?? data.totals.value_recovered_inr) })}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-semibold text-ink-muted">{w(l3('Spoiled', 'खराब झाले', 'खराब हुआ'))}</div>
              <div className={`mt-1 sz-num text-2xl font-extrabold ${data.totals.disposed_spoilage_q > 0 ? 'text-brick' : 'text-ink'}`}>
                {weight(data.totals.disposed_spoilage_q)}
              </div>
              <div className="text-xs text-ink-muted">{w(l3('Compost or thrown away', 'खत झाले किंवा टाकले', 'खाद बना या फेंका'))}</div>
            </div>
          </div>

          <Tabs
            variant="segmented"
            ariaLabel={w(l3('Quick sale sections', 'झटपट विक्रीचे भाग', 'जल्दी बिक्री के भाग'))}
            activeId={rescueTab}
            onChange={(id) => setRescueTab(id as 'queue' | 'operations')}
            items={[
              { id: 'queue', label: w(l3('Crops to save', 'वाचवायची पिके', 'बचाने की फसलें')), badge: data.surplus_lots.length },
              { id: 'operations', label: w(l3('Already sent', 'पाठवलेली', 'भेजी गई')), badge: data.rescue_operations.length },
            ]}
          />

          {rescueTab === 'queue' && (
            data.surplus_lots.length === 0 ? (
              <EmptyState
                title={w(l3('No crop needs saving now', 'आता कोणतेही पीक धोक्यात नाही', 'अभी कोई फसल ख़तरे में नहीं'))}
                description={w(l3('All crops are sold or have a place to go.', 'सर्व पिके विकली गेली किंवा त्यांची जागा ठरली आहे.', 'सभी फसलें बिक गईं या उनकी जगह तय है।'))}
              />
            ) : (
              <div className="space-y-5">
                {data.surplus_lots.map((s) => {
                  const viableOptions = s.options.filter((o) => o.feasible && o.eligible_for_safety);
                  const blockedOptions = s.options.filter((o) => !o.feasible || !o.eligible_for_safety);
                  return (
                    <section key={s.lot_id} className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 px-6 py-5">
                        <div className="flex items-start gap-4">
                          <CropVisual crop={s.crop} size="sm" className="h-14 w-16 rounded-md" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-heading text-lg font-extrabold text-ink">
                                {crop(s.crop)} · {weight(s.available_qty_q)}
                              </h2>
                              <StatusPill status={s.risk_status} label={s.risk_status === 'RED' ? w(l3('Urgent', 'तातडीचे', 'तुरंत')) : s.risk_status === 'AMBER' ? w(l3('Watch', 'लक्ष द्या', 'ध्यान दें')) : w(l3('Fresh', 'ताजे', 'ताज़ा'))} />
                              {s.already_rescued && <StatusPill status="GREEN" label={w(l3('Rescued', 'वाचवले', 'बचाया गया'))} />}
                              <Link
                                to={`/crop/${encodeURIComponent(s.lot_id)}`}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-sm border border-moss/35 bg-moss-tint px-2.5 text-xs font-bold text-moss-dark hover:bg-moss hover:text-on-moss"
                              >
                                <span>{w(l3('Track destination', 'ठिकाण पहा', 'जगह देखें'))}</span>
                                <Icon name="arrow-right" className="h-3 w-3" />
                              </Link>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              <span className="font-mono">{s.lot_id}</span> · {w(l3('Grade {g}', 'दर्जा {g}', 'ग्रेड {g}'), { g: s.grade })} · {s.farmer_name} · ~{num(Number(s.effective_rsl_hours.toFixed(1)))} {w(l3('h fresh left', 'तास ताजेपणा', 'घंटे ताज़गी'))} ·{' '}
                              <strong className="text-ink">
                                {(() => {
                                  const st = s.safety_eligibility.operational_state ?? s.safety_eligibility.safety_tier ?? '';
                                  if (st === 'HUMAN_FOOD_ELIGIBLE') return w(l3('Good to sell fresh', 'ताजे विकण्यास योग्य', 'ताज़ा बेचने लायक'));
                                  if (st === 'PROCESSING_ONLY') return w(l3('Only for a factory', 'फक्त कारखान्यासाठी', 'सिर्फ़ कारखाने के लिए'));
                                  if (st === 'ANIMAL_FEED_ONLY') return w(l3('Good for animal feed', 'पशुखाद्यासाठी योग्य', 'पशु चारे के लिए योग्य'));
                                  if (st === 'COMPOST_ONLY') return w(l3('Only for compost', 'फक्त खतासाठी', 'सिर्फ़ खाद के लिए'));
                                  return String(st).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
                                })()}
                              </strong>
                            </p>
                            {(s.safety_eligibility.inspection_required || s.safety_eligibility.authorized_disposal_required) && (
                              <p className="mt-1 text-xs font-semibold text-ochre">
                                Safety Step: {s.safety_eligibility.next_safe_action ?? 'Inspect or quarantine lot before disposal'}
                              </p>
                            )}
                          </div>
                        </div>

                        {!s.already_rescued && canExecute && (
                          <div className="flex flex-wrap items-center gap-2">
                            {s.safety_eligibility.compost_eligible !== false && !s.safety_eligibility.authorized_disposal_required && !s.safety_eligibility.inspection_required && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busyKey === `${s.lot_id}-5`}
                                onClick={() =>
                                  setPendingRescue({
                                    kind: 'execute',
                                    lotId: s.lot_id,
                                    tier: 5,
                                    targetName: 'Bio-Compost / Organic Disposal',
                                    action: 'DISPOSE',
                                    disposalMode: 'COMPOST',
                                    qtyQ: s.available_qty_q,
                                    salvageInr: 0,
                                  })
                                }
                              >
                                {w(l3('Turn into compost', 'खत करा', 'खाद बनाएँ'))}
                              </Button>
                            )}
                            {(s.safety_eligibility.inspection_required || s.safety_eligibility.authorized_disposal_required) && s.status !== 'QUARANTINED' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busyKey === `${s.lot_id}-5`}
                                onClick={() =>
                                  setPendingRescue({
                                    kind: 'execute',
                                    lotId: s.lot_id,
                                    tier: 5,
                                    targetName: 'Controlled Quarantine Hold',
                                    action: 'DISPOSE',
                                    disposalMode: 'QUARANTINE',
                                    qtyQ: s.available_qty_q,
                                    salvageInr: 0,
                                  })
                                }
                              >
                                {w(l3('Keep aside', 'वेगळे ठेवा', 'अलग रखें'))}
                              </Button>
                            )}
                            {s.safety_eligibility.authorized_disposal_required && productRole === 'operator' && (
                              <Button
                                variant="warn"
                                size="sm"
                                disabled={busyKey === `${s.lot_id}-5`}
                                onClick={() => {
                                  setAuthDisposalRef('');
                                  setPendingRescue({
                                    kind: 'execute',
                                    lotId: s.lot_id,
                                    tier: 5,
                                    targetName: 'Authorized Hazardous Disposal Facility',
                                    action: 'DISPOSE',
                                    disposalMode: 'AUTHORIZED_DISPOSAL',
                                    qtyQ: s.available_qty_q,
                                    salvageInr: 0,
                                  });
                                }}
                              >
                                {w(l3('Throw away safely', 'सुरक्षितपणे टाका', 'सुरक्षित तरीके से फेंकें'))}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {viableOptions.length > 0 ? (
                        <div className="divide-y divide-border/70">
                          {viableOptions.map((opt) => (
                            <div key={`${s.lot_id}-t${opt.tier}`} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 transition-colors hover:bg-bg/45">
                              <div className="min-w-[200px] flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="rounded-full bg-wash px-2 py-0.5 sz-num text-xs font-bold text-ink">
                                    {w(l3('Choice {n}', 'पर्याय {n}', 'विकल्प {n}'), { n: num(opt.tier) })}
                                  </span>
                                  <span className="font-heading text-sm font-bold text-ink">{opt.target_name}</span>
                                </div>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                  {opt.safety_note ?? opt.reason}
                                  {opt.remaining_capacity_q !== undefined ? ` · ${w(l3('Space for {q}', '{q} साठी जागा', '{q} के लिए जगह'), { q: weight(opt.remaining_capacity_q) })}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="text-right tabular-nums">
                                  {opt.tier === 4 && opt.salvage_value_inr === 0 ? (
                                    <div className="text-xs font-bold text-moss-dark">
                                      {w(l3('₹0 · Donation · {kg} kg saved', '₹० · दान · {kg} किलो वाचेल', '₹0 · दान · {kg} किलो बचेगा'), { kg: num(Number(opt.food_saved_kg.toFixed(0))) })}
                                    </div>
                                  ) : (
                                    <div className="sz-num text-base font-extrabold text-moss-dark">
                                      {w(l3('About {inr}', 'सुमारे {inr}', 'लगभग {inr}'), { inr: money(Math.round(opt.salvage_value_inr)) })}
                                    </div>
                                  )}
                                </div>
                                {!s.already_rescued && canExecute && (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    disabled={busyKey === `${s.lot_id}-${opt.tier}`}
                                    onClick={() =>
                                      setPendingRescue({
                                        kind: 'execute',
                                        lotId: s.lot_id,
                                        tier: opt.tier as 1 | 2 | 3 | 4,
                                        targetId: opt.target_id,
                                        targetName: opt.target_name,
                                        action: 'APPROVE',
                                        qtyQ: s.available_qty_q,
                                        salvageInr: opt.salvage_value_inr,
                                      })
                                    }
                                  >
                                    {w(l3('Choose this', 'हे निवडा', 'यह चुनें'))}
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="px-6 py-4 text-xs text-ink-muted">
                          {w(l3('No commercial or food-safe rescue channel permitted for this lot\'s current safety state.', 'या पिकाच्या सध्याच्या सुरक्षितता स्थितीत विक्री किंवा अन्न वापर परवानगी नाही.', 'इस फसल की वर्तमान सुरक्षा स्थिति में बिक्री या खाद्य उपयोग की अनुमति नहीं है।'))}
                        </div>
                      )}

                      {blockedOptions.length > 0 && (
                        <details className="border-t border-border/60 bg-bg/35 px-6 py-2.5 text-xs text-ink-muted">
                          <summary className="cursor-pointer font-semibold hover:text-ink">
                            {w(l3('Not possible now ({n}), and why', 'सध्या शक्य नाही ({n}), आणि का', 'अभी संभव नहीं ({n}), और क्यों'), { n: num(blockedOptions.length) })}
                          </summary>
                          <div className="mt-2 space-y-1">
                            {blockedOptions.map((opt) => (
                              <div key={`${s.lot_id}-blk-${opt.tier}`}>
                                <strong>{opt.target_name}</strong>: <span>{opt.safety_note ?? opt.reason}</span>
                              </div>
                            ))}
                            {(s.safety_eligibility.blocked_destinations?.length ?? 0) > 0 && (
                              <div className="text-brick">Blocked: {s.safety_eligibility.blocked_destinations?.join(' · ')}</div>
                            )}
                          </div>
                        </details>
                      )}
                    </section>
                  );
                })}
              </div>
            )
          )}

          {rescueTab === 'operations' && (
            data.rescue_operations.length === 0 ? (
              <EmptyState
                title={w(l3('Nothing sent yet', 'अजून काही पाठवले नाही', 'अभी कुछ नहीं भेजा'))}
                description={w(l3('When you choose a place, the crop shows here until it arrives.', 'मंजूर झालेले बचाव व्यवहार पाठवण्यासाठी व पावतीसाठी इथे दिसतील.', 'मंज़ूर बचाव कार्य भेजने और रसीद के लिए यहाँ दिखेंगे।'))}
              />
            ) : (
              <section className="divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
                {data.rescue_operations.map((op) => (
                  <div key={op.rescue_id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="font-mono text-sm text-ink">{op.rescue_id}</strong>
                        <span className="font-semibold text-ink">{op.lot_id} → {op.target_name}</span>
                        <StatusPill
                          status={op.status === 'COMPLETED' ? 'GREEN' : op.status === 'CANCELLED' || op.status === 'DISPOSED' ? 'RED' : 'AMBER'}
                          label={friendlyStatus(op.status)}
                        />
                      </div>
                      <div className="mt-0.5 text-ink-muted">
                        <span>{op.quantity_q} quintal</span> ·{' '}
                        {op.status === 'COMPLETED'
                          ? `Received ${op.received_qty_q ?? op.quantity_q} quintal · ₹${(op.recovered_value_inr ?? op.salvage_value_inr).toLocaleString('en-IN')}`
                          : `About ₹${op.salvage_value_inr.toLocaleString('en-IN')}`}
                        {op.spoilage_loss_q > 0 ? ` · Spoiled ${op.spoilage_loss_q} quintal` : ''} · {friendlyDateTime(op.created_at)}
                        {op.receiver_name ? ` · Received by ${op.receiver_name}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/crop/${encodeURIComponent(op.lot_id)}`}
                        data-no-translate="true"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-sm border border-border bg-bg px-2.5 text-xs font-semibold text-ink hover:border-moss hover:text-moss-dark"
                      >
                        {w(l3('See where it is', 'कुठे आहे पहा', 'कहाँ है देखें'))}
                      </Link>
                      {canUpdateStatus && op.status === 'APPROVED' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyKey === op.rescue_id}
                          onClick={() =>
                            setPendingRescue({
                              kind: 'update',
                              rescueId: op.rescue_id,
                              status: 'DISPATCHED',
                              label: `Mark rescue ${op.rescue_id} (${op.quantity_q}q -> ${op.target_name}) as dispatched?`,
                            })
                          }
                        >
                          {w(l3('Send it', 'पाठवा', 'भेजें'))}
                        </Button>
                      )}
                      {canUpdateStatus && (op.status === 'APPROVED' || op.status === 'DISPATCHED' || op.status === 'IN_TRANSIT') && (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busyKey === op.rescue_id}
                            onClick={() => {
                              setReceiptQty(String(op.quantity_q));
                              setReceiptSpoilage('0');
                              setReceiverName('');
                              setReceiptProof('');
                              setPendingRescue({
                                kind: 'update',
                                rescueId: op.rescue_id,
                                status: 'COMPLETED',
                                label: `Confirm receipt of rescue ${op.rescue_id} at ${op.target_name} (committed ${op.quantity_q}q).`,
                                maxQtyQ: op.quantity_q,
                              });
                            }}
                          >
                            {w(l3('It arrived', 'पोहोचले', 'पहुँच गया'))}
                          </Button>
                          <Button
                            variant="warn"
                            size="sm"
                            disabled={busyKey === op.rescue_id}
                            onClick={() =>
                              setPendingRescue({
                                kind: 'update',
                                rescueId: op.rescue_id,
                                status: 'CANCELLED',
                                label: `Cancel rescue ${op.rescue_id} and release destination capacity?`,
                              })
                            }
                          >
                            {w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )
          )}

          <Drawer open={capacityDrawerOpen} onClose={() => setCapacityDrawerOpen(false)} title={w(l3('Who has space', 'कोणाकडे जागा आहे', 'किसके पास जगह है'))} maxWidthClass="max-w-md">
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink">{w(l3('Who has space', 'कोणाकडे जागा आहे', 'किसके पास जगह है'))}</h2>
                <ModalCloseButton onClick={() => setCapacityDrawerOpen(false)} />
              </div>
              <div className="mt-4 divide-y divide-border/70 text-xs">
                {data.buyer_capacities.map((c) => (
                  <div key={c.buyer_id} className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-bold text-ink">{c.buyer_id}</div>
                      <div className="text-ink-muted">{w(l3('Used {used} / {total}', 'वापरलेले {used} / {total}', 'उपयोग {used} / {total}'), { used: weight(c.used_capacity_q), total: weight(c.total_capacity_q) })}</div>
                    </div>
                    <span className="sz-num text-sm font-extrabold text-moss-dark">{w(l3('{q} free', '{q} मोकळे', '{q} खाली'), { q: weight(c.remaining_capacity_q) })}</span>
                  </div>
                ))}
              </div>
            </div>
          </Drawer>
        </>
      )}
      <ConfirmationDialog
        open={Boolean(pendingRescue)}
        onClose={() => {
          if (!busyKey) setPendingRescue(null);
        }}
        onConfirm={async () => {
          if (!pendingRescue) return;
          const act = pendingRescue;
          setPendingRescue(null);
          if (act.kind === 'execute') {
            await handleExecuteRescue(
              act.lotId,
              act.tier,
              act.targetId,
              act.action,
              act.disposalMode,
              act.disposalMode === 'AUTHORIZED_DISPOSAL' ? authDisposalRef.trim() : undefined,
            );
          } else if (act.status === 'COMPLETED') {
            await handleUpdateOp(act.rescueId, act.status, {
              received_qty_q: Number(receiptQty) || 0,
              spoilage_loss_q: Number(receiptSpoilage) || 0,
              receiver_name: receiverName.trim(),
              proof_note: receiptProof.trim(),
            });
          } else {
            await handleUpdateOp(act.rescueId, act.status);
          }
        }}
        title={
          pendingRescue?.kind === 'execute'
            ? pendingRescue.action === 'DISPOSE'
              ? 'Throw this crop away?'
              : 'Send this crop there?'
            : pendingRescue?.status === 'COMPLETED'
              ? 'Did the crop arrive?'
              : 'Save this change?'
        }
        message={
          pendingRescue?.kind === 'execute'
            ? pendingRescue.action === 'APPROVE'
              ? `${pendingRescue.qtyQ} quintal goes to ${pendingRescue.targetName}. You get about ₹${pendingRescue.salvageInr.toLocaleString('en-IN')}.`
              : `${pendingRescue.qtyQ} quintal will be noted as spoiled.`
            : pendingRescue?.label ?? ''
        }
        variant={pendingRescue?.kind === 'execute' && pendingRescue.action === 'DISPOSE' ? 'danger' : 'primary'}
        confirmLabel="Yes, do this"
        details={
          pendingRescue?.kind === 'execute' && pendingRescue.disposalMode === 'AUTHORIZED_DISPOSAL' ? (
            <label className="block text-left text-xs">
              <span className="font-semibold text-ink-muted">Permit number for throwing it away (needed)</span>
              <input
                type="text"
                placeholder="e.g. MPCB-HAZ-2026-041"
                value={authDisposalRef}
                onChange={(e) => setAuthDisposalRef(e.target.value)}
                className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-ink"
              />
            </label>
          ) : pendingRescue?.kind === 'update' && pendingRescue.status === 'COMPLETED' ? (
            <div className="space-y-2 text-left text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-ink-muted">How many quintal arrived</span>
                  <input
                    type="number"
                    min={0}
                    max={pendingRescue.maxQtyQ}
                    step="0.1"
                    value={receiptQty}
                    onChange={(e) => setReceiptQty(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-ink-muted">How many quintal spoiled on the way</span>
                  <input
                    type="number"
                    min={0}
                    max={pendingRescue.maxQtyQ}
                    step="0.1"
                    value={receiptSpoilage}
                    onChange={(e) => setReceiptSpoilage(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-ink"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-ink-muted">Receiver / Weighbridge Contact</span>
                <input
                  type="text"
                  placeholder="e.g. Sahyadri Intake Supervisor"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-ink"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-ink-muted">Receipt Proof / Note (optional)</span>
                <input
                  type="text"
                  placeholder="Slip / quality check reference"
                  value={receiptProof}
                  onChange={(e) => setReceiptProof(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-ink"
                />
              </label>
            </div>
          ) : undefined
        }
      />
    </div>
  );
};
