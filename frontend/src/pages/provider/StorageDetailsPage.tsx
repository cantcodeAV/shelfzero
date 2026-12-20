import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Button,
  Card,
  CropVisual,
  ErrorState,
  Icon,
  Input,
  PageHeader,
  Select,
  StatusBadge,
  StatusPill,
  ToastBanner,
} from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { readingModeText, storageTierText, unitText } from '../../lib/providerWords';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { ChamberHealthResponse, StorageCropSetting } from '../../types/shelfzero';

const CROP_BIO_RULES: Record<string, L3> = {
  tomato: l3(
    'Keep at 10°C or warmer. Keep away from ripe fruit gas.',
    '१०°C किंवा त्याहून उबदार ठेवा.',
    '10°C या उससे हल्का गर्म रखें।',
  ),
  onion: l3(
    'Keep dry (60–75% humidity). Keep away from strong smells.',
    'कोरडे ठेवा (६०–७५% ओलावा).',
    'सूखा रखें (60–75% नमी)।',
  ),
  potato: l3(
    'Cool and airy room (8–14°C). Keep away from tomatoes.',
    'थंड आणि हवेशीर खोली (८–१४°C).',
    'ठंडा और हवादार कमरा (8–14°C)।',
  ),
};

export const StorageDetailsPage: React.FC = () => {
  const t = useWords();
  const { w, crop, weight, num } = t;
  const { authSession, hubs, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const activeHubId =
    authSession?.role === 'storage' && authSession?.org_id ? authSession.org_id : providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const isLockedOrg = Boolean(authSession?.role === 'storage' && authSession?.org_id);
  const [settings, setSettings] = useState<StorageCropSetting[]>([]);
  const [dirtyHubId, setDirtyHubId] = useState<string | null>(null);
  const [selectedChamberId, setSelectedChamberId] = useState<string>('');
  const [chamberHealth, setChamberHealth] = useState<ChamberHealthResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isDirty = Boolean(hub && dirtyHubId === hub.hub_id);

  const loadSettings = useCallback(
    async (force = false) => {
      if (!hub) return;
      if (!force && dirtyHubId === hub.hub_id) return;
      try {
        const data = await shelfZeroApi.getHubSettings(hub.hub_id);
        setSettings(data);
        if (force) setDirtyHubId(null);
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : w(l3('Could not load your rates.', 'दर उघडले नाहीत.', 'दाम नहीं खुल सके।')),
        );
      }
    },
    [hub, dirtyHubId, w],
  );

  useEffect(() => {
    void loadSettings(false);
  }, [loadSettings, tickCount]);

  const activeChamberId =
    (hub && hub.chambers.some((c) => c.chamber_id === selectedChamberId)
      ? selectedChamberId
      : hub?.chambers[0]?.chamber_id) ?? '';

  useEffect(() => {
    if (!activeChamberId) {
      setChamberHealth(null);
      return;
    }
    let cancelled = false;
    shelfZeroApi
      .getChamberHealth(activeChamberId)
      .then((res) => {
        if (!cancelled) setChamberHealth(res);
      })
      .catch(() => {
        if (!cancelled) setChamberHealth(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChamberId, tickCount]);

  if (!hub) return null;

  const totalCapacity = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);
  const totalOccupied = hub.chambers.reduce((s, c) => s + c.occupied_q, 0);
  const totalReserved = hub.chambers.reduce((s, c) => s + (c.reserved_q ?? 0), 0);
  const totalFree = Math.max(
    0,
    Number((totalCapacity - totalOccupied - totalReserved).toFixed(1)),
  );
  const avgTemp = hub.chambers.length
    ? (hub.chambers.reduce((s, c) => s + c.temp_c, 0) / hub.chambers.length).toFixed(1)
    : '14.0';
  const avgRh = hub.chambers.length
    ? Math.round(hub.chambers.reduce((s, c) => s + c.rh_pct, 0) / hub.chambers.length)
    : 85;
  const occPct = Math.round((totalOccupied / Math.max(1, totalCapacity)) * 100);
  const resPct = Math.round((totalReserved / Math.max(1, totalCapacity)) * 100);

  const handleToggle = (cropName: string) => {
    setDirtyHubId(hub.hub_id);
    setSettings((prev) =>
      prev.map((s) => (s.crop === cropName ? { ...s, accepted: !s.accepted } : s)),
    );
  };

  const handlePriceChange = (cropName: string, val: string) => {
    const numVal = Number(val);
    setDirtyHubId(hub.hub_id);
    setSettings((prev) =>
      prev.map((s) =>
        s.crop === cropName ? { ...s, price_inr_per_q: Number.isNaN(numVal) ? 0 : numVal } : s,
      ),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.updateHubSettings(hub.hub_id, settings);
      setSettings(updated);
      setDirtyHubId(null);
      setNotice(w(l3('Your rates and crops are saved.', 'तुमचे दर जतन झाले.', 'आपके दाम सहेजे गए।')));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not save rates.', 'दर जतन झाले नाहीत.', 'दाम सहेजे नहीं जा सके।')),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        title={w(l3('My rooms', 'माझ्या खोल्या', 'मेरे कमरे'))}
        subtitle={w(
          l3(
            'Check free space, room temperature, and set your rates for each crop.',
            'मोकळी जागा, तापमान आणि प्रत्येक पिकाचा दर पहा किंवा बदला.',
            'खाली जगह, तापमान और हर फसल के दाम देखें या बदलें।',
          ),
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/store/bookings"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-moss hover:text-moss"
            >
              <span>{w(l3('Bookings', 'बुकिंग', 'बुकिंग'))}</span>
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
                <span>
                  {hub.name} ({hub.block})
                </span>
                {isDirty && (
                  <StatusBadge tone="warning" label={w(l3('Unsaved', 'अजून जतन नाही', 'सहेजा नहीं गया'))} />
                )}
              </span>
            ) : (
              <Select
                aria-label={w(l3('Viewing as storage hub', 'शीतगृह निवडा', 'गोदाम चुनें'))}
                value={hub.hub_id}
                onChange={(e) => {
                  setDirtyHubId(null);
                  setProviderId('hubId', e.target.value);
                }}
                wrapperClassName="min-w-[230px]"
                options={hubs.map((h) => ({ value: h.hub_id, label: `${h.name} (${h.block})` }))}
              />
            )}
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadSettings(true)} />}
      {notice && <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* Facility Editorial Banner + Room Cards */}
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden bg-moss-dark px-6 py-5 text-white">
          <img
            src="/images/cold-storage-hub.jpg"
            alt="Cold storage facility with produce crates"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-50 sm:w-2/3"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F4227] via-[#0F4227]/92 to-[#0F4227]/25" />
          <div className="relative z-10">
            <div className="text-xs font-bold text-marigold">
              {w(l3('Cold-Chain Facility', 'शीतगृह केंद्र', 'कोल्ड-चेन केंद्र'))}
            </div>
            <h2 className="mt-0.5 text-xl font-bold sm:text-2xl">{hub.name}</h2>
            <p className="mt-0.5 text-xs text-white/85">
              {hub.block} · {num(avgTemp)}°C · {w(l3('{rh}% moisture', '{rh}% ओलावा', '{rh}% नमी'), { rh: num(avgRh) })}
            </p>
          </div>
          <span className="relative z-10 rounded-full border border-white/25 bg-black/20 px-3 py-1 text-xs font-semibold text-white">
            {w(l3('Estimated reading', 'अंदाजित तापमान नोंद', 'अनुमानित तापमान'))}
          </span>
        </div>
        <div className="p-5 sm:p-6">

        {/* Capacity Summary Bar */}
        <div className="mt-4 rounded-lg bg-wash p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-4">
              <div>
                <span className="sz-num text-3xl font-extrabold text-moss">{weight(totalFree)}</span>{' '}
                <span className="text-sm font-semibold text-ink-muted">
                  {w(l3('free of {total}', 'मोकळे (एकूण {total})', 'खाली (कुल {total})'), { total: weight(totalCapacity) })}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-ink-muted tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-moss" />
                  {w(l3('Stored', 'साठवलेले', 'रखा हुआ'))} <strong className="text-ink">{weight(totalOccupied)}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-ochre" />
                  {w(l3('Held', 'राखून ठेवलेले', 'रोका हुआ'))} <strong className="text-ochre">{weight(totalReserved)}</strong>
                </span>
              </div>
            </div>
            <span className="rounded-full bg-surface px-3 py-1 font-mono text-xs font-bold text-ink shadow-xs tabular-nums">
              {w(l3('{pct}% used', '{pct}% भरले', '{pct}% भरा'), { pct: num(Math.min(100, occPct + resPct)) })}
            </span>
          </div>
          <div className="mt-3 flex h-3.5 w-full overflow-hidden rounded-full bg-surface ring-1 ring-inset ring-border/70">
            <div className="h-full bg-moss transition-all duration-500" style={{ width: `${occPct}%` }} />
            <div className="h-full bg-ochre transition-all duration-500" style={{ width: `${resPct}%` }} />
          </div>
        </div>

        {/* Rooms Grid */}
        <div className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">
              {w(l3('Your rooms ({n})', 'तुमच्या खोल्या ({n})', 'आपके कमरे ({n})'), { n: num(hub.chambers.length) })}
            </h3>
            <span className="text-xs text-ink-muted">
              {w(l3('Tap a room to see its temperature log below', 'नोंद पाहण्यासाठी खोलीवर दाबा', 'रिकॉर्ड देखने के लिए कमरे पर दबाएँ'))}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {hub.chambers.map((ch) => {
              const reserved = Number(ch.reserved_q ?? 0);
              const occ = Number(ch.occupied_q ?? 0);
              const used = occ + reserved;
              const free = ch.available_q ?? Math.max(0, ch.capacity_q - used);
              const occRatio = Math.min(100, Math.round((occ / Math.max(1, ch.capacity_q)) * 100));
              const resRatio = Math.min(100 - occRatio, Math.round((reserved / Math.max(1, ch.capacity_q)) * 100));
              const thermalRatio = Math.max(6, Math.min(94, Math.round(((ch.temp_c - 2) / 28) * 100)));
              const isInspected = activeChamberId === ch.chamber_id;

              return (
                <div
                  key={ch.chamber_id}
                  onClick={() => setSelectedChamberId(ch.chamber_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedChamberId(ch.chamber_id);
                    }
                  }}
                  className={`cursor-pointer rounded-lg p-5 text-sm ring-1 transition-colors ${
                    isInspected
                      ? 'bg-surface ring-2 ring-moss shadow-sm'
                      : 'bg-bg/50 ring-border/75 hover:bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-heading text-base font-bold text-ink">{ch.name}</span>
                        <span className="rounded-xs bg-wash px-2 py-0.5 text-xs font-bold text-soil">
                          {storageTierText(t, ch.storage_tier)}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-ink-muted">{ch.chamber_id}</div>
                    </div>
                    <div className="text-right sz-num">
                      <div className="text-base font-bold text-ink">{num(ch.temp_c)}°C</div>
                      <div className="text-xs font-medium text-ink-muted">{w(l3('{rh}% moisture', '{rh}% ओलावा', '{rh}% नमी'), { rh: num(ch.rh_pct) })}</div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className={ch.temp_c < 10 ? 'text-ochre' : 'text-moss'}>
                        {ch.temp_c < 10
                          ? w(l3('Too cold for tomatoes ({t}°C)', 'टोमॅटोसाठी खूप थंड ({t}°C)', 'टमाटर के लिए बहुत ठंडा ({t}°C)'), { t: String(ch.temp_c) })
                          : w(l3('Good for fresh crops ({t}°C)', 'ताज्या पिकांसाठी योग्य ({t}°C)', 'ताज़ा फसलों के लिए सही ({t}°C)'), { t: String(ch.temp_c) })}
                      </span>
                      <span className="text-ink-muted">
                        {ch.rh_pct > 85
                          ? w(l3('High moisture', 'जास्त ओलावा', 'ज़्यादा नमी'))
                          : w(l3('Good moisture', 'योग्य ओलावा', 'सही नमी'))}
                      </span>
                    </div>
                    <div className="relative mt-1.5 h-2 w-full rounded-full bg-gradient-to-r from-info/35 via-moss/35 to-ochre/40">
                      <span
                        className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink shadow-xs"
                        style={{ left: `${thermalRatio}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      {w(l3('Used:', 'वापर:', 'उपयोग:'))} <strong className="sz-num text-ink">{weight(used)}</strong>
                    </span>
                    <span className="sz-num font-bold text-moss">
                      {weight(free)} {w(l3('free', 'मोकळे', 'खाली'))}
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-wash">
                    <div className="h-full bg-moss" style={{ width: `${occRatio}%` }} />
                    <div className="h-full bg-ochre" style={{ width: `${resRatio}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </section>

      {/* Temperature History + Crop Rates */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div>
              <h2 className="font-heading text-base font-bold text-ink">
                {w(l3('Room temperature log', 'खोलीच्या तापमानाची नोंद', 'कमरे का तापमान रिकॉर्ड'))}
              </h2>
              <p className="text-xs text-ink-muted">
                {w(l3('The chart appears once 2 or more readings arrive.', '२ किंवा अधिक नोंदी आल्यावर आलेख दिसतो.', '2 या अधिक रीडिंग आने पर ग्राफ़ दिखता है।'))}
              </p>
            </div>
            {hub.chambers.length > 0 && (
              <Select
                aria-label={w(l3('Choose room', 'खोली निवडा', 'कमरा चुनें'))}
                value={activeChamberId}
                onChange={(e) => setSelectedChamberId(e.target.value)}
                wrapperClassName="w-full"
                options={hub.chambers.map((c) => ({
                  value: c.chamber_id,
                  label: c.name,
                }))}
              />
            )}
          </div>

          {chamberHealth ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-wash/80 p-3.5 text-sm">
                <div>
                  <div className="text-xs font-semibold text-ink-muted">
                    {w(l3('Right now', 'आत्ताची नोंद', 'अभी की रीडिंग'))}
                  </div>
                  <div className="sz-num text-lg font-bold text-ink">
                    {num(chamberHealth.chamber.temp_c)}°C · {w(l3('{rh}% moisture', '{rh}% ओलावा', '{rh}% नमी'), { rh: num(chamberHealth.chamber.rh_pct) })}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-muted">
                    {w(l3('Door open:', 'दार उघडे:', 'दरवाज़ा खुला:'))} <strong>{num(chamberHealth.chamber.door_open_sec)}s</strong> ·{' '}
                    {w(l3('Readings:', 'नोंदी:', 'रीडिंग:'))} <strong className="sz-num">{num(chamberHealth.history_count)}</strong>
                  </div>
                </div>
                <StatusPill
                  status={chamberHealth.reading_mode === 'PHYSICAL_SENSOR' ? 'GREEN' : 'AMBER'}
                  label={readingModeText(t, chamberHealth.reading_mode)}
                />
              </div>

              {chamberHealth.has_historical_series && chamberHealth.history.length >= 2 ? (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chamberHealth.history.map((r) => ({
                        time: r.reading_ts.slice(11, 16) || r.reading_ts,
                        temp: r.temp_c,
                        rh: r.rh_pct,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                      <XAxis dataKey="time" stroke="rgb(var(--sz-ink-muted))" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="temp" stroke="rgb(var(--sz-brick))" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="rh" orientation="right" stroke="rgb(var(--sz-moss))" tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line yAxisId="temp" type="monotone" dataKey="temp" name="Temp (°C)" stroke="rgb(var(--sz-brick))" strokeWidth={2} />
                      <Line yAxisId="rh" type="monotone" dataKey="rh" name="RH (%)" stroke="rgb(var(--sz-moss))" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-md bg-bg p-3.5 text-sm leading-relaxed text-ink-muted">
                  {w(l3('Not enough temperature readings yet. The chart will appear once at least 2 readings come in.', 'अजून पुरेशा तापमान नोंदी नाहीत. किमान २ नोंदी आल्यावर आलेख दिसेल.', 'अभी पर्याप्त तापमान रीडिंग नहीं हैं। कम से कम 2 रीडिंग आने पर ग्राफ़ दिखेगा।'))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              {w(l3('Tap a room above to see its readings.', 'नोंद पाहण्यासाठी वर खोली निवडा.', 'रीडिंग देखने के लिए ऊपर कमरा चुनें।'))}
            </p>
          )}
        </Card>

        <Card className="lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-ink">
              {w(l3('Crops you accept and rates', 'कोणती पिके घेता आणि दर', 'कौन सी फसल लेते हैं और दाम'))}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {dirtyHubId === hub.hub_id && (
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    setDirtyHubId(null);
                    void loadSettings(true);
                  }}
                >
                  {w(l3('Undo changes', 'बदल रद्द करा', 'बदलाव हटाएँ'))}
                </Button>
              )}
              <Button variant="primary" disabled={saving} onClick={() => void handleSave()}>
                {saving
                  ? w(l3('Saving...', 'जतन होत आहे...', 'सहेजा जा रहा है...'))
                  : w(l3('Save rates', 'दर जतन करा', 'दाम सहेजें'))}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md ring-1 ring-inset ring-border/75">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-wash font-semibold text-soil">
                <tr>
                  <th className="px-3 py-2.5">{w(l3('Crop', 'पीक', 'फसल'))}</th>
                  <th className="px-3 py-2.5">{w(l3('Taking?', 'घेता का?', 'ले रहे हैं?'))}</th>
                  <th className="px-3 py-2.5">{w(l3('Rate (₹/q)', 'दर (₹/क्विं.)', 'दाम (₹/क्विं.)'))}</th>
                  <th className="px-3 py-2.5">{w(l3('Unit', 'एकक', 'इकाई'))}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface text-ink">
                {settings.map((s) => (
                  <tr key={s.crop}>
                    <td className="min-w-[170px] px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <CropVisual crop={s.crop} size="sm" />
                        <div>
                          <div className="font-bold text-ink">{crop(s.crop)}</div>
                          <div className="text-xs font-normal text-ink-muted">
                            {CROP_BIO_RULES[s.crop] ? w(CROP_BIO_RULES[s.crop]) : w(l3('Standard cool storage', 'सामान्य शीतगृह', 'सामान्य कोल्ड स्टोरेज'))}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggle(s.crop)}
                        className={`inline-flex min-h-[40px] items-center gap-2 rounded-sm border px-2.5 text-xs font-semibold transition-colors ${
                          s.accepted
                            ? 'border-moss/40 bg-moss-tint text-moss-dark'
                            : 'border-border bg-bg text-ink-muted'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${s.accepted ? 'bg-moss' : 'bg-ink-muted'}`} />
                        <span>
                          {s.accepted
                            ? w(l3('Taking', 'घेत आहोत', 'ले रहे हैं'))
                            : w(l3('Paused', 'बंद आहे', 'रुका है'))}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        type="number"
                        min={0}
                        step="0.5"
                        aria-label={`${s.crop} price`}
                        value={s.price_inr_per_q}
                        onChange={(e) => handlePriceChange(s.crop, e.target.value)}
                        wrapperClassName="w-24"
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-ink-muted">{unitText(t, s.price_unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};
