import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AgriRadarMap } from '../../components/map/AgriRadarMap';
import {
  Button,
  Card,
  CropVisual,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Modal,
  ModalCloseButton,
  PageHeader,
  Select,
  SkeletonCard,
  StatusPill,
  ToastBanner,
} from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { placeName } from '../../lib/places';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CropType, SharedTripView, TransporterInfo } from '../../types/shelfzero';

function formatLocalDatetimeOffset(hoursAhead: number): string {
  const dt = new Date(Date.now() + hoursAhead * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export const TransporterTripsPage: React.FC = () => {
  const t = useWords();
  const { w, crop, weight, money, num, lang, dayTime } = t;
  const { authSession, lots, hubs, markets, trucks, secondaryBuyers, setSelectedLotId, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'transport' && authSession?.org_id);
  const activeOwnerId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
  const activeTrObj = transporters.find((tr) => tr.owner_id === activeOwnerId);
  const [trips, setTrips] = useState<SharedTripView[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [creatingTrip, setCreatingTrip] = useState<boolean>(false);
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCap, setEditCap] = useState<string>('');
  const [editPriceQ, setEditPriceQ] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add trip form
  const [originVillage, setOriginVillage] = useState('Pimpalgaon Baswant');
  const [destId, setDestId] = useState('APMC-PUNE');
  const [departureTs, setDepartureTs] = useState(() => formatLocalDatetimeOffset(1));
  const [arrivalTs, setArrivalTs] = useState(() => formatLocalDatetimeOffset(6));
  const [capacityQ, setCapacityQ] = useState('20');
  const [priceQ, setPriceQ] = useState('200');
  const [priceCrate, setPriceCrate] = useState('50');
  const [tripMode, setTripMode] = useState<'Solo' | 'Shared'>('Shared');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [cargoCrop, setCargoCrop] = useState<CropType>('tomato');
  const [cargoQty, setCargoQty] = useState('0');

  const load = useCallback(async () => {
    try {
      const [trns, list] = await Promise.all([
        shelfZeroApi.getTransporters(),
        shelfZeroApi.getOwnerTrips(activeOwnerId),
      ]);
      setTransporters(trns);
      setTrips(list);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not load trips.', 'फेऱ्या उघडल्या नाहीत.', 'यात्राएँ नहीं खुल सकीं।')),
      );
    } finally {
      setLoading(false);
    }
  }, [activeOwnerId, w]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingTrip) return;
    setError(null);
    setNotice(null);
    setCreatingTrip(true);
    const loadedQty = Number(cargoQty) || 0;
    try {
      const created = await shelfZeroApi.createSharedTrip({
        owner_id: activeOwnerId,
        origin_village: originVillage.trim(),
        destination_id: destId,
        departure_ts: departureTs,
        arrival_ts: arrivalTs,
        capacity_q: Number(capacityQ) || 20,
        price_inr_per_q: Number(priceQ) || 200,
        price_inr_per_crate: Number(priceCrate) || 50,
        trip_mode: tripMode,
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim(),
        loaded_cargo: loadedQty > 0 ? [{ crop: cargoCrop, quantity_q: loadedQty }] : [],
      });
      setNotice(
        w(
          l3(
            'Trip {id} added ({q} free).',
            'फेरी {id} जोडली ({q} मोकळे).',
            'यात्रा {id} जुड़ गई ({q} खाली)।',
          ),
          { id: created.trip_id, q: weight(created.free_q) },
        ),
      );
      setAddModalOpen(false);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : w(l3('Could not add trip.', 'फेरी जोडता आली नाही.', 'यात्रा नहीं जुड़ सकी।')),
      );
    } finally {
      setCreatingTrip(false);
    }
  };

  const handleSaveEdit = async (tripId: string) => {
    setError(null);
    try {
      await shelfZeroApi.updateSharedTrip(tripId, {
        capacity_q: Number(editCap) || undefined,
        price_inr_per_q: Number(editPriceQ) || undefined,
      });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : w(l3('Could not update trip.', 'फेरी बदलता आली नाही.', 'यात्रा अपडेट नहीं हुई।')),
      );
    }
  };

  const totalFreeQ = trips.reduce((s, t) => s + t.free_q, 0);
  const totalCapQ = trips.reduce((s, t) => s + t.capacity_q, 0);
  const totalUsedQ = trips.reduce((s, t) => s + Math.max(0, t.capacity_q - t.free_q), 0);

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        title={w(l3('My trips', 'माझ्या फेऱ्या', 'मेरी यात्राएँ'))}
        subtitle={w(
          l3(
            'Add a trip and let farmers fill the empty space in your truck.',
            'फेरी जोडा आणि शेतकऱ्यांना मोकळी जागा भरू द्या.',
            'यात्रा जोड़ें और किसानों को ट्रक की खाली जगह भरने दें।',
          ),
        )}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
                {activeTrObj ? `${activeTrObj.name} (${activeTrObj.village})` : activeOwnerId}
              </span>
            ) : (
              <Select
                aria-label={w(l3('Viewing as transporter', 'वाहतूकदार निवडा', 'ट्रांसपोर्टर चुनें'))}
                value={activeOwnerId}
                onChange={(e) => setProviderId('transporterId', e.target.value)}
                options={transporters.map((tr) => ({
                  value: tr.owner_id,
                  label: `${tr.name} (${tr.village})`,
                }))}
                wrapperClassName="min-w-[240px]"
              />
            )}
            <Button variant="primary" size="lg" onClick={() => setAddModalOpen(true)}>
              <Icon name="plus" className="h-4 w-4" />
              <span>{w(l3('Add a trip', 'नवीन फेरी जोडा', 'नई यात्रा जोड़ें'))}</span>
            </Button>
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {/* Editorial Corridor Banner + Fleet Summary Strip */}
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden bg-moss-dark px-6 py-5 text-white">
          <img
            src="/images/reefer-freight-corridor.jpg"
            alt="Refrigerated agricultural freight corridor"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-55 sm:w-2/3"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F4227] via-[#0F4227]/90 to-[#0F4227]/25" />
          <div className="relative z-10">
            <div className="text-xs font-bold text-marigold">
              {w(l3('Nashik — Pune / Mumbai Corridor', 'नाशिक — पुणे / मुंबई मार्ग', 'नासिक — पुणे / मुंबई कॉरिडोर'))}
            </div>
            <div className="mt-0.5 text-xl font-bold sm:text-2xl">
              {activeTrObj ? activeTrObj.name : w(l3('Active Fleet', 'सक्रिय वाहतूक', 'सक्रिय बेड़ा'))}
            </div>
            <p className="mt-0.5 text-xs text-white/85">
              {w(l3('Shared pickup routes linking harvest hubs directly to APMC markets.', 'शेतकरी संकलन केंद्रांपासून थेट बाजार समितीपर्यंत सामायिक वाहतूक.', 'संग्रह केंद्रों से सीधे APMC मंडियों तक साझा परिवहन।'))}
            </p>
          </div>
          <Link
            to="/transport/bookings"
            className="relative z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-marigold px-4 text-sm font-bold text-on-marigold shadow-xs transition-colors hover:bg-marigold-light"
          >
            <span>{w(l3('Open pickups queue', 'कामे पहा', 'काम देखें'))}</span>
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4 sm:divide-y-0">
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Trips listed', 'दिलेल्या फेऱ्या', 'दी गई यात्राएँ'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{num(trips.length)}</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Space left', 'मोकळी जागा', 'खाली जगह'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">{weight(totalFreeQ)}</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Loaded so far', 'भरलेला माल', 'लदा हुआ माल'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
              {w(l3('{used} / {cap}', '{used} / {cap}', '{used} / {cap}'), { used: num(totalUsedQ.toFixed(1)), cap: weight(totalCapQ) })}
            </div>
          </div>
          <div className="flex items-center px-5 py-4">
            <Link
              to="/transport/bookings"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-moss hover:underline"
            >
              <span>{w(l3('Pickups and deliveries', 'माल उचलणे आणि पोहोचवणे', 'माल उठाना और पहुँचाना'))}</span>
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Add Trip Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={w(l3('Add a trip', 'नवीन फेरी जोडा', 'नई यात्रा जोड़ें'))}
        maxWidthClass="max-w-3xl"
      >
        <div className="overflow-y-auto p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3 border-b border-border/60 pb-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-ink">
                {w(l3('Add a trip', 'नवीन फेरी जोडा', 'नई यात्रा जोड़ें'))}
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                {w(
                  l3(
                    'Share where you are going, when you leave, your free space, and your rate.',
                    'तुम्ही कुठे जाता, कधी निघता, किती जागा आहे आणि भाडे किती ते लिहा.',
                    'बताएँ कहाँ जा रहे हैं, कब निकलेंगे, कितनी जगह है और भाड़ा कितना है।',
                  ),
                )}
              </p>
            </div>
            <ModalCloseButton onClick={() => setAddModalOpen(false)} />
          </div>
          <form onSubmit={(e) => void handleCreateTrip(e)} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Input
              label={w(l3('Starting village', 'सुरुवातीचे गाव', 'शुरुआत का गाँव'))}
              type="text"
              value={originVillage}
              onChange={(e) => setOriginVillage(e.target.value)}
              required
            />
            <Select
              label={w(l3('Going to', 'कुठे जाणार', 'कहाँ जाएँगे'))}
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              options={
                markets.length > 0
                  ? markets.map((m) => ({ value: m.market_id, label: placeName(lang, m.market_id, m.name) }))
                  : [
                      { value: 'APMC-PUNE', label: placeName(lang, 'APMC-PUNE') },
                      { value: 'APMC-MUM', label: placeName(lang, 'APMC-MUM') },
                      { value: 'APMC-NSK', label: placeName(lang, 'APMC-NSK') },
                      { value: 'APMC-LSG', label: placeName(lang, 'APMC-LSG') },
                    ]
              }
            />
            <Input
              label={w(l3('Leaving at', 'निघण्याची वेळ', 'निकलने का समय'))}
              type="datetime-local"
              value={departureTs}
              onChange={(e) => setDepartureTs(e.target.value)}
              required
            />
            <Input
              label={w(l3('Arriving around', 'पोहोचण्याची वेळ', 'पहुँचने का समय'))}
              type="datetime-local"
              value={arrivalTs}
              onChange={(e) => setArrivalTs(e.target.value)}
              required
            />
            <Input
              label={w(l3('Truck space (q)', 'ट्रकची क्षमता (क्विं.)', 'ट्रक की क्षमता (क्विं.)'))}
              type="number"
              min="1"
              value={capacityQ}
              onChange={(e) => setCapacityQ(e.target.value)}
              required
            />
            <Input
              label={w(l3('Rate per quintal (₹)', 'दर प्रति क्विंटल (₹)', 'भाड़ा प्रति क्विंटल (₹)'))}
              type="number"
              min="0"
              value={priceQ}
              onChange={(e) => {
                setPriceQ(e.target.value);
                setPriceCrate(String(Math.round((Number(e.target.value) || 0) * 0.25)));
              }}
              required
            />
            <Input
              label={w(l3('Rate per crate (25 kg)', 'दर प्रति क्रेट (२५ किलो)', 'भाड़ा प्रति क्रेट (25 किलो)'))}
              type="number"
              min="0"
              value={priceCrate}
              onChange={(e) => setPriceCrate(e.target.value)}
              required
            />
            <Select
              label={w(l3('Trip type', 'फेरीचा प्रकार', 'यात्रा का प्रकार'))}
              value={tripMode}
              onChange={(e) => setTripMode(e.target.value as 'Solo' | 'Shared')}
              options={[
                { value: 'Shared', label: w(l3('Shared truck', 'सामायिक ट्रक', 'साझा ट्रक')) },
                { value: 'Solo', label: w(l3('Full truck (solo)', 'पूर्ण ट्रक', 'पूरा ट्रक')) },
              ]}
            />
            <Input
              label={w(l3('Driver name', 'ड्रायव्हरचे नाव', 'ड्राइवर का नाम'))}
              type="text"
              placeholder={w(l3('Full name', 'पूर्ण नाव', 'पूरा नाम'))}
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              required
            />
            <Input
              label={w(l3('Driver phone', 'ड्रायव्हरचा फोन', 'ड्राइवर का फ़ोन'))}
              type="tel"
              placeholder="9876543210"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              required
            />
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-ink-muted">
                {w(l3('Already loaded (optional)', 'आधी भरलेला माल (ऐच्छिक)', 'पहले से लदा माल (ऐच्छिक)'))}
              </span>
              <div className="flex gap-1.5">
                <Select
                  aria-label={w(l3('Loaded crop', 'भरलेले पीक', 'लदी फसल'))}
                  value={cargoCrop}
                  onChange={(e) => setCargoCrop(e.target.value as CropType)}
                  options={[
                    { value: 'tomato', label: crop('tomato') },
                    { value: 'onion', label: crop('onion') },
                    { value: 'potato', label: crop('potato') },
                  ]}
                  wrapperClassName="flex-1"
                />
                <Input
                  aria-label={w(l3('Loaded quantity', 'भरलेले वजन', 'लदा वज़न'))}
                  type="number"
                  min="0"
                  step="0.5"
                  value={cargoQty}
                  onChange={(e) => setCargoQty(e.target.value)}
                  wrapperClassName="w-24"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3 sm:col-span-2">
              <Button variant="secondary" type="button" onClick={() => setAddModalOpen(false)}>
                {w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}
              </Button>
              <Button variant="primary" type="submit" loading={creatingTrip}>
                {w(l3('Save trip', 'फेरी जोडा', 'यात्रा जोड़ें'))}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Route Map + Trip List */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 xl:sticky xl:top-20 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div>
              <h2 className="font-heading text-sm font-bold text-ink">
                {w(l3('Route map', 'मार्गाचा नकाशा', 'रास्ते का नक्शा'))}
              </h2>
              <p className="text-xs text-ink-muted">
                {w(l3('Pickup villages, storage and markets', 'गावे, गोदामे आणि बाजार', 'गाँव, गोदाम और मंडियाँ'))}
              </p>
            </div>
          </div>
          <div className="h-[520px] w-full">
            <AgriRadarMap
              lots={lots}
              hubs={hubs}
              markets={markets}
              trucks={trucks}
              secondaryBuyers={secondaryBuyers}
              onSelectLot={(id) => setSelectedLotId(id)}
            />
          </div>
        </section>

        <section className="space-y-4 xl:col-span-7">
          {loading ? (
            <div className="space-y-3">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : trips.length === 0 ? (
            <EmptyState
              title={w(l3('No trips yet', 'अजून फेऱ्या नाहीत', 'अभी कोई यात्रा नहीं है'))}
              description={w(
                l3('Tap Add a trip above to list your truck space.', 'तुमची जागा दाखवण्यासाठी वर नवीन फेरी जोडा दाबा.', 'अपनी जगह दिखाने के लिए ऊपर नई यात्रा जोड़ें दबाएँ।'),
              )}
            />
          ) : (
            <div className="space-y-4">
              {trips.map((tr) => {
                const usedQ = Math.max(0, tr.capacity_q - tr.free_q);
                const loadPct = Math.min(100, Math.round((usedQ / Math.max(1, tr.capacity_q)) * 100));
                const estFreightEarnings = Math.round(usedQ * tr.price_inr_per_q);
                return (
                  <Card key={tr.trip_id}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-heading text-lg font-bold text-ink">
                            {tr.origin_village} → {placeName(lang, tr.destination_id, tr.destination_id)}
                          </h3>
                          <StatusPill
                            status="GREEN"
                            label={
                              tr.trip_mode === 'Shared'
                                ? w(l3('Shared', 'सामायिक', 'साझा'))
                                : w(l3('Full truck', 'पूर्ण ट्रक', 'पूरा ट्रक'))
                            }
                          />
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                          <span className="font-mono">{tr.trip_id}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {w(l3('Driver:', 'ड्रायव्हर:', 'ड्राइवर:'))}{' '}
                            <strong className="text-ink">{tr.driver_name}</strong>
                          </span>
                          {tr.driver_phone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={`tel:${tr.driver_phone.replace(/[^+\d]/g, '')}`}
                                className="font-semibold text-moss hover:underline"
                              >
                                {tr.driver_phone}
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-6 text-right">
                        <div>
                          <div className="text-xs font-semibold text-ink-muted">
                            {w(l3('Booked freight', 'अंदाजित भाडे', 'अनुमानित भाड़ा'))}
                          </div>
                          <div className="sz-num text-lg font-bold text-ink">
                            {money(estFreightEarnings)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-ink-muted">
                            {w(l3('Space left', 'मोकळी जागा', 'खाली जगह'))}
                          </div>
                          <div className="sz-num text-xl font-bold text-moss">
                            {num(tr.free_q)} / {weight(tr.capacity_q)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                        <span>{w(l3('{pct}% full', '{pct}% भरले', '{pct}% भरा'), { pct: num(loadPct) })}</span>
                        <span>{weight(usedQ)} {w(l3('loaded', 'भरले', 'लदा'))}</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-border/60">
                        <div
                          className={`h-full rounded-full ${loadPct > 85 ? 'bg-brick' : loadPct > 55 ? 'bg-ochre' : 'bg-moss'}`}
                          style={{ width: `${Math.max(4, loadPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-md border border-border/75 bg-bg/60 p-3.5 text-xs text-ink sm:grid-cols-3">
                      <div>
                        <span className="text-ink-muted">{w(l3('Time:', 'वेळ:', 'समय:'))}</span>{' '}
                        <strong>{dayTime(tr.departure_ts)}</strong> → <strong>{dayTime(tr.arrival_ts)}</strong>
                      </div>
                      <div>
                        <span className="text-ink-muted">{w(l3('Rate:', 'भाडे:', 'भाड़ा:'))}</span>{' '}
                        <strong>{w(l3('{a} per quintal', '{a} प्रति क्विंटल', '{a} प्रति क्विंटल'), { a: money(tr.price_inr_per_q) })}</strong>{' '}
                        <span className="text-ink-muted">({w(l3('{b} per crate', '{b} प्रति क्रेट', '{b} प्रति क्रेट'), { b: money(tr.price_inr_per_crate) })})</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-muted">{w(l3('On truck:', 'ट्रकवर:', 'ट्रक पर:'))}</span>
                        {tr.loaded_cargo.length === 0 ? (
                          <span className="text-ink-muted">{w(l3('Empty right now', 'सध्या रिकामा', 'अभी खाली'))}</span>
                        ) : (
                          tr.loaded_cargo.map((c, idx) => (
                            <span
                              key={`${c.crop}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-xs border border-border bg-surface px-2 py-0.5 font-semibold"
                            >
                              <CropVisual crop={c.crop} size="sm" />
                              <span>{crop(c.crop)} {weight(c.quantity_q)}</span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    {editingId === tr.trip_id ? (
                      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                        <Input
                          label={w(l3('Truck space (q)', 'क्षमता (क्विं.)', 'क्षमता (क्विं.)'))}
                          type="number"
                          value={editCap}
                          onChange={(e) => setEditCap(e.target.value)}
                          wrapperClassName="w-32"
                        />
                        <Input
                          label={w(l3('Rate per quintal (₹)', 'दर प्रति क्विंटल', 'भाड़ा प्रति क्विंटल'))}
                          type="number"
                          value={editPriceQ}
                          onChange={(e) => setEditPriceQ(e.target.value)}
                          wrapperClassName="w-36"
                        />
                        <Button variant="primary" onClick={() => void handleSaveEdit(tr.trip_id)}>
                          {w(l3('Save', 'जतन करा', 'सहेजें'))}
                        </Button>
                        <Button variant="secondary" onClick={() => setEditingId(null)}>
                          {w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-3 border-t border-border pt-3">
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setEditingId(tr.trip_id);
                            setEditCap(String(tr.capacity_q));
                            setEditPriceQ(String(tr.price_inr_per_q));
                          }}
                        >
                          {w(l3('Edit space or rate', 'जागा किंवा दर बदला', 'जगह या भाड़ा बदलें'))}
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
