import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import {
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
      <PageHeader />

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
                <div key={o.lot_id} className="rounded-lg border border-border bg-bg/60 p-4 text-sm text-ink">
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
  PREVIEW: { label: 'Only a look. Nothing is sent.', tone: 'info' },
  PENDING_ACCEPTANCE: { label: 'Waiting for farmers', tone: 'warning' },
  AGREED: { label: 'Everyone said yes', tone: 'success' },
  COMMITTED: { label: 'Plans confirmed', tone: 'success' },
  ABSTAINED: { label: 'No offer this time', tone: 'neutral' },
  EXPIRED: { label: 'Old', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  SUPERSEDED: { label: 'A newer plan took its place', tone: 'neutral' },
};

const RESPONSE_META: Record<string, { label: string; tone: BadgeTone }> = {
  PREVIEW: { label: 'Only a look', tone: 'info' },
  PENDING: { label: 'Waiting for the farmer', tone: 'warning' },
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
  { value: '0.5', label: 'Half, the mandi is crowded' },
  { value: '1', label: 'Normal' },
  { value: '1.5', label: '1.5×' },
  { value: '2', label: 'Double, the mandi has space' },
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
  if (rows.length === 0) return <p className="text-sm text-ink-muted">No one sells at a mandi in this plan.</p>;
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
              <span className="text-xs text-ink-muted">space we assume {f.room_q}q</span>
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
                      title={`Space for ${f.room_q} quintal`}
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
        The black line is how much the mandi can take at a good price. Red means too much arrives and the price falls.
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
        <tr className="border-b border-border text-xs text-ink-muted">
          <th className="py-2 pr-3">Farmer and crop</th>
          <th className="py-2 pr-3">Selling alone</th>
          <th className="py-2 pr-3">Selling together</th>
          <th className="py-2 pr-3 text-right">Shared amount</th>
          <th className="py-2 pr-3 text-right">Farmer gets</th>
          <th className="py-2 pr-3 text-right">Extra</th>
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
                    <span className="text-brick"> (crowd loss −{formatInr(p.independent.crowding_loss_inr)})</span>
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
                {p.terms_changed && <div className="mt-1 text-xs font-semibold text-ochre">The offer changed</div>}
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
  const { tickCount, refreshState } = useShelfZeroState();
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
  const [removeReason, setRemoveReason] = useState('The farmer did not pick up the phone');
  const [dialogError, setDialogError] = useState<string | null>(null);

  const loadRounds = useCallback(async () => {
    try {
      const list = await shelfZeroApi.listClearingRounds(10);
      setRounds(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the plans. Try again.');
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
      setError(e instanceof Error ? e.message : 'Could not make the plan. Try again.');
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
          : `Offers sent for ${rnd.participants.length} crops. Nothing happens until each farmer says yes.`,
      );
      await loadRounds();
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Could not send the offers. Try again.');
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
      setNotice(kind === 'commit' ? `Done. ${rnd.participants.length} plans are confirmed.` : 'Cancelled. Everyone keeps their own plan.');
      setConfirmCommit(false);
      setConfirmCancel(false);
      await Promise.all([loadRounds(), kind === 'commit' ? refreshState() : Promise.resolve()]);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'That did not work. Try again.');
      await loadRounds();
    } finally {
      setBusy(null);
    }
  };

  const removeLot = async () => {
    if (!shown?.round_id || !removeTarget) return;
    if (removeReason.trim().length < 3) {
      setDialogError('Write a short reason.');
      return;
    }
    setBusy('remove');
    setDialogError(null);
    try {
      const rnd = await shelfZeroApi.removeClearingLot(shown.round_id, { lot_id: removeTarget.lot_id, reason: removeReason.trim() });
      setNotice(
        rnd.status === 'ABSTAINED'
          ? 'Removed. Selling together no longer pays more, so everyone keeps their own plan.'
          : `Removed and planned again. ${rnd.reconsent_needed ?? 0} farmers must answer again.`,
      );
      setRemoveTarget(null);
      await loadRounds();
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Could not remove it. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const t = shown?.totals ?? null;
  const meta = shown ? STATUS_META[shown.status] : null;
  const acceptedCount = shown?.participants.filter((p) => p.response === 'ACCEPTED' || p.response === 'COMMITTED').length ?? 0;

  return (
    <div className="sz-shell">
      <PageHeader
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => { setError(null); void loadRounds(); }} />}
      {notice && <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* Controls */}
      <Card title="1. Make a plan" subtitle="These are guesses about the mandi. You can change them.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <Select label="Crop" value={crop} onChange={(e) => setCrop(e.target.value)} options={CROP_OPTIONS} />
          </div>
          <div className="md:col-span-5">
            <div className="mb-1.5 text-sm font-semibold text-ink">How much a crowd lowers the price</div>
            <SegmentedControl<ClearingCrowding>
              ariaLabel="How much a crowd lowers the price"
              options={CROWDING_OPTIONS}
              value={crowding}
              onChange={setCrowding}
            />
          </div>
          <div className="md:col-span-4">
            <Select label="Space in the mandi" value={roomScale} onChange={(e) => setRoomScale(e.target.value)} options={ROOM_OPTIONS} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => void runPreview()} loading={busy === 'preview'} disabled={Boolean(busy)}>
            <Icon name="eye" className="h-4 w-4" /> See the plan
          </Button>
          <Button variant="primary" onClick={() => { setDialogError(null); setConfirmSend(true); }} disabled={Boolean(busy)}>
            <Icon name="send" className="h-4 w-4" /> 2. Send it to farmers
          </Button>
          {preview && (
            <Button variant="ghost" onClick={() => setPreview(null)} disabled={Boolean(busy)}>
              Close
            </Button>
          )}
        </div>
      </Card>

      {loadingRounds && !shown && <SkeletonCard rows={4} />}
      {!loadingRounds && !shown && (
        <EmptyState
          title="No plan yet"
          description={"Press \"See the plan\". It shows where each crop should go so the price does not fall. Nothing is sent yet."}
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
                    {acceptedCount}/{shown.participants.length} said yes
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
                    title={shown.status !== 'AGREED' ? 'You can press this when every farmer has said yes' : undefined}
                    onClick={() => { setDialogError(null); setConfirmCommit(true); }}
                  >
                    <Icon name="check" className="h-4 w-4" /> 3. Confirm for everyone
                  </Button>
                  <Button variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => { setDialogError(null); setConfirmCancel(true); }}>
                    Cancel this plan
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-2 font-heading text-lg font-bold text-ink sm:text-xl">
              {shown.outcome === 'OFFER' && t
                ? `Together the farmers get ${formatInr(t.surplus_inr, 'en', true)} more. ${t.lots_moved} of ${t.participants} crops go somewhere else, and no farmer gets less than alone.`
                : shown.abstain_reason ?? 'No offer this time.'}
            </p>
            {shown.outcome === 'OFFER' && t && (
              <p className="mt-1 text-sm text-ink-muted">
                What some farmers share, others receive. It adds up to {formatInr(t.transfers_sum_inr ?? 0)}. Extra shared by all: {formatInr(t.shared_dividend_inr ?? 0)} (≈ {formatInr(t.dividend_per_q_inr ?? 0)} per quintal).
              </p>
            )}
            {(shown.baseline_overbooked?.length ?? 0) > 0 && (
              <p className="mt-2 text-sm font-medium text-brick">
                If everyone went alone, this would be too full:{' '}
                {shown.baseline_overbooked!.map((o) => `${o.name} (${o.requested_q}q asked, ${o.capacity_q}q free)`).join(', ')}. The plan together fits everywhere.
              </p>
            )}
          </div>

          {t && (
            <MetricStrip
              columns={5}
              items={[
                { label: 'Everyone sells alone', value: formatInr(t.independent_total_inr), sublabel: `${t.participants} lots · ${t.total_quantity_q}q` },
                { label: 'Everyone sells together', value: formatInr(t.together_total_inr), tone: 'moss' },
                { label: 'Extra money', value: formatInr(t.surplus_inr, 'en', true), tone: t.surplus_inr > 0 ? 'moss' : 'default' },
                {
                  label: 'Saved by not crowding',
                  value: formatInr(t.independent_crowding_loss_inr - t.together_crowding_loss_inr),
                  sublabel: `${formatInr(t.independent_crowding_loss_inr)} → ${formatInr(t.together_crowding_loss_inr)}`,
                  tone: 'ochre',
                },
                {
                  label: 'Worked out by',
                  value: shown.solver ? `${shown.solver.wall_ms} ms` : '—',
                  sublabel: shown.solver ? `${shown.solver.solver} · ${shown.solver.status}` : undefined,
                },
              ]}
            />
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Card className="xl:col-span-5" title="How full each mandi gets" subtitle="Selling alone, and selling together">
              <MarketLoadBars flows={shown.market_flows} />
            </Card>
            <Card className="xl:col-span-7" title="Offer for each farmer" subtitle="Marked crops go somewhere new. Plus means the farmer receives a share, minus means they give a part of their extra.">
              {shown.participants.length === 0 ? (
                <p className="text-sm text-ink-muted">No crops in this plan.</p>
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
            <Card title="Not in this plan" subtitle="These farmers sell on their own. Their crop still fills the mandi.">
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
                    <span>Cannot join: {o.reason}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {shown.events.length > 0 && (
              <Card title="What happened">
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
            <Card title="What we guessed" variant="muted">
              <ul className="list-disc space-y-1.5 pl-5 text-xs text-ink-muted">
                {shown.scenario && (
                  <li>
                    Effect of a crowd: <b>{shown.scenario.crowding}</b> (price dips {Math.round(shown.scenario.price_dip_per_100pct_over_room * 100)}% per 100% over room, max {shown.scenario.max_price_dip_pct}%), market room ×{shown.scenario.room_scale}.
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
            <Card title="Earlier plans">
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
        title="Send these offers?"
        message="Each farmer can say yes or no. Nothing is booked until all say yes and you confirm. An older open plan is closed."
        details={`Crop: ${crop} · crowding: ${crowding} · market room ×${roomScale}`}
        confirmLabel="Yes, send them"
        loading={busy === 'send'}
        error={dialogError}
      />
      <ConfirmationDialog
        open={confirmCommit}
        onClose={() => setConfirmCommit(false)}
        onConfirm={() => void roundAction('commit')}
        title="Confirm for everyone?"
        message="We check every crop and place once more. If something changed, we ask those farmers again."
        confirmLabel="3. Confirm for everyone"
        loading={busy === 'commit'}
        error={dialogError}
      />
      <ConfirmationDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => void roundAction('cancel')}
        title="Cancel this plan?"
        message="All offers are taken back. Every farmer keeps their own plan."
        confirmLabel="Cancel this plan"
        cancelLabel="Keep it"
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
            <p>This farmer keeps their own plan. We plan again for the others, and anyone who would get less is asked again.</p>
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
        confirmLabel="Remove"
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
      <PageHeader />
      <EmptyState
        title="This page is for farmers and farmer companies"
        description="A farmer company makes the plan and each farmer says yes or no."
      />
    </div>
  );
};
