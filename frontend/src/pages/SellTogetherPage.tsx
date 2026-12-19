import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import {
  Breadcrumbs,
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  MetricStrip,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusBadge,
  ToastBanner,
} from '../components/ui';
import type { BadgeTone } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { FarmerOfferCard } from '../components/clearing/FarmerOfferCard';
import { cropLabel, formatInr, planSentence, qtyLabel, tt } from '../components/clearing/clearingText';
import { useMyClearingOffers } from '../components/clearing/useMyClearingOffers';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { ClearingCrowding, ClearingMarketFlow, ClearingParticipant, ClearingRound, ClearingRoundStatus } from '../types/clearing';
import type { FarmerLanguage } from '../types/shelfzero';
import { fmtDigits } from '../utils/farmerTranslations';

// ---------------------------------------------------------------------------
// Farmer view
// ---------------------------------------------------------------------------

const FarmerTogetherView: React.FC<{ lang: FarmerLanguage }> = ({ lang }) => {
  const { offers, loading, error, busyKey, respond, reload, setError } = useMyClearingOffers(true);
  const [notice, setNotice] = useState<string | null>(null);
  const visible = offers.filter((o) => o.my_lots.length > 0 || o.my_opted_out.length > 0).slice(0, 3);
  const current = visible.filter((o) => o.status === 'PENDING_ACCEPTANCE' || o.status === 'AGREED' || o.status === 'COMMITTED');

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader eyebrow={tt('pageEyebrow', lang)} title={tt('pageTitle', lang)} subtitle={tt('pageSub', lang)} />

      {error && (
        <ErrorState
          variant="inline"
          message={error === 'load_failed' ? tt('loadError', lang) : error}
          onRetry={() => {
            setError(null);
            void reload();
          }}
        />
      )}
      {notice && <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {loading && <SkeletonCard rows={4} />}
          {!loading && current.length === 0 && (
            <EmptyState
              icon={<Icon name="sprout" className="mx-auto h-8 w-8 text-moss" />}
              title={tt('noOffer', lang)}
              description={tt('noOfferSub', lang)}
            />
          )}
          {current.map((offer) => (
            <div key={offer.round_id} className="space-y-4">
              {offer.my_lots.map((lot) => (
                <FarmerOfferCard
                  key={lot.lot_id}
                  offer={offer}
                  lot={lot}
                  language={lang}
                  busy={busyKey === `${offer.round_id}:${lot.lot_id}`}
                  onRespond={async (decision) => {
                    const ok = await respond(offer, lot.lot_id, decision);
                    if (ok) setNotice(decision === 'ACCEPT' ? tt('accepted', lang) : tt('keptPlan', lang));
                  }}
                />
              ))}
              {offer.my_opted_out.map((o) => (
                <div key={o.lot_id} className="rounded-[16px] border border-border bg-bg/60 p-4 text-sm text-ink">
                  <div className="font-semibold">
                    {tt('keptPlan', lang)} · {qtyLabel(o.quantity_q, lang)}{' '}
                    {o.crop === 'tomato' || o.crop === 'onion' || o.crop === 'potato' ? cropLabel(o.crop, lang) : o.crop}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {o.keeps_option
                      ? planSentence({ spoilage_pct: 0, reason_code: '', ...o.keeps_option }, lang)
                      : o.keeps_plan}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <Card title={tt('howTitle', lang)} variant="accent">
            <ol className="space-y-3 text-sm text-ink">
              {(['how1', 'how2', 'how3'] as const).map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-moss font-bold text-on-moss">
                    {fmtDigits(i + 1, lang)}
                  </span>
                  <span className="pt-0.5">{tt(k, lang)}</span>
                </li>
              ))}
            </ol>
          </Card>
          <p className="px-1 text-xs text-ink-muted">{tt('estimateNote', lang)}</p>
        </aside>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Coordinator (FPO / Aggregator / Operator) view
// ---------------------------------------------------------------------------

const STATUS_META: Record<ClearingRoundStatus, { label: string; tone: BadgeTone }> = {
  PREVIEW: { label: 'Preview — nothing sent', tone: 'info' },
  PENDING_ACCEPTANCE: { label: 'Waiting for farmers', tone: 'warning' },
  AGREED: { label: 'Everyone accepted', tone: 'success' },
  COMMITTED: { label: 'Plans confirmed', tone: 'success' },
  ABSTAINED: { label: 'No offer (abstained)', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  SUPERSEDED: { label: 'Replaced by newer round', tone: 'neutral' },
};

const RESPONSE_META: Record<string, { label: string; tone: BadgeTone }> = {
  PREVIEW: { label: 'Preview', tone: 'info' },
  PENDING: { label: 'Awaiting farmer', tone: 'warning' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  COMMITTED: { label: 'Confirmed', tone: 'success' },
  NOT_OFFERED: { label: 'Keeps own plan', tone: 'neutral' },
};

const CROWDING_OPTIONS: { id: ClearingCrowding; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const ROOM_OPTIONS = [
  { value: '0.5', label: '0.5× (tight markets)' },
  { value: '1', label: '1× (default)' },
  { value: '1.5', label: '1.5×' },
  { value: '2', label: '2× (roomy markets)' },
];

const CROP_OPTIONS = [
  { value: 'all', label: 'All crops' },
  { value: 'tomato', label: 'Tomato' },
  { value: 'onion', label: 'Onion' },
  { value: 'potato', label: 'Potato' },
];

const dayLabel = (d: number) => (d === 0 ? 'today' : `day +${d}`);

const MarketLoadBars: React.FC<{ flows: ClearingMarketFlow[] }> = ({ flows }) => {
  const rows = flows.filter((f) => f.independent_q > 0 || f.together_q > 0);
  if (rows.length === 0) return <p className="text-sm text-ink-muted">No market sales in this plan.</p>;
  const maxQ = Math.max(...rows.map((f) => Math.max(f.independent_q, f.together_q, f.room_q))) * 1.08;
  const pct = (q: number) => `${Math.min(100, (q / maxQ) * 100)}%`;
  return (
    <div className="space-y-4" role="list" aria-label="Market load, independent versus together">
      {rows.map((f) => {
        const over = (q: number) => q > f.room_q + 1e-6;
        return (
          <div key={`${f.market_id}-${f.crop}-${f.sale_day}`} role="listitem" className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-ink">
                {f.market_name} · <span className="capitalize">{f.crop}</span> · {dayLabel(f.sale_day)}
              </span>
              <span className="text-xs text-ink-muted">assumed room {f.room_q}q</span>
            </div>
            {(['independent', 'together'] as const).map((kind) => {
              const q = kind === 'independent' ? f.independent_q : f.together_q;
              const dip = kind === 'independent' ? f.independent_price_dip_pct : f.together_price_dip_pct;
              return (
                <div key={kind} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-xs text-ink-muted">{kind === 'independent' ? 'Alone' : 'Together'}</span>
                  <div className="relative h-5 flex-1 overflow-hidden rounded-full bg-soil-tint">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        over(q) ? 'bg-brick' : kind === 'together' ? 'bg-moss' : 'bg-ink-muted/50'
                      }`}
                      style={{ width: pct(q) }}
                    />
                    <div
                      className="absolute top-0 h-full w-0.5 bg-ink"
                      style={{ left: pct(f.room_q) }}
                      title={`Assumed room ${f.room_q}q`}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="w-28 shrink-0 text-right text-xs font-semibold tabular-nums text-ink">
                    {q.toFixed(1)}q{dip > 0 ? <span className="text-brick"> · −{dip.toFixed(1)}%</span> : ''}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
      <p className="text-xs text-ink-muted">
        Black line = assumed market room for this wave. Red = over room, so the scenario dips the price (shown as −%).
      </p>
    </div>
  );
};

const ParticipantsTable: React.FC<{
  rows: ClearingParticipant[];
  canRemove: boolean;
  busy: boolean;
  onRemove: (p: ClearingParticipant) => void;
}> = ({ rows, canRemove, busy, onRemove }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[860px] text-left text-sm">
      <thead>
        <tr className="border-b border-border text-xs uppercase tracking-wider text-ink-muted">
          <th className="py-2 pr-3">Farmer / lot</th>
          <th className="py-2 pr-3">Own plan (alone)</th>
          <th className="py-2 pr-3">Together plan</th>
          <th className="py-2 pr-3 text-right">Transfer</th>
          <th className="py-2 pr-3 text-right">Final</th>
          <th className="py-2 pr-3 text-right">Gain</th>
          <th className="py-2 pr-3">Status</th>
          {canRemove && <th className="py-2" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const r = RESPONSE_META[p.response] ?? RESPONSE_META.PENDING;
          return (
            <tr key={p.lot_id} className={`border-b border-border/60 align-top ${p.moved ? 'bg-moss-tint/25' : ''}`}>
              <td className="py-2.5 pr-3">
                <div className="font-semibold text-ink">{p.farmer_name}</div>
                <div className="text-xs text-ink-muted">
                  {p.lot_id} · {p.quantity_q}q <span className="capitalize">{p.crop}</span>
                </div>
              </td>
              <td className="py-2.5 pr-3">
                <div className="text-ink">{planSentence(p.independent, 'en')}</div>
                <div className="text-xs text-ink-muted">
                  {formatInr(p.independent.net_inr)}
                  {p.independent.crowding_loss_inr > 0.5 && (
                    <span className="text-brick"> (crowding −{formatInr(p.independent.crowding_loss_inr)})</span>
                  )}
                </div>
              </td>
              <td className="py-2.5 pr-3">
                <div className={p.moved ? 'font-semibold text-moss' : 'text-ink'}>
                  {p.moved && <Icon name="arrow-right" className="mr-1 inline h-3.5 w-3.5" />}
                  {planSentence(p.together, 'en')}
                </div>
                <div className="text-xs text-ink-muted">
                  {p.together.net_before_transfer_inr !== null ? formatInr(p.together.net_before_transfer_inr) : '—'}
                </div>
              </td>
              <td className={`py-2.5 pr-3 text-right tabular-nums ${(p.transfer_inr ?? 0) < 0 ? 'text-ochre' : 'text-moss'}`}>
                {p.transfer_inr === null ? '—' : formatInr(p.transfer_inr, 'en', true)}
              </td>
              <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-ink">{formatInr(p.final_inr)}</td>
              <td className="py-2.5 pr-3 text-right font-bold tabular-nums text-moss">
                {p.gain_inr === null ? '—' : formatInr(p.gain_inr, 'en', true)}
              </td>
              <td className="py-2.5 pr-3">
                <StatusBadge tone={r.tone} label={r.label} />
                {p.terms_changed && <div className="mt-1 text-[11px] font-semibold text-ochre">Terms updated</div>}
              </td>
              {canRemove && (
                <td className="py-2.5 text-right">
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRemove(p)}>
                    Remove
                  </Button>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

const CoordinatorView: React.FC = () => {
  const { tickCount, refreshState, productRole } = useShelfZeroState();
  const [crop, setCrop] = useState('all');
  const [crowding, setCrowding] = useState<ClearingCrowding>('medium');
  const [roomScale, setRoomScale] = useState('1');
  const [preview, setPreview] = useState<ClearingRound | null>(null);
  const [rounds, setRounds] = useState<ClearingRound[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingRounds, setLoadingRounds] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmCommit, setConfirmCommit] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ClearingParticipant | null>(null);
  const [removeReason, setRemoveReason] = useState('Farmer unreachable by phone');
  const [dialogError, setDialogError] = useState<string | null>(null);

  const loadRounds = useCallback(async () => {
    try {
      const list = await shelfZeroApi.listClearingRounds(10);
      setRounds(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Sell Together rounds');
    } finally {
      setLoadingRounds(false);
    }
  }, []);

  useEffect(() => {
    void loadRounds();
  }, [loadRounds, tickCount]);

  const activeRound = useMemo(
    () => rounds.find((r) => r.status === 'PENDING_ACCEPTANCE' || r.status === 'AGREED') ?? null,
    [rounds],
  );
  const selectedRound = useMemo(
    () => (selectedId ? rounds.find((r) => r.round_id === selectedId) ?? null : null),
    [rounds, selectedId],
  );
  const shown: ClearingRound | null = preview ?? selectedRound ?? activeRound ?? rounds[0] ?? null;
  const isLive = Boolean(shown && shown.round_id && (shown.status === 'PENDING_ACCEPTANCE' || shown.status === 'AGREED'));

  const params = () => ({ crop: crop === 'all' ? undefined : crop, crowding, room_scale: Number(roomScale) });

  const runPreview = async () => {
    setBusy('preview');
    setError(null);
    setNotice(null);
    try {
      setPreview(await shelfZeroApi.simulateClearing(params()));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed');
    } finally {
      setBusy(null);
    }
  };

  const sendOffers = async () => {
    setBusy('send');
    setDialogError(null);
    try {
      const rnd = await shelfZeroApi.createClearingRound(params());
      setPreview(null);
      setSelectedId(rnd.round_id);
      setConfirmSend(false);
      setNotice(
        rnd.status === 'ABSTAINED'
          ? `No offer sent: ${rnd.abstain_reason ?? 'no extra value to share.'}`
          : `Offers sent to ${rnd.participants.length} farmer lots. Each farmer must accept before anything is confirmed.`,
      );
      await loadRounds();
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Could not send offers');
    } finally {
      setBusy(null);
    }
  };

  const roundAction = async (kind: 'commit' | 'cancel') => {
    if (!shown?.round_id) return;
    setBusy(kind);
    setDialogError(null);
    try {
      const rnd =
        kind === 'commit'
          ? await shelfZeroApi.commitClearingRound(shown.round_id)
          : await shelfZeroApi.cancelClearingRound(shown.round_id);
      setNotice(kind === 'commit' ? `Confirmed ${rnd.participants.length} farmer plans through the normal plan workflow.` : 'Round cancelled. Everyone keeps their own plan.');
      setConfirmCommit(false);
      setConfirmCancel(false);
      await Promise.all([loadRounds(), kind === 'commit' ? refreshState() : Promise.resolve()]);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Action failed');
      await loadRounds();
    } finally {
      setBusy(null);
    }
  };

  const removeLot = async () => {
    if (!shown?.round_id || !removeTarget) return;
    if (removeReason.trim().length < 3) {
      setDialogError('Please give a short reason (at least 3 characters).');
      return;
    }
    setBusy('remove');
    setDialogError(null);
    try {
      const rnd = await shelfZeroApi.removeClearingLot(shown.round_id, { lot_id: removeTarget.lot_id, reason: removeReason.trim() });
      setNotice(
        rnd.status === 'ABSTAINED'
          ? `${removeTarget.lot_id} removed. Not enough extra value remains, so everyone keeps their own plan.`
          : `${removeTarget.lot_id} removed and the rest re-planned. ${rnd.reconsent_needed ?? 0} farmer(s) asked to accept updated terms.`,
      );
      setRemoveTarget(null);
      await loadRounds();
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Could not remove lot');
    } finally {
      setBusy(null);
    }
  };

  const t = shown?.totals ?? null;
  const meta = shown ? STATUS_META[shown.status] : null;
  const acceptedCount = shown?.participants.filter((p) => p.response === 'ACCEPTED' || p.response === 'COMMITTED').length ?? 0;

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Coordination', to: productRole === 'operator' ? '/command' : '/aggregator' }, { label: 'Sell Together' }]} />
      <PageHeader
        eyebrow="Corridor Clearing · Cooperation Dividend"
        title="Sell Together"
        subtitle="Plan today's harvest wave jointly so markets are not flooded, then share the extra value so no farmer earns less than their own best plan. Farmers accept or decline; nothing is confirmed without everyone."
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => { setError(null); void loadRounds(); }} />}
      {notice && <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* Controls */}
      <Card title="Plan the wave" subtitle="Scenario inputs are assumptions you can change — they are labelled, not measured.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <Select label="Crop" value={crop} onChange={(e) => setCrop(e.target.value)} options={CROP_OPTIONS} />
          </div>
          <div className="md:col-span-5">
            <div className="mb-1.5 text-sm font-semibold text-ink">Market crowding effect</div>
            <SegmentedControl<ClearingCrowding>
              ariaLabel="Market crowding effect"
              options={CROWDING_OPTIONS}
              value={crowding}
              onChange={setCrowding}
            />
          </div>
          <div className="md:col-span-4">
            <Select label="Market room" value={roomScale} onChange={(e) => setRoomScale(e.target.value)} options={ROOM_OPTIONS} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => void runPreview()} loading={busy === 'preview'} disabled={Boolean(busy)}>
            <Icon name="eye" className="h-4 w-4" /> Preview plan
          </Button>
          <Button variant="primary" onClick={() => { setDialogError(null); setConfirmSend(true); }} disabled={Boolean(busy)}>
            <Icon name="send" className="h-4 w-4" /> Send offers to farmers
          </Button>
          {preview && (
            <Button variant="ghost" onClick={() => setPreview(null)} disabled={Boolean(busy)}>
              Close preview
            </Button>
          )}
        </div>
      </Card>

      {loadingRounds && !shown && <SkeletonCard rows={4} />}
      {!loadingRounds && !shown && (
        <EmptyState
          title="No Sell Together plan yet"
          description="Press Preview plan to see how today's open harvests would be spread across markets, storage and buyers."
        />
      )}

      {shown && (
        <div className="space-y-5">
          {/* Outcome banner */}
          <div
            className={`rounded-lg border p-4 sm:p-5 ${
              shown.outcome === 'OFFER' ? 'border-moss/30 bg-moss-tint/40' : 'border-border bg-soil-tint/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {meta && <StatusBadge tone={meta.tone} label={meta.label} />}
                {shown.round_id && <span className="font-mono text-xs text-ink-muted">{shown.round_id} · v{shown.version}</span>}
                {isLive && (
                  <span className="text-xs text-ink-muted">
                    {acceptedCount}/{shown.participants.length} accepted
                    {shown.expires_at ? ` · open until ${new Date(shown.expires_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}
                  </span>
                )}
              </div>
              {isLive && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={shown.status !== 'AGREED' || Boolean(busy)}
                    title={shown.status !== 'AGREED' ? 'Available once every farmer has accepted' : undefined}
                    onClick={() => { setDialogError(null); setConfirmCommit(true); }}
                  >
                    <Icon name="check" className="h-4 w-4" /> Confirm plans
                  </Button>
                  <Button variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => { setDialogError(null); setConfirmCancel(true); }}>
                    Cancel round
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-2 font-heading text-lg font-bold text-ink sm:text-xl">
              {shown.outcome === 'OFFER' && t
                ? `Planning together creates ${formatInr(t.surplus_inr, 'en', true)} extra. ${t.lots_moved} of ${t.participants} lots change plan, and every farmer ends at or above their own plan.`
                : shown.abstain_reason ?? 'No offer.'}
            </p>
            {shown.outcome === 'OFFER' && t && (
              <p className="mt-1 text-sm text-ink-muted">
                Transfers between farmers add up to exactly {formatInr(t.transfers_sum_inr ?? 0)}. Shared dividend {formatInr(t.shared_dividend_inr ?? 0)} (≈ {formatInr(t.dividend_per_q_inr ?? 0)} per quintal).
              </p>
            )}
            {(shown.baseline_overbooked?.length ?? 0) > 0 && (
              <p className="mt-2 text-sm font-medium text-brick">
                Independent advice would overbook:{' '}
                {shown.baseline_overbooked!.map((o) => `${o.name} (${o.requested_q}q asked, ${o.capacity_q}q free)`).join(', ')}. The together plan respects every limit.
              </p>
            )}
          </div>

          {t && (
            <MetricStrip
              columns={5}
              items={[
                { label: 'Everyone alone', value: formatInr(t.independent_total_inr), sublabel: `${t.participants} lots · ${t.total_quantity_q}q` },
                { label: 'Planned together', value: formatInr(t.together_total_inr), tone: 'moss' },
                { label: 'Extra value', value: formatInr(t.surplus_inr, 'en', true), tone: t.surplus_inr > 0 ? 'moss' : 'default' },
                {
                  label: 'Crowding loss avoided',
                  value: formatInr(t.independent_crowding_loss_inr - t.together_crowding_loss_inr),
                  sublabel: `${formatInr(t.independent_crowding_loss_inr)} → ${formatInr(t.together_crowding_loss_inr)}`,
                  tone: 'ochre',
                },
                {
                  label: 'Solver',
                  value: shown.solver ? `${shown.solver.wall_ms} ms` : '—',
                  sublabel: shown.solver ? `${shown.solver.solver} · ${shown.solver.status}` : undefined,
                },
              ]}
            />
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Card className="xl:col-span-5" title="Market load: alone vs together" subtitle="Where today's volume lands under each approach">
              <MarketLoadBars flows={shown.market_flows} />
            </Card>
            <Card className="xl:col-span-7" title="Farmer offers" subtitle="Moved lots are highlighted. Positive transfer = topped up; negative = shares part of their gain.">
              {shown.participants.length === 0 ? (
                <p className="text-sm text-ink-muted">No participating lots.</p>
              ) : (
                <ParticipantsTable
                  rows={shown.participants}
                  canRemove={isLive}
                  busy={Boolean(busy)}
                  onRemove={(p) => { setDialogError(null); setRemoveTarget(p); }}
                />
              )}
            </Card>
          </div>

          {(shown.opted_out.length > 0 || (shown.excluded_lots?.length ?? 0) > 0) && (
            <Card title="Not in this plan" subtitle="Declined or removed lots keep their own plan — their volume still counts toward market crowding.">
              <ul className="divide-y divide-border/60 text-sm">
                {shown.opted_out.map((o) => (
                  <li key={`o-${o.lot_id}`} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      <span className="font-semibold">{o.farmer_name}</span> · {o.lot_id} · {o.quantity_q}q {o.crop}
                    </span>
                    <span className="text-ink-muted">
                      {o.status === 'DECLINED' ? 'Said no' : 'Removed'} — {o.reason}
                    </span>
                  </li>
                ))}
                {shown.excluded_lots?.map((o) => (
                  <li key={`x-${o.lot_id}`} className="flex flex-wrap justify-between gap-2 py-2 text-ink-muted">
                    <span>
                      {o.farmer_name ? `${o.farmer_name} · ` : ''}
                      {o.lot_id}
                    </span>
                    <span>Not eligible — {o.reason}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {shown.events.length > 0 && (
              <Card title="Round timeline">
                <ol className="space-y-2 text-sm">
                  {[...shown.events].reverse().map((ev, i) => (
                    <li key={`${ev.ts}-${i}`} className="flex gap-3">
                      <span className="w-16 shrink-0 text-xs tabular-nums text-ink-muted">
                        {new Date(ev.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span>
                        <span className="font-semibold">{ev.type.replace(/_/g, ' ').toLowerCase()}</span> — {ev.detail}
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>
            )}
            <Card title="Assumptions & limits" variant="muted">
              <ul className="list-disc space-y-1.5 pl-5 text-xs text-ink-muted">
                {shown.scenario && (
                  <li>
                    Scenario: crowding <b>{shown.scenario.crowding}</b> (price dips {Math.round(shown.scenario.price_dip_per_100pct_over_room * 100)}% per 100% over room, max {shown.scenario.max_price_dip_pct}%), market room ×{shown.scenario.room_scale}.
                  </li>
                )}
                {shown.allocation_rule && <li>{shown.allocation_rule}</li>}
                {shown.disclaimers.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </Card>
          </div>

          {rounds.length > 1 && !preview && (
            <Card title="Recent rounds">
              <div className="flex flex-wrap gap-2">
                {rounds.map((r) => (
                  <button
                    key={r.round_id ?? 'x'}
                    type="button"
                    onClick={() => setSelectedId(r.round_id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      shown.round_id === r.round_id ? 'border-moss bg-moss-tint text-moss' : 'border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {r.round_id} · {STATUS_META[r.status].label}
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <ConfirmationDialog
        open={confirmSend}
        onClose={() => setConfirmSend(false)}
        onConfirm={() => void sendOffers()}
        title="Send Sell Together offers?"
        message="Each participating farmer gets an offer to accept or decline. Any earlier open round is replaced. Nothing is booked until every farmer accepts and you confirm."
        details={`Crop: ${crop} · crowding: ${crowding} · market room ×${roomScale}`}
        confirmLabel="Send offers"
        loading={busy === 'send'}
        error={dialogError}
      />
      <ConfirmationDialog
        open={confirmCommit}
        onClose={() => setConfirmCommit(false)}
        onConfirm={() => void roundAction('commit')}
        title="Confirm all agreed plans?"
        message="Every lot, storage space and processor slot is checked again first. If anything changed, the plan is updated and affected farmers are asked again — nothing is half-applied."
        confirmLabel="Confirm plans"
        loading={busy === 'commit'}
        error={dialogError}
      />
      <ConfirmationDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => void roundAction('cancel')}
        title="Cancel this round?"
        message="All offers are withdrawn and every farmer keeps their own plan."
        confirmLabel="Cancel round"
        cancelLabel="Keep round"
        variant="danger"
        loading={busy === 'cancel'}
        error={dialogError}
      />
      <ConfirmationDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => void removeLot()}
        title={`Remove ${removeTarget?.lot_id ?? ''}?`}
        message={
          <div className="space-y-2">
            <p>The farmer keeps their own plan. Remaining lots are re-planned and anyone whose terms get worse must accept again.</p>
            <label className="block text-xs font-semibold text-ink" htmlFor="clearing-remove-reason">
              Reason
            </label>
            <input
              id="clearing-remove-reason"
              value={removeReason}
              maxLength={300}
              onChange={(e) => setRemoveReason(e.target.value)}
              className="w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        }
        confirmLabel="Remove lot"
        variant="warn"
        loading={busy === 'remove'}
        error={dialogError}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------

export const SellTogetherPage: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { language } = useSiteLanguage();
  if (productRole === 'farmer') return <FarmerTogetherView lang={language} />;
  if (productRole === 'aggregator' || productRole === 'operator') return <CoordinatorView />;
  return (
    <div className="sz-shell">
      <PageHeader eyebrow="Sell Together" title="Sell Together" subtitle="Farmers receive offers here; FPOs, aggregators and operators plan the wave." />
      <EmptyState
        title="Not available for this role"
        description="Sell Together offers are made to farmers and planned by FPO / aggregator or operator accounts."
      />
    </div>
  );
};
