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
import { Breadcrumbs, Button, Card, CropVisual, EmptyState, PageHeader, SkeletonCard, StatusPill, ToastBanner } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { LotIntelligenceProfile } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace, friendlyStatus } from '../utils/friendlyNames';

export const LotIntelligencePage: React.FC = () => {
  const { lotId: routeLotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const { lots, productRole, tickCount } = useShelfZeroState();

  const [overview, setOverview] = useState<LotIntelligenceProfile[]>([]);
  const [profile, setProfile] = useState<LotIntelligenceProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Lot Intelligence' }]} />
      <PageHeader
        eyebrow="Biological Freshness & Priority"
        title="Lot Intelligence"
        subtitle="See current freshness health, spoilage urgency, and recommended next steps before technical ledger breakdowns."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select lot for intelligence"
              value={selectedLotId}
              onChange={(e) => navigate(`/intelligence/${encodeURIComponent(e.target.value)}`)}
              className="min-h-[40px] rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs"
            >
              {(overview.length > 0 ? overview : lots).map((item) => (
                <option key={item.lot_id} value={item.lot_id}>
                  {item.lot_id} · {item.farmer_name} ({friendlyCrop(item.crop)})
                </option>
              ))}
            </select>
            {profile && (
              <Link
                to={`/passport/${encodeURIComponent(profile.lot_id)}`}
                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-surface px-4 text-sm font-semibold text-moss hover:border-moss hover:bg-moss-tint/40"
              >
                Open Quality Passport →
              </Link>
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
          {/* Human Story Summary Hero */}
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-4">
              <div className="flex items-start gap-3.5">
                <CropVisual crop={profile.crop} size="md" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-xl font-bold text-ink">
                      {friendlyCrop(profile.crop)} · {profile.inventory.available_qty_q}q Available
                    </h2>
                    <StatusPill status={profile.freshness.risk_status} />
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">
                    {profile.lot_id} ({profile.variety}, Grade {profile.grade}) · Farmer: <strong className="text-ink">{profile.farmer_name}</strong> · At {friendlyPlace(profile.current_location)}
                  </p>
                </div>
              </div>
              <div className="rounded-[12px] border border-moss/35 bg-moss-tint/60 px-4 py-2.5 text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-moss-dark">Suggested Next Step</div>
                <div className="font-heading text-base font-extrabold text-ink">{profile.suggested_next_action.action}</div>
              </div>
            </div>

            {/* Freshness & Food Safety Plain Takeaway */}
            <div className="mt-4 rounded-[12px] border border-border/75 bg-bg/60 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-ink">Freshness &amp; Quality Takeaway</span>
                <span className="rounded-[6px] border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                  Priority #{profile.fefo_priority.rank ?? '-'} ({profile.fefo_priority.priority_label})
                </span>
              </div>
              <p className="mt-1.5 text-ink">{profile.freshness.deterioration_explanation}</p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-muted">
                <span>Food Safety: <strong className="text-ink">{friendlyStatus(profile.safety_eligibility.safety_tier)}</strong></span>
                <span>Human Edible: <strong>{profile.safety_eligibility.human_edible_eligible ? 'Yes' : 'No'}</strong></span>
                <span>Processing Eligible: <strong>{profile.safety_eligibility.processing_eligible ? 'Yes' : 'No'}</strong></span>
              </div>
            </div>

            {/* Progressive Disclosure: Technical Inventory & Q10 Epistemic Model */}
            <details className="mt-4 rounded-[12px] border border-border/70 bg-bg/40 p-3.5 text-xs">
              <summary className="cursor-pointer font-semibold text-moss hover:text-moss-dark">
                Technical Inventory Ledger &amp; Modeled Q10 Assumptions
              </summary>
              <div className="mt-3 grid grid-cols-2 divide-y divide-border/60 rounded-[10px] border border-border/70 bg-surface sm:grid-cols-3 lg:grid-cols-9 lg:divide-x lg:divide-y-0">
                {[
                  ['Harvested', profile.inventory.harvested_qty_q, 'text-ink'],
                  ['Available', profile.inventory.available_qty_q, 'text-moss'],
                  ['Reserved', profile.inventory.reserved_qty_q, 'text-ochre'],
                  ['Allocated', profile.inventory.allocated_qty_q, 'text-soil'],
                  ['Dispatched', profile.inventory.dispatched_qty_q, 'text-soil'],
                  ['Comm. Sold', profile.inventory.sold_qty_q, 'text-moss'],
                  ['Rescued', profile.inventory.rescued_qty_q ?? 0, 'text-moss'],
                  ['Spoilage', profile.inventory.spoilage_loss_q, 'text-brick'],
                  ['Returned Flow', profile.inventory.returned_qty_q, 'text-ink-muted'],
                ].map(([lbl, val, cls]) => (
                  <div key={String(lbl)} className="p-2.5">
                    <div className="text-[11px] text-ink-muted">{lbl}</div>
                    <div className={`mt-0.5 tabular-nums text-base font-bold ${cls}`}>{Number(val)} q</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-ink-muted">
                <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 font-semibold">RSL: MODELED Q10 ({profile.epistemic_labels.rsl_prediction})</span>
                <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 font-semibold">Telemetry: {profile.epistemic_labels.telemetry}</span>
                <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 font-semibold">Inspection: {profile.epistemic_labels.inspection}</span>
              </div>
            </details>
          </Card>

          {/* Actions + Environment Telemetry Chart */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <h3 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Recommended &amp; Feasible Next Actions
              </h3>
              <div className="space-y-2.5">
                {profile.candidate_actions.map((act) => {
                  const isBest = profile.suggested_next_action.action === act.action && act.feasible;
                  return (
                    <div
                      key={act.action}
                      className={`rounded-[12px] border p-3 text-sm ${
                        isBest ? 'border-moss bg-moss-tint' : act.feasible ? 'border-border bg-bg' : 'border-border bg-surface opacity-60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-heading font-bold text-ink">{act.action}</span>
                        <div className="flex items-center gap-2">
                          {isBest && <StatusPill status="GREEN" label="Suggested Next" />}
                          {!act.feasible && <StatusPill status="AMBER" label="Unavailable / Blocked" />}
                          {act.action === 'SELL' && act.feasible && (
                            <Button variant="secondary" onClick={() => navigate(`/matching?lotId=${encodeURIComponent(profile.lot_id)}`)}>
                              Match Buyers
                            </Button>
                          )}
                          {act.action === 'STORE' && act.feasible && (
                            <Button variant="secondary" onClick={() => navigate('/storage')}>
                              Find Storage
                            </Button>
                          )}
                          {act.action === 'PROCESS' && act.feasible && (
                            <Button variant="warn" onClick={() => navigate('/rescue')}>
                              Open Rescue
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{act.summary}</p>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="lg:col-span-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                <h3 className="font-heading text-lg font-semibold text-soil">
                  Environmental Conditions ({profile.environment.temp_c.toFixed(1)}°C · {profile.environment.rh_pct.toFixed(0)}% RH)
                </h3>
                <StatusPill
                  status={profile.environment.condition_origin === 'PHYSICAL_SENSOR' ? 'GREEN' : 'AMBER'}
                  label={(profile.environment.condition_origin ?? profile.epistemic_labels.telemetry).replace(/_/g, ' ')}
                />
              </div>

              <div className="mb-3 grid grid-cols-3 gap-2 rounded-[10px] border border-border/75 bg-bg p-3 text-xs">
                <div>
                  <div className="text-ink-muted">Current Temp / RH</div>
                  <div className="font-bold text-ink tabular-nums">
                    {profile.environment.temp_c.toFixed(1)}°C · {profile.environment.rh_pct.toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Ethylene / Door</div>
                  <div className="font-bold text-ink tabular-nums">
                    {profile.environment.ethylene_exposure_ppm} ppm · {profile.environment.door_open_sec}s
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">History Points</div>
                  <div className="font-bold text-ink tabular-nums">{telemetryHistory.length}</div>
                </div>
              </div>

              {hasHistoricalSeries ? (
                <div className="h-56 w-full">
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
                      <Legend wrapperStyle={{ fontSize: '12px', color: 'rgb(var(--sz-ink))' }} />
                      <Line yAxisId="temp" type="monotone" dataKey="temp" stroke="rgb(var(--sz-brick))" name="Temp (°C)" strokeWidth={2} />
                      <Line yAxisId="rsl" type="monotone" dataKey="rh" stroke="rgb(var(--sz-ochre))" name="RH (%)" strokeWidth={1.5} dot={false} />
                      <Line yAxisId="rsl" type="monotone" dataKey="rsl" stroke="rgb(var(--sz-moss))" name="Modeled RSL (h)" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-[12px] border border-border bg-bg/60 p-4 text-xs text-ink-muted">
                  <strong>Historical environmental telemetry unavailable:</strong> Only current snapshot conditions exist for this lot ({telemetryHistory.length} logged history point{telemetryHistory.length === 1 ? '' : 's'}). ShelfZero does not fabricate intermediate time-series points.
                </div>
              )}
              <div className="mt-2 text-xs text-ink-muted">
                Source: {profile.epistemic_labels.telemetry} · Excursion Flag: {String(profile.environment.sensor_excursion)}
              </div>
            </Card>
          </div>

          {/* Physical Inspection Log + Decision & Movement History */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {productRole !== 'farmer' && (
              <Card className="lg:col-span-5">
                <h3 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                  Log Quality &amp; Food Safety Inspection
                </h3>
                <form onSubmit={(e) => void handleRecordInspection(e)} className="space-y-3 text-sm">
                  <label className="block">
                    <span className="text-xs font-semibold text-soil">Verified Grade</span>
                    <select
                      value={inspGrade}
                      onChange={(e) => {
                        const g = e.target.value as 'A' | 'B' | 'C';
                        setInspGrade(g);
                        if (g === 'C') setInspEdible(false);
                      }}
                      className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
                    >
                      <option value="A">Grade A</option>
                      <option value="B">Grade B</option>
                      <option value="C">Grade C</option>
                    </select>
                  </label>

                  <div className="space-y-1.5 rounded-[12px] border border-border bg-bg p-3 text-xs">
                    <label className="flex items-center gap-2 font-semibold text-ink">
                      <input type="checkbox" checked={inspEdible} onChange={(e) => setInspEdible(e.target.checked)} />
                      <span>Suitable for Human Consumption (Fresh Retail / Food Bank)</span>
                    </label>
                    <label className="flex items-center gap-2 font-semibold text-ink">
                      <input type="checkbox" checked={inspProcessing} onChange={(e) => setInspProcessing(e.target.checked)} />
                      <span>Suitable for Commercial Processing (Pulp / Dehydration)</span>
                    </label>
                    <label className="flex items-center gap-2 font-semibold text-ink">
                      <input type="checkbox" checked={inspFeed} onChange={(e) => setInspFeed(e.target.checked)} />
                      <span>Suitable for Animal Feed (if rejected from food)</span>
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-xs font-semibold text-soil">Visible Defects (comma separated)</span>
                    <input
                      type="text"
                      placeholder="e.g., surface bruising, soft skin"
                      value={inspDefects}
                      onChange={(e) => setInspDefects(e.target.value)}
                      className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-soil">Inspection Notes</span>
                    <input
                      type="text"
                      placeholder="Optional physical inspection findings"
                      value={inspNotes}
                      onChange={(e) => setInspNotes(e.target.value)}
                      className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
                    />
                  </label>
                  <Button type="submit" variant="primary" disabled={submittingInsp}>
                    Save Inspection Record
                  </Button>
                </form>
              </Card>
            )}

            <Card className={productRole === 'farmer' ? 'lg:col-span-12' : 'lg:col-span-7'}>
              <h3 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Decision, Custody &amp; Inspection History ({profile.decision_history.length + profile.inspections.length})
              </h3>
              <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
                {profile.inspections.map((i) => (
                  <div key={i.inspection_id} className="rounded-[10px] border border-moss/40 bg-moss-tint px-3 py-2">
                    <strong>INSP Grade {i.grade}</strong> · Edible:{String(i.edible_ok)} · Processing:{String(i.processing_ok)} · Feed:{String(i.feed_ok)}
                    {i.notes && ` — ${i.notes}`} · <span className="text-ink-muted">{friendlyDateTime(i.created_at)}</span>
                  </div>
                ))}
                {profile.decision_history.map((d, idx) => (
                  <div key={`${d.ts}-${idx}`} className="rounded-[10px] border border-border bg-bg px-3 py-2">
                    <span className="mr-2 rounded-full bg-soil-tint px-2 py-0.5 font-semibold text-soil">{d.source}</span>
                    <span className="text-ink">{d.summary}</span>
                    <span className="ml-2 text-ink-muted">{friendlyDateTime(d.ts)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
