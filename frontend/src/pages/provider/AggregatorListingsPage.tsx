import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  SkeletonCard,
  StatusBadge,
  StatusPill,
  Tabs,
} from '../../components/ui';
import { NextStep, type NextStepProps } from '../../components/guide/NextStep';
import { WelcomeRoad } from '../../components/guide/WelcomeRoad';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, ListingRecord } from '../../types/shelfzero';
import { l3, useWords, type L3 } from '../../lib/words';
import { showList } from '../../lib/showList';

const STATUS: Record<string, L3> = {
  LISTED: l3('Waiting for you', 'तुमच्या उत्तराची वाट', 'आपके जवाब का इंतज़ार'),
  ACCEPTED: l3('To pick up', 'उचलायचे', 'उठाना है'),
  COLLECTED: l3('Picked up', 'उचलले', 'उठा लिया'),
  IN_STOCK: l3('In my store', 'माझ्या साठ्यात', 'मेरे स्टॉक में'),
  SOLD: l3('Sold', 'विकले', 'बिक गया'),
  REJECTED: l3('Said no', 'नकार दिला', 'मना किया'),
};

export const AggregatorListingsPage: React.FC = () => {
  const { authSession, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const { w, num, money, weight, crop: cropLabel, cropWeight } = useWords();
  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [collectQtys, setCollectQtys] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ListingRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isLockedOrg = Boolean(authSession?.role === 'aggregator' && authSession?.org_id);
  const activeAggId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.aggregatorId;
  const activeAggObj = aggregators.find((a) => a.aggregator_id === activeAggId);

  const load = useCallback(async () => {
    try {
      const [aggs, lsts] = await Promise.all([
        shelfZeroApi.getAggregators(),
        shelfZeroApi.getAggregatorListings(activeAggId),
      ]);
      setAggregators(aggs);
      setListings(lsts);
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('Could not load the requests. Try again.', 'विनंत्या उघडल्या नाहीत. पुन्हा प्रयत्न करा.', 'अनुरोध नहीं खुले। फिर कोशिश करें।')));
    } finally {
      setInitialLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAggId]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleAccept = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await shelfZeroApi.acceptListing(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('That did not work. Try again.', 'ते झाले नाही. पुन्हा प्रयत्न करा.', 'यह नहीं हुआ। फिर कोशिश करें।')));
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await shelfZeroApi.rejectListing(id);
      setRejectTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('That did not work. Try again.', 'ते झाले नाही. पुन्हा प्रयत्न करा.', 'यह नहीं हुआ। फिर कोशिश करें।')));
    } finally {
      setBusyId(null);
    }
  };

  const handleCollect = async (rec: ListingRecord) => {
    const qty = Number(collectQtys[rec.listing_id] ?? rec.quantity_q);
    if (!qty || qty <= 0) {
      setError(w(l3('Write the weight you picked up.', 'उचललेले वजन लिहा.', 'उठाया गया वज़न लिखें।')));
      return;
    }
    setBusyId(rec.listing_id);
    setError(null);
    try {
      await shelfZeroApi.collectListing(rec.listing_id, qty);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('That did not work. Try again.', 'ते झाले नाही. पुन्हा प्रयत्न करा.', 'यह नहीं हुआ। फिर कोशिश करें।')));
    } finally {
      setBusyId(null);
    }
  };

  const count = (s: string) => listings.filter((l) => l.status === s).length;
  const asked = count('LISTED');
  const pickup = count('ACCEPTED');
  const stockQ = listings
    .filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK')
    .reduce((s, l) => s + Number(l.collected_quantity_q ?? l.quantity_q ?? 0), 0);
  const next: NextStepProps = asked > 0
    ? {
        icon: 'users',
        urgent: true,
        title: asked === 1
          ? w(l3('1 farmer wants to sell through you', '१ शेतकऱ्याला तुमच्यामार्फत विकायचे आहे', '1 किसान आपके ज़रिए बेचना चाहता है'))
          : w(l3('{n} farmers want to sell through you', '{n} शेतकऱ्यांना तुमच्यामार्फत विकायचे आहे', '{n} किसान आपके ज़रिए बेचना चाहते हैं'), { n: num(asked) }),
        text: w(l3('Say yes or no to each one.', 'प्रत्येकाला हो किंवा नाही सांगा.', 'हर एक को हाँ या ना बताएँ।')),
        action: { label: w(l3('Answer now', 'आता उत्तर द्या', 'अभी जवाब दें')), onClick: () => { setStatusFilter('LISTED'); showList(); } },
      }
    : pickup > 0
      ? {
          icon: 'truck',
          urgent: true,
          title: pickup === 1
            ? w(l3('1 crop is waiting for pickup', '१ पीक उचलायचे आहे', '1 फसल उठानी है'))
            : w(l3('{n} crops are waiting for pickup', '{n} पिके उचलायची आहेत', '{n} फसलें उठानी हैं'), { n: num(pickup) }),
          text: w(l3('Weigh it at the farm, then write the weight here.', 'शेतावर वजन करा, मग इथे लिहा.', 'खेत पर तौलें, फिर यहाँ वज़न लिखें।')),
          action: { label: w(l3('See the pickup', 'उचलायचे पीक पहा', 'उठाने की फसल देखें')), onClick: () => { setStatusFilter('ACCEPTED'); showList(); } },
        }
      : stockQ > 0.05
        ? {
            icon: 'store',
            urgent: true,
            title: w(l3('You have {q} to sell', 'तुमच्याकडे विकायला {q} आहे', 'आपके पास बेचने को {q} है'), { q: weight(stockQ) }),
            text: w(l3('Put crops of one kind together and show them to buyers.', 'एकाच प्रकारची पिके एकत्र करा आणि खरेदीदारांना दाखवा.', 'एक तरह की फसलें जोड़ें और खरीदारों को दिखाएँ।')),
            action: { label: w(l3('Sell to buyers', 'खरेदीदारांना विका', 'खरीदारों को बेचें')), to: '/aggregator' },
          }
        : {
            icon: 'check',
            title: w(l3('No one is waiting', 'कोणीही वाट पाहत नाही', 'कोई इंतज़ार में नहीं है')),
            text: w(l3('New requests from farmers will come here.', 'शेतकऱ्यांच्या नव्या विनंत्या इथे येतील.', 'किसानों के नए अनुरोध यहाँ आएँगे।')),
            action: { label: w(l3('See my stock', 'माझा साठा पहा', 'मेरा स्टॉक देखें')), to: '/agg/stock' },
          };

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
              {activeAggObj ? `${activeAggObj.name} (${activeAggObj.village})` : activeAggId}
            </span>
          ) : (
            <Select
              aria-label={w(l3('Viewing as farmer company', 'शेतकरी कंपनी निवडा', 'किसान कंपनी चुनें'))}
              value={activeAggId}
              onChange={(e) => setProviderId('aggregatorId', e.target.value)}
              wrapperClassName="min-w-[240px]"
              options={aggregators.map((a) => ({
                value: a.aggregator_id,
                label: `${a.name} (${a.village})`,
              }))}
            />
          )
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}

      <NextStep {...next} />
      <WelcomeRoad />

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-moss/25 bg-moss-tint/45 px-4 py-3 text-sm text-ink">
        <span className="font-bold text-moss-dark">{w(l3('The farmer decides.', 'निर्णय शेतकऱ्याचा.', 'फ़ैसला किसान का।'))}</span>
        <span className="text-ink-muted">
          {w(l3('A crop is never moved, sold or donated until the farmer says yes.', 'शेतकऱ्याने होकार दिल्याशिवाय पीक हलवले, विकले किंवा दान केले जात नाही.', 'किसान की हाँ के बिना फसल न हटाई, न बेची, न दान की जाती है।'))}
        </span>
      </div>

      {/* UNIFIED 3-STEP FPO PIPELINE STEPPER */}
      <nav
        aria-label={w(l3('Your three steps', 'तुमच्या तीन पायऱ्या', 'आपके तीन कदम'))}
        className="grid grid-cols-1 divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        <div className="flex items-center justify-between gap-3 bg-moss-tint/55 px-5 py-4">
          <div className="min-w-0">
            <div className="text-xs font-bold text-moss-dark">
              {w(l3('1. Farmer requests', '१. शेतकऱ्यांच्या विनंत्या', '1. किसानों के अनुरोध'))}
            </div>
            <div className="mt-0.5 sz-num text-sm font-bold text-ink">
              {w(l3('{a} to answer, {b} to pick up', '{a} ला उत्तर, {b} उचलायचे', '{a} को जवाब, {b} उठाना है'), { a: num(asked), b: num(pickup) })}
            </div>
          </div>
          <StatusBadge tone="success" label={w(l3('You are here', 'तुम्ही इथे आहात', 'आप यहाँ हैं'))} dot={false} className="shrink-0" />
        </div>

        <Link
          to="/agg/stock"
          className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-bg/70"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink-muted">
              {w(l3('2. My stock', '२. माझा साठा', '2. मेरा स्टॉक'))}
            </div>
            <div className="mt-0.5 sz-num text-sm font-semibold text-ink">
              {w(l3('{q} in store', '{q} साठ्यात', '{q} स्टॉक में'), { q: weight(stockQ) })}
            </div>
          </div>
          <span className="shrink-0 text-xs font-bold text-moss">{w(l3('Open', 'उघडा', 'खोलें'))} →</span>
        </Link>

        <Link
          to="/aggregator"
          className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-bg/70"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink-muted">
              {w(l3('3. Sell and pay farmers', '३. विका आणि शेतकऱ्यांना पैसे द्या', '3. बेचें और किसानों को पैसे दें'))}
            </div>
            <div className="mt-0.5 sz-num text-sm font-semibold text-ink">
              {w(l3('{n} sold', '{n} विकले', '{n} बिके'), { n: num(count('SOLD')) })}
            </div>
          </div>
          <span className="shrink-0 text-xs font-bold text-moss">{w(l3('Open', 'उघडा', 'खोलें'))} →</span>
        </Link>
      </nav>

      {/* Asymmetric FPO Intake Workbench (8/4 Split) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div id="work-list" className="scroll-mt-24" />
          <Tabs
            variant="underline"
            activeId={statusFilter}
            onChange={setStatusFilter}
            ariaLabel={w(l3('Filter requests', 'विनंत्या गाळा', 'अनुरोध छाँटें'))}
            items={[
              { id: 'all', label: w(l3('All', 'सर्व', 'सब')), badge: listings.length },
              { id: 'LISTED', label: w(STATUS.LISTED), badge: listings.filter((l) => l.status === 'LISTED').length },
              { id: 'ACCEPTED', label: w(STATUS.ACCEPTED), badge: listings.filter((l) => l.status === 'ACCEPTED').length },
              { id: 'COLLECTED', label: w(STATUS.COLLECTED), badge: listings.filter((l) => l.status === 'COLLECTED').length },
              { id: 'IN_STOCK', label: w(STATUS.IN_STOCK), badge: listings.filter((l) => l.status === 'IN_STOCK').length },
              { id: 'SOLD', label: w(STATUS.SOLD), badge: listings.filter((l) => l.status === 'SOLD').length },
              { id: 'REJECTED', label: w(STATUS.REJECTED), badge: listings.filter((l) => l.status === 'REJECTED').length },
            ]}
          />

          {initialLoading && listings.length === 0 ? (
            <div className="space-y-3">
              <SkeletonCard rows={4} />
              <SkeletonCard rows={4} />
            </div>
          ) : listings.filter((l) => statusFilter === 'all' || l.status === statusFilter).length === 0 ? (
            <EmptyState
              title={w(l3('Nothing here now', 'सध्या इथे काही नाही', 'अभी यहाँ कुछ नहीं है'))}
              description={w(l3('When a farmer asks you to sell a crop, it comes here.', 'शेतकऱ्याने पीक विकायला सांगितले की ते इथे दिसेल.', 'किसान जब फसल बेचने को कहेगा, वह यहाँ दिखेगी।'))}
            />
          ) : (
            <div className="space-y-3">
              {listings
                .filter((l) => statusFilter === 'all' || l.status === statusFilter)
                .map((rec) => (
                  <article
                    key={rec.listing_id}
                    className="sz-spotlight-lift overflow-hidden rounded-lg bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <CropVisual crop={rec.crop} size="md" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-heading text-lg font-extrabold text-ink">
                              {cropWeight(rec.crop, Number(rec.quantity_q))}
                            </h2>
                            <StatusPill
                              status={
                                rec.status === 'REJECTED'
                                  ? 'RED'
                                  : rec.status === 'LISTED'
                                    ? 'AMBER'
                                    : 'GREEN'
                              }
                              label={STATUS[rec.status] ? w(STATUS[rec.status]) : rec.status}
                            />
                          </div>
                          <p className="mt-1 text-sm text-ink-muted">
                            <strong className="text-ink">{rec.farmer_name || rec.farmer_id}</strong>, {rec.village || 'Nashik'}{' '}
                            <span className="whitespace-nowrap text-ink-muted/80">({rec.lot_id})</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="rounded-md bg-wash px-4 py-2 text-right">
                          <div className="text-xs font-bold text-ink-muted">{w(l3('Price the farmer hopes for', 'शेतकऱ्याला अपेक्षित भाव', 'किसान को उम्मीद का भाव'))}</div>
                          <div className="sz-num text-lg font-extrabold text-moss">
                            {w(l3('{p} per quintal', '{p} प्रति क्विंटल', '{p} प्रति क्विंटल'), { p: money(Number(rec.expected_price_inr_q ?? 0)) })}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3">
                      {rec.farmer_phone ? (
                        <a
                          href={`tel:${rec.farmer_phone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-bg px-3.5 text-xs font-semibold text-ink hover:border-moss"
                        >
                          {w(l3('Call the farmer', 'शेतकऱ्याला फोन करा', 'किसान को फ़ोन करें'))} ({rec.farmer_phone})
                        </a>
                      ) : (
                        <span className="text-xs text-ink-muted">{w(l3('No phone number given', 'फोन नंबर दिलेला नाही', 'फ़ोन नंबर नहीं दिया'))}</span>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {rec.status === 'LISTED' && (
                          <>
                            <Button
                              variant="primary"
                              loading={busyId === rec.listing_id}
                              disabled={busyId === rec.listing_id}
                              onClick={() => void handleAccept(rec.listing_id)}
                            >
                              {w(l3('Yes, pick it up', 'हो, उचलू', 'हाँ, उठा लेंगे'))}
                            </Button>
                            <Button
                              variant="warn"
                              disabled={busyId === rec.listing_id}
                              onClick={() => setRejectTarget(rec)}
                            >
                              {w(l3('No', 'नाही', 'नहीं'))}
                            </Button>
                          </>
                        )}

                        {rec.status === 'ACCEPTED' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              type="number"
                              step="0.5"
                              min="0.5"
                              aria-label={w(l3('Weight picked up, in quintal', 'उचललेले वजन, क्विंटलमध्ये', 'उठाया वज़न, क्विंटल में'))}
                              value={collectQtys[rec.listing_id] ?? String(rec.quantity_q)}
                              onChange={(e) =>
                                setCollectQtys((p) => ({ ...p, [rec.listing_id]: e.target.value }))
                              }
                              wrapperClassName="w-28"
                            />
                            <Button
                              variant="primary"
                              loading={busyId === rec.listing_id}
                              disabled={busyId === rec.listing_id}
                              onClick={() => void handleCollect(rec)}
                            >
                              {w(l3('I picked it up', 'मी उचलले', 'मैंने उठा लिया'))}
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </div>

        {/* Sticky Right FPO Intake Mix & Benchmark Rail */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          <div className="overflow-hidden rounded-lg bg-wash ring-1 ring-inset ring-moss/15 shadow-xs">
            <div className="relative h-36 w-full overflow-hidden bg-moss-dark">
              <img
                src="/images/fpo-collection-center.jpg"
                alt="Maharashtra FPO cooperative produce collection courtyard"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-moss-dark/90 via-moss-dark/30 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 text-white">
                <div className="text-xs font-bold text-white/85">
                  {activeAggObj ? activeAggObj.name : activeAggId}
                </div>
                <div className="font-heading text-base font-bold leading-snug">
                  {w(l3('Crops farmers gave you', 'शेतकऱ्यांनी दिलेली पिके', 'किसानों से मिली फसलें'))}
                </div>
              </div>
            </div>
            <div className="p-5">
              <p className="text-xs text-ink-muted">
                {w(l3('Total weight of every request, except the ones you said no to.', 'नकार दिलेल्या सोडून सर्व विनंत्यांचे एकूण वजन.', 'मना किए अनुरोध छोड़कर सबका कुल वज़न।'))}
              </p>
              <div className="mt-3.5 space-y-2.5">
                {(['tomato', 'onion', 'potato'] as const).map((c) => {
                  const sumQ = listings
                    .filter((l) => l.crop === c && l.status !== 'REJECTED')
                    .reduce((s, l) => s + Number(l.quantity_q || 0), 0);
                  return (
                    <div key={c} className="flex items-center justify-between rounded-md bg-surface px-3.5 py-2.5 text-sm shadow-xs">
                      <span className="font-semibold text-ink">{cropLabel(c)}</span>
                      <span className="sz-num font-bold text-moss">
                        {weight(sumQ)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {rejectTarget && (
        <ConfirmationDialog
          open={Boolean(rejectTarget)}
          onClose={() => {
            if (!busyId) setRejectTarget(null);
          }}
          onConfirm={() => void handleReject(rejectTarget.listing_id)}
          title={w(l3('Say no to this farmer?', 'या शेतकऱ्याला नकार द्यायचा?', 'इस किसान को मना करें?'))}
          message={w(l3('{who}, {what}. They will be told to choose someone else.', '{who}, {what}. त्यांना दुसरे निवडायला सांगितले जाईल.', '{who}, {what}। उन्हें किसी और को चुनने को कहा जाएगा।'), { who: rejectTarget.farmer_name || rejectTarget.farmer_id, what: cropWeight(rejectTarget.crop, Number(rejectTarget.quantity_q)) })}
          confirmLabel={w(l3('Say no', 'नकार द्या', 'मना करें'))}
          cancelLabel={w(l3('Go back', 'मागे जा', 'वापस जाएँ'))}
          variant="warn"
          loading={busyId === rejectTarget.listing_id}
          error={error}
        />
      )}
    </div>
  );
};
