import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Breadcrumbs,
  Button,
  CropVisual,
  Drawer,
  EmptyState,
  FreshnessGauge,
  Icon,
  ModalCloseButton,
  PageHeader,
  SkeletonCard,
  StatusPill,
  ToastBanner,
} from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { LotIntelligenceProfile } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace, friendlyStatus } from '../utils/friendlyNames';

const BASE_RSL_BY_CROP: Record<string, number> = {
  tomato: 96,
  onion: 480,
  potato: 336,
};

const ACTION_COPY: Record<string, { label: string; routeHint: string }> = {
  SELL: { label: 'Sell Fresh Today', routeHint: 'Connect directly to open buyers or mandi' },
  STORE: { label: 'Keep Cool in Storage', routeHint: 'Preserve freshness in compatible facility' },
  PROCESS: { label: 'Send to Processing / Rescue', routeHint: 'Recover value through juice, pulp or food bank' },
  TRANSPORT: { label: 'Arrange Transport', routeHint: 'Book vehicle space to destination market' },
};

export const LotIntelligencePage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, productRole, tickCount } = useShelfZeroState();

  const [overview, setOverview] = useState<LotIntelligenceProfile[]>([]);
  const [profile, setProfile] = useState<LotIntelligenceProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [techDrawerOpen, setTechDrawerOpen] = useState(false);

  // Inspection form — conservative unverified defaults until physical check completed
  const [inspGrade, setInspGrade] = useState<'A' | 'B' | 'C'>('A');
  const [inspEdible, setInspEdible] = useState(false);
  const [inspProcessing, setInspProcessing] = useState(false);
  const [inspFeed, setInspFeed] = useState(false);
  const [inspDefects, setInspDefects] = useState('');
  const [inspNotes, setInspNotes] = useState('');
  const [submittingInsp, setSubmittingInsp] = useState(false);

  const selectedLotId = routeLotId ?? overview[0]?.lot_id ?? lots[0]?.lot_id ?? '';

  const loadOverview = useCallback(async () => {
    try {
      const list = await shelfZeroApi.listLotIntelligenceOverview();
      setOverview(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load lot overview');
    }
  }, []);

  const loadDetail = useCallback(async () => {
    if (!selectedLotId) {
      setLoading(false);
      return;
    }
    try {
      const detail = await shelfZeroApi.getLotIntelligence(selectedLotId);
      setProfile(detail);
      setInspGrade(detail.grade);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load lot intelligence profile');
    } finally {
      setLoading(false);
    }
  }, [selectedLotId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, tickCount]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, tickCount]);

  const handleRecordInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSubmittingInsp(true);
    setError(null);
    setNotice(null);
    try {
      const defects = inspDefects
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rec = await shelfZeroApi.recordLotInspection(profile.lot_id, {
        grade: inspGrade,
        defects,
        edible_ok: inspEdible,
        processing_ok: inspProcessing,
        feed_ok: inspFeed,
        notes: inspNotes,
      });
      setNotice(`Recorded inspection ${rec.inspection_id} (Grade ${rec.grade}).`);
      setInspDefects('');
      setInspNotes('');
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save inspection');
    } finally {
      setSubmittingInsp(false);
    }
  };

  const telemetryHistory = profile?.environment.telemetry_history ?? [];
  const hasHistoricalSeries = telemetryHistory.length >= 2;
  const chartData = hasHistoricalSeries
    ? telemetryHistory.map((pt, idx) => ({
        step: `T-${telemetryHistory.length - idx}`,
        temp: pt.temp_c,
        rh: pt.rh_pct,
        rsl: pt.rsl_hours,
      }))
    : [];

  const baseHours = profile ? (BASE_RSL_BY_CROP[profile.crop] ?? 96) : 96;
  const effHours = profile ? Number(profile.freshness.effective_rsl_hours_estimated ?? profile.freshness.rsl_hours_estimated ?? 0) : 0;

  const plainVerdict = profile
    ? profile.freshness.risk_status === 'RED'
      ? `Sell ${friendlyCrop(profile.crop)} soon — warm ${profile.environment.temp_c.toFixed(1)}°C conditions leave ~${Math.round(effHours)}h of prime freshness.`
      : profile.freshness.risk_status === 'AMBER'
        ? `Watch freshness — cool storage or near-term dispatch will protect your price (~${Math.round(effHours)}h estimated).`
        : `${friendlyCrop(profile.crop)} is in healthy condition (~${Math.round(effHours)}h estimated fresh life at ${profile.environment.temp_c.toFixed(1)}°C).`
    : '';

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Lot Health' }]} />

      <PageHeader
        eyebrow="Batch Health & Verdict"
        title={profile ? `${friendlyCrop(profile.crop)} Freshness Check` : 'Batch Health'}
        subtitle="Clear harvest freshness score, recommended next step, and environmental status."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select lot for intelligence"
              value={selectedLotId}
              onChange={(e) => navigate(`/intelligence/${encodeURIComponent(e.target.value)}`)}
              className="min-h-[42px] rounded-[12px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs"
            >
              {(overview.length > 0 ? overview : lots).map((item) => (
                <option key={item.lot_id} value={item.lot_id}>
                  {item.lot_id} · {item.farmer_name} ({friendlyCrop(item.crop)})
                </option>
              ))}
            </select>
            {profile && (
              <>
                <button
                  type="button"
                  onClick={() => setTechDrawerOpen(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
                >
                  <Icon name="info" className="h-3.5 w-3.5" />
                  <span>Technical Details</span>
                </button>
                <Link
                  to={`/passport/${encodeURIComponent(profile.lot_id)}`}
                  className="inline-flex min-h-[42px] items-center rounded-[12px] border border-moss/30 bg-moss-tint/60 px-4 text-xs font-bold text-moss-dark hover:bg-moss hover:text-surface"
                >
                  Quality Passport →
                </Link>
              </>
            )}
          </div>
        }
      />

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {loading ? (
        <SkeletonCard rows={5} />
      ) : !profile ? (
        <EmptyState
          title="No harvest lots available"
          description="Register a harvest lot first to inspect biological freshness, inventory balances, and recommendations."
        />
      ) : (
        <>
          {/* ONE CALM EDITORIAL VERDICT STAGE */}
          <section className="overflow-hidden rounded-[24px] bg-surface shadow-sm ring-1 ring-inset ring-border/75">
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Left Visual Anchoring Column */}
              <div className="flex flex-col justify-between bg-wash/75 p-5 sm:p-6 md:col-span-4">
                <div className="relative overflow-hidden rounded-[16px]">
                  <CropVisual crop={profile.crop} size="lg" className="h-40 w-full rounded-[16px] ring-0" />
                  <div className="absolute left-3 top-3">
                    <StatusPill status={profile.freshness.risk_status} />
                  </div>
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between rounded-[10px] bg-black/55 px-3 py-1.5 text-white backdrop-blur-sm">
                    <span className="font-mono text-xs font-bold">{profile.lot_id}</span>
                    <span className="text-xs font-semibold">Grade {profile.grade}</span>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-4 border-t border-border/60 pt-4">
                  <FreshnessGauge
                    hoursLeft={effHours}
                    baseHours={baseHours}
                    riskStatus={profile.freshness.risk_status}
                    size={76}
                    label={`${Math.round(effHours)}h`}
                  />
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Modeled Freshness
                    </div>
                    <div className="sz-num text-2xl font-extrabold text-ink">
                      ~{effHours.toFixed(1)} hrs
                    </div>
                    <div className="text-xs text-ink-muted">
                      {profile.safety_eligibility.human_edible_eligible ? 'Safe for fresh market' : 'Processing / salvage only'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Human Verdict & Single Dominant CTA */}
              <div className="flex flex-col justify-between p-5 sm:p-7 md:col-span-8">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-moss-dark">
                    <span>Priority #{profile.fefo_priority.rank ?? 1}</span>
                    <span>·</span>
                    <span>{friendlyStatus(profile.safety_eligibility.safety_tier)}</span>
                  </div>
                  <h2 className="mt-2 font-heading text-2xl font-extrabold leading-snug text-ink sm:text-[26px]">
                    {plainVerdict}
                  </h2>
                  <p className="mt-2 text-sm text-ink-muted">
                    Owner: <strong className="text-ink">{profile.farmer_name}</strong> · Currently at{' '}
                    <strong className="text-ink">{friendlyPlace(profile.current_location)}</strong>
                  </p>
                </div>

                {/* Clean 3-column hairline telemetry row (zero boxes) */}
                <div className="my-6 grid grid-cols-3 divide-x divide-border/70 border-y border-border/70 py-4">
                  <div className="pr-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Available Now</div>
                    <div className="mt-0.5 sz-num text-xl font-bold text-ink sm:text-2xl">
                      {profile.inventory.available_qty_q} q
                    </div>
                  </div>
                  <div className="px-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Ambient Climate</div>
                    <div className="mt-0.5 sz-num text-xl font-bold text-ink sm:text-2xl">
                      {profile.environment.temp_c.toFixed(1)}°C
                    </div>
                    <div className="text-[11px] text-ink-muted">{profile.environment.rh_pct.toFixed(0)}% Humidity</div>
                  </div>
                  <div className="pl-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Suggested Next</div>
                    <div className="mt-0.5 font-heading text-xl font-extrabold text-moss-dark sm:text-2xl">
                      {profile.suggested_next_action.action}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2.5">
                    {profile.suggested_next_action.action === 'STORE' ? (
                      <Button variant="primary" onClick={() => navigate('/storage')}>
                        Book Cool Storage →
                      </Button>
                    ) : profile.suggested_next_action.action === 'PROCESS' ? (
                      <Button variant="warn" onClick={() => navigate('/rescue')}>
                        Open Rescue Channels →
                      </Button>
                    ) : profile.suggested_next_action.action === 'INSPECT' ? (
                      <Button variant="primary" onClick={() => setTechDrawerOpen(true)}>
                        Inspect Quality &amp; Ledger →
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        onClick={() => navigate(`/matching?lotId=${encodeURIComponent(profile.lot_id)}`)}
                      >
                        Match Verified Buyers →
                      </Button>
                    )}
                    <Button variant="secondary" onClick={() => setTechDrawerOpen(true)}>
                      Ledger &amp; Q10 Assumptions
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* LOWER 2-COLUMN QUIET STRIP: Action Options + Environment */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Feasible Actions as Clean Hairline Rows */}
            <section className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <h3 className="font-heading text-base font-bold text-ink">Available Pathways</h3>
                <span className="text-xs text-ink-muted">Choose what fits best</span>
              </div>
              <div className="divide-y divide-border/70">
                {profile.candidate_actions.map((act) => {
                  const isBest = profile.suggested_next_action.action === act.action && act.feasible;
                  const copy = ACTION_COPY[act.action] ?? { label: act.action, routeHint: act.summary };
                  return (
                    <div
                      key={act.action}
                      className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors ${
                        isBest ? 'bg-moss-tint/45' : !act.feasible ? 'opacity-55' : 'hover:bg-bg/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-sm font-bold text-ink">{copy.label}</span>
                          {isBest && <StatusPill status="GREEN" label="Suggested" />}
                          {!act.feasible && <StatusPill status="AMBER" label="Unavailable" />}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">{act.summary}</p>
                      </div>
                      {act.action === 'SELL' && act.feasible && (
                        <Button variant={isBest ? 'primary' : 'secondary'} size="sm" onClick={() => navigate(`/matching?lotId=${encodeURIComponent(profile.lot_id)}`)}>
                          Match Buyers
                        </Button>
                      )}
                      {act.action === 'STORE' && act.feasible && (
                        <Button variant={isBest ? 'primary' : 'secondary'} size="sm" onClick={() => navigate('/storage')}>
                          Find Storage
                        </Button>
                      )}
                      {act.action === 'PROCESS' && act.feasible && (
                        <Button variant="warn" size="sm" onClick={() => navigate('/rescue')}>
                          Open Rescue
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Environment Snapshot / Telemetry Chart */}
            <section className="rounded-[20px] bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75 lg:col-span-5">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-3">
                <h3 className="font-heading text-base font-bold text-ink">Climate &amp; Exposure</h3>
                <StatusPill
                  status={profile.environment.condition_origin === 'PHYSICAL_SENSOR' ? 'GREEN' : 'AMBER'}
                  label={(profile.environment.condition_origin ?? profile.epistemic_labels.telemetry).replace(/_/g, ' ')}
                />
              </div>

              <div className="mt-4 flex items-baseline gap-6">
                <div>
                  <div className="sz-num text-3xl font-extrabold text-ink">
                    {profile.environment.temp_c.toFixed(1)}°C
                  </div>
                  <div className="text-xs text-ink-muted">Temperature</div>
                </div>
                <div>
                  <div className="sz-num text-3xl font-extrabold text-moss-dark">
                    {profile.environment.rh_pct.toFixed(0)}%
                  </div>
                  <div className="text-xs text-ink-muted">Relative Humidity</div>
                </div>
              </div>

              {hasHistoricalSeries ? (
                <div className="mt-4 h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                      <XAxis dataKey="step" stroke="rgb(var(--sz-ink-muted))" tick={{ fontSize: 11 }} />
                      <YAxis
                        yAxisId="temp"
                        stroke="rgb(var(--sz-brick))"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => `${v}°C`}
                      />
                      <YAxis
                        yAxisId="rsl"
                        orientation="right"
                        stroke="rgb(var(--sz-moss))"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => `${v}h`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgb(var(--sz-surface))',
                          borderColor: 'rgb(var(--sz-border))',
                          color: 'rgb(var(--sz-ink))',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', color: 'rgb(var(--sz-ink))' }} />
                      <Line yAxisId="temp" type="monotone" dataKey="temp" stroke="rgb(var(--sz-brick))" name="Temp (°C)" strokeWidth={2} />
                      <Line yAxisId="rsl" type="monotone" dataKey="rsl" stroke="rgb(var(--sz-moss))" name="Freshness (h)" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 rounded-[12px] bg-wash px-3.5 py-2.5 text-xs text-ink-muted">
                  Current condition snapshot only ({telemetryHistory.length} reading recorded). Live time-series curve renders automatically once 2+ chamber sensor readings arrive.
                </p>
              )}

              {productRole !== 'farmer' && (
                <div className="mt-4 border-t border-border/60 pt-3">
                  <button
                    type="button"
                    onClick={() => setTechDrawerOpen(true)}
                    className="text-xs font-bold text-moss hover:underline"
                  >
                    + Record Physical Quality Inspection →
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* TECHNICAL DETAILS SLIDE-OVER DRAWER (Keeps Q10 Math, 9-Bucket Ledger, Flags & Inspections clean) */}
          <Drawer
            open={techDrawerOpen}
            onClose={() => setTechDrawerOpen(false)}
            title="Technical Inventory, Q10 & Custody Details"
            maxWidthClass="max-w-2xl"
          >
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-moss-dark">
                    Science, Ledger &amp; Audit Proof
                  </div>
                  <h2 className="font-heading text-lg font-bold text-ink">
                    {profile.lot_id} · {friendlyCrop(profile.crop)}
                  </h2>
                </div>
                <ModalCloseButton onClick={() => setTechDrawerOpen(false)} />
              </div>

              <div className="mt-4 space-y-5 text-xs">
                <div>
                  <div className="mb-1.5 font-bold uppercase tracking-wider text-ink-muted">Modeled Biological Explanation</div>
                  <p className="rounded-[12px] bg-wash p-3 text-ink">{profile.freshness.deterioration_explanation}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-ink-muted">
                    <span className="rounded-[6px] border border-border px-2 py-0.5 font-semibold">RSL: {profile.epistemic_labels.rsl_prediction}</span>
                    <span className="rounded-[6px] border border-border px-2 py-0.5 font-semibold">Telemetry: {profile.epistemic_labels.telemetry}</span>
                    <span className="rounded-[6px] border border-border px-2 py-0.5 font-semibold">Inspection: {profile.epistemic_labels.inspection}</span>
                    <span className="rounded-[6px] border border-border px-2 py-0.5 font-semibold">Excursion: {String(profile.environment.sensor_excursion)}</span>
                    <span className="rounded-[6px] border border-border px-2 py-0.5 font-semibold">Ethylene: {profile.environment.ethylene_exposure_ppm} ppm</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-bold uppercase tracking-wider text-ink-muted">9-Bucket Inventory Conservation Ledger</div>
                  <div className="grid grid-cols-3 divide-x divide-y divide-border/70 overflow-hidden rounded-[12px] border border-border/75 bg-bg/40">
                    {[
                      ['Harvested', profile.inventory.harvested_qty_q],
                      ['Available', profile.inventory.available_qty_q],
                      ['Reserved', profile.inventory.reserved_qty_q],
                      ['Allocated', profile.inventory.allocated_qty_q],
                      ['Dispatched', profile.inventory.dispatched_qty_q],
                      ['Comm. Sold', profile.inventory.sold_qty_q],
                      ['Rescued', profile.inventory.rescued_qty_q ?? 0],
                      ['Spoilage', profile.inventory.spoilage_loss_q],
                      ['Returned', profile.inventory.returned_qty_q],
                    ].map(([lbl, val]) => (
                      <div key={String(lbl)} className="p-2.5">
                        <div className="text-[11px] text-ink-muted">{lbl}</div>
                        <div className="font-mono text-sm font-bold text-ink tabular-nums">{Number(val)} q</div>
                      </div>
                    ))}
                  </div>
                </div>

                {productRole !== 'farmer' && (
                  <div className="rounded-[14px] border border-border/80 bg-bg/40 p-4">
                    <div className="mb-2.5 font-heading text-sm font-bold text-ink">Log Quality Inspection</div>
                    <form onSubmit={(e) => void handleRecordInspection(e)} className="space-y-3">
                      <label className="block">
                        <span className="text-xs font-semibold text-ink-muted">Verified Grade</span>
                        <select
                          value={inspGrade}
                          onChange={(e) => {
                            const g = e.target.value as 'A' | 'B' | 'C';
                            setInspGrade(g);
                            if (g === 'C') setInspEdible(false);
                          }}
                          className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                        >
                          <option value="A">Grade A</option>
                          <option value="B">Grade B</option>
                          <option value="C">Grade C</option>
                        </select>
                      </label>
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 font-semibold text-ink">
                          <input type="checkbox" checked={inspEdible} onChange={(e) => setInspEdible(e.target.checked)} />
                          <span>Suitable for Human Consumption</span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-ink">
                          <input type="checkbox" checked={inspProcessing} onChange={(e) => setInspProcessing(e.target.checked)} />
                          <span>Suitable for Commercial Processing</span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-ink">
                          <input type="checkbox" checked={inspFeed} onChange={(e) => setInspFeed(e.target.checked)} />
                          <span>Suitable for Animal Feed</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        placeholder="Visible defects (comma separated)"
                        value={inspDefects}
                        onChange={(e) => setInspDefects(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                      <input
                        type="text"
                        placeholder="Inspection notes"
                        value={inspNotes}
                        onChange={(e) => setInspNotes(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                      <Button type="submit" variant="primary" size="sm" disabled={submittingInsp}>
                        Save Inspection Record
                      </Button>
                    </form>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 font-bold uppercase tracking-wider text-ink-muted">
                    Custody &amp; Decision Log ({profile.decision_history.length + profile.inspections.length})
                  </div>
                  <div className="divide-y divide-border/60 rounded-[12px] border border-border/75 bg-bg/30">
                    {profile.inspections.map((i) => (
                      <div key={i.inspection_id} className="px-3 py-2">
                        <strong className="text-moss-dark">INSP Grade {i.grade}</strong> · Edible:{String(i.edible_ok)} · Processing:{String(i.processing_ok)}
                        {i.notes && ` — ${i.notes}`} · <span className="text-ink-muted">{friendlyDateTime(i.created_at)}</span>
                      </div>
                    ))}
                    {profile.decision_history.map((d, idx) => (
                      <div key={`${d.ts}-${idx}`} className="px-3 py-2">
                        <span className="mr-2 font-mono font-bold text-ink">{d.source}</span>
                        <span className="text-ink">{d.summary}</span>
                        <span className="ml-2 text-ink-muted">{friendlyDateTime(d.ts)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Drawer>
        </>
      )}
    </div>
  );
};
