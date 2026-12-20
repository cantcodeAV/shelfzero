import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  ConfirmationDialog,
  CropVisual,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  ModalCloseButton,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusPill,
  Tabs,
  ToastBanner,
} from '../../components/ui';
import { Icon } from '../../components/ui/Icon';
import { NextStep, type NextStepProps } from '../../components/guide/NextStep';
import { WelcomeRoad } from '../../components/guide/WelcomeRoad';
import { useShelfZeroState } from '../../hooks';
import { placeName } from '../../lib/places';
import { gradeText, stageText, statusText } from '../../lib/providerWords';
import { historyLine } from '../../lib/history';
import { l3, useWords } from '../../lib/words';
import { showList } from '../../lib/showList';
import { shelfZeroApi } from '../../services/api';
import type {
  BuyerDemandRecord,
  BuyerOrderRecord,
  ConsignmentRecord,
  CropType,
  WorkflowEventRecord,
} from '../../types/shelfzero';

export const BuyerPortalPage: React.FC = () => {
  const t = useWords();
  const { w, crop, weight, money, num, lang, dayTime } = t;
  const { authSession, secondaryBuyers, markets, refreshState, tickCount } = useShelfZeroState();

  const buyerOrgId =
    authSession?.org_id || authSession?.farmer_id || secondaryBuyers[0]?.buyer_id || 'BUY-HOT-01';
  const buyerProfile = secondaryBuyers.find((b) => b.buyer_id === buyerOrgId);

  const [consignments, setConsignments] = useState<ConsignmentRecord[]>([]);
  const [orders, setOrders] = useState<BuyerOrderRecord[]>([]);
  const [demands, setDemands] = useState<BuyerDemandRecord[]>([]);
  const [activity, setActivity] = useState<WorkflowEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [cropFilter, setCropFilter] = useState<'all' | CropType>('all');
  const [supplyViewMode, setSupplyViewMode] = useState<'cards' | 'table'>('cards');
  const [deskSection, setDeskSection] = useState<'supply' | 'orders' | 'activity'>('supply');
  const [offerModalCon, setOfferModalCon] = useState<ConsignmentRecord | null>(null);
  const [offerRates, setOfferRates] = useState<Record<string, string>>({});
  const [offerQtys, setOfferQtys] = useState<Record<string, string>>({});
  const [offerTerms, setOfferTerms] = useState<Record<string, string>>({});

  // Delivery confirmation / dispute state per order
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [receivedQtys, setReceivedQtys] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});

  // Post Buyer Demand Requirement form
  const [demandCrop, setDemandCrop] = useState<CropType>('tomato');
  const [demandGrade, setDemandGrade] = useState<string>('A');
  const [demandQty, setDemandQty] = useState<string>('10');
  const [demandMaxPrice, setDemandMaxPrice] = useState<string>('2800');
  const [demandDest, setDemandDest] = useState<string>('APMC-PUNE');
  const [demandNeededBy, setDemandNeededBy] = useState<string>('');
  const [demandNotes, setDemandNotes] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [cancelDemandTarget, setCancelDemandTarget] = useState<BuyerDemandRecord | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [cons, ords, dems, acts] = await Promise.all([
        shelfZeroApi.listConsignments(undefined, { availableOnly: true }),
        shelfZeroApi.listBuyerOrders(),
        shelfZeroApi.listBuyerDemands(),
        shelfZeroApi.listUnifiedActivity(25),
      ]);
      setConsignments(cons);
      setOrders(ords);
      setDemands(dems);
      setActivity(acts);
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('Could not load buyer page.', 'खरेदीचे पान उघडले नाही.', 'खरीद पेज नहीं खुल सका।')));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, tickCount]);

  const handleOpenOfferModal = (con: ConsignmentRecord) => {
    const remQ = con.remaining_qty_q ?? con.total_qty_q;
    setOfferRates((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] ?? '',
    }));
    setOfferQtys((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || String(remQ),
    }));
    setOfferTerms((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] ?? '',
    }));
    setModalError(null);
    setOfferModalCon(con);
  };

  const handlePlaceOrder = async (con: ConsignmentRecord) => {
    const maxRemQ = con.remaining_qty_q ?? con.total_qty_q;
    const rate = Number(offerRates[con.consignment_id] || '');
    const qty = Number(offerQtys[con.consignment_id] || String(maxRemQ));
    if (!offerRates[con.consignment_id] || Number.isNaN(rate) || rate <= 0 || Number.isNaN(qty) || qty <= 0 || qty > maxRemQ) {
      setModalError(
        w(
          l3(
            'Enter your price per quintal and a quantity up to {max}.',
            'प्रति क्विंटल दर आणि {max} पर्यंत वजन टाका.',
            'प्रति क्विंटल भाव और {max} तक वज़न डालें।',
          ),
          { max: weight(maxRemQ) },
        ),
      );
      return;
    }
    setBusyKey(`ord-${con.consignment_id}`);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      const created = await shelfZeroApi.createBuyerOrder(con.consignment_id, {
        buyer_id: buyerOrgId,
        agreed_rate_inr_q: rate,
        agreed_qty_q: qty,
        terms: offerTerms[con.consignment_id] || 'Grade-checked arrival settlement',
      });
      setOfferModalCon(null);
      setNotice(
        w(
          l3(
            'Offer sent for {q} at {rate} a quintal.',
            '{q} साठी {rate} प्रति क्विंटलची ऑफर पाठवली.',
            '{q} के लिए {rate} प्रति क्विंटल का ऑफ़र भेज दिया।',
          ),
          { q: weight(created.agreed_qty_q), rate: money(created.agreed_rate_inr_q) },
        ),
      );
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setModalError(e instanceof Error ? e.message : w(l3('Could not send your offer.', 'ऑफर पाठवता आली नाही.', 'ऑफ़र नहीं भेजा जा सका।')));
    } finally {
      setBusyKey(null);
    }
  };

  const handleOrderConfirm = async (
    order: BuyerOrderRecord,
    targetStatus: 'COMPLETED' | 'PARTIALLY_FULFILLED' | 'DISPUTED' | 'CANCELLED',
  ) => {
    const rawQty = receivedQtys[order.order_id];
    const recQty = rawQty !== undefined && rawQty !== '' ? Number(rawQty) : order.agreed_qty_q;
    const notes = disputeNotes[order.order_id] || '';
    if (targetStatus === 'DISPUTED' && !notes.trim()) {
      setError(
        w(
          l3(
            'Please write what is wrong with the weight or quality first.',
            'कृपया आधी वजन किंवा मालाबद्दलची अडचण लिहा.',
            'कृपया पहले वज़न या गुणवत्ता की दिक्कत लिखें।',
          ),
        ),
      );
      return;
    }
    setBusyKey(`upd-${order.order_id}`);
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.updateBuyerOrder(order.order_id, {
        status: targetStatus,
        received_qty_q: targetStatus === 'CANCELLED' ? undefined : recQty,
        discrepancy_notes: notes,
      });
      setExpandedOrderId(null);
      setNotice(
        w(l3('Order {id} updated: {status}.', 'ऑर्डर {id} बदलली: {status}.', 'ऑर्डर {id} अपडेट हुआ: {status}।'), {
          id: updated.order_id,
          status: statusText(t, updated.status),
        }),
      );
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('Could not update order.', 'ऑर्डर बदलता आली नाही.', 'ऑर्डर अपडेट नहीं हुआ।')));
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(demandQty);
    const maxPrice = Number(demandMaxPrice);
    if (Number.isNaN(qty) || qty <= 0 || Number.isNaN(maxPrice) || maxPrice <= 0) {
      setError(
        w(
          l3(
            'Enter a valid quantity and highest price per quintal.',
            'योग्य वजन आणि कमाल भाव टाका.',
            'सही वज़न और ज़्यादा से ज़्यादा भाव डालें।',
          ),
        ),
      );
      return;
    }
    setBusyKey('create-demand');
    setError(null);
    setNotice(null);
    try {
      const created = await shelfZeroApi.createBuyerDemand({
        crop: demandCrop,
        grade: demandGrade,
        qty_q: qty,
        max_price_inr_q: maxPrice,
        destination_id: demandDest,
        needed_by: demandNeededBy.trim() || 'Within 24 hours',
        notes: demandNotes,
      });
      setDemandNotes('');
      setNotice(
        w(l3('Posted request for {q} {crop}.', '{q} {crop} साठी मागणी टाकली.', '{q} {crop} की माँग भेज दी।'), {
          q: weight(created.qty_q),
          crop: crop(created.crop),
        }),
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : w(l3('Could not post request.', 'मागणी टाकता आली नाही.', 'माँग नहीं भेजी जा सकी।')));
    } finally {
      setBusyKey(null);
    }
  };

  const handleCloseDemand = async (demandId: string, status: string) => {
    setBusyKey(`dem-${demandId}`);
    setError(null);
    try {
      await shelfZeroApi.updateBuyerDemand(demandId, { status });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : w(l3('Could not update request.', 'मागणी बदलता आली नाही.', 'माँग अपडेट नहीं हुई।')));
    } finally {
      setBusyKey(null);
    }
  };

  const availableConsignments = useMemo(
    () =>
      consignments.filter(
        (c) =>
          (c.procurement_eligible ?? true) &&
          ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(c.status) &&
          (c.remaining_qty_q ?? c.total_qty_q) > 0.05,
      ),
    [consignments],
  );

  const filteredConsignments = useMemo(
    () =>
      availableConsignments.filter((c) => cropFilter === 'all' || c.crop === cropFilter),
    [availableConsignments, cropFilter],
  );

  const openOrders = orders.filter((o) =>
    ['OFFER_PENDING', 'ACCEPTED', 'IN_TRANSIT', 'PARTIALLY_FULFILLED'].includes(o.status),
  );
  const completedOrders = orders.filter((o) => o.status === 'COMPLETED');

  if (loading) {
    return (
      <div className="w-full space-y-5 p-4 sm:p-6">
        <SkeletonCard rows={6} />
      </div>
    );
  }

  const arriving = orders.filter((o) => o.status === 'IN_TRANSIT').length;
  const next: NextStepProps = arriving > 0
    ? {
        icon: 'truck',
        urgent: true,
        title: arriving === 1
          ? w(l3('1 order is coming to you', '१ ऑर्डर तुमच्याकडे येत आहे', '1 ऑर्डर आपके पास आ रहा है'))
          : w(l3('{n} orders are coming to you', '{n} ऑर्डर तुमच्याकडे येत आहेत', '{n} ऑर्डर आपके पास आ रहे हैं'), { n: num(arriving) }),
        text: w(l3('When it arrives, weigh it and confirm. Then farmers get paid.', 'आल्यावर वजन करा आणि नोंदवा. मग शेतकऱ्यांना पैसे मिळतात.', 'आने पर तौलें और पुष्टि करें। फिर किसानों को पैसे मिलते हैं।')),
        action: { label: w(l3('See my orders', 'माझ्या ऑर्डर पहा', 'मेरे ऑर्डर देखें')), onClick: () => { setDeskSection('orders'); showList(); } },
      }
    : availableConsignments.length > 0
      ? {
          icon: 'store',
          urgent: true,
          title: w(l3('{q} of crops are ready to buy', '{q} पीक खरेदीसाठी तयार आहे', '{q} फसल खरीदने के लिए तैयार है'), {
            q: weight(availableConsignments.reduce((acc, c) => acc + (c.remaining_qty_q ?? c.total_qty_q), 0)),
          }),
          text: w(l3('Pick one and offer your price.', 'एक निवडा आणि तुमचा भाव सांगा.', 'एक चुनें और अपना भाव बताएँ।')),
          action: { label: w(l3('See the crops', 'पिके पहा', 'फसलें देखें')), onClick: () => { setDeskSection('supply'); showList(); } },
        }
      : openOrders.length > 0
        ? {
            icon: 'clock',
            title: openOrders.length === 1
              ? w(l3('1 order is in progress', '१ ऑर्डर सुरू आहे', '1 ऑर्डर चल रहा है'))
              : w(l3('{n} orders are in progress', '{n} ऑर्डर सुरू आहेत', '{n} ऑर्डर चल रहे हैं'), { n: num(openOrders.length) }),
            text: w(l3('See who has said yes and what is left.', 'कोणी होकार दिला आणि काय बाकी आहे ते पहा.', 'देखें किसने हाँ कहा और क्या बाकी है।')),
            action: { label: w(l3('See my orders', 'माझ्या ऑर्डर पहा', 'मेरे ऑर्डर देखें')), onClick: () => { setDeskSection('orders'); showList(); } },
          }
        : {
            icon: 'store',
            title: w(l3('Tell farmers what you need', 'तुम्हाला काय हवे ते शेतकऱ्यांना सांगा', 'किसानों को बताएँ आपको क्या चाहिए')),
            text: w(l3('Write the crop, weight and price you want.', 'पीक, वजन आणि हवा तो भाव लिहा.', 'फसल, वज़न और मनचाहा भाव लिखें।')),
            action: { label: w(l3('Ask for a crop', 'पीक मागा', 'फसल माँगें')), onClick: () => { setDeskSection('supply'); showList(); } },
          };

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        action={
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              to="/matching"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-moss hover:text-moss"
            >
              <span>{w(l3('Find crops', 'पिके शोधा', 'फसलें खोजें'))}</span>
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
            <Button variant="secondary" onClick={() => void loadAll()}>
              {w(l3('Refresh', 'पुन्हा लोड', 'रिफ़्रेश'))}
            </Button>
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner
          tone="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}

      <NextStep {...next} />
      <WelcomeRoad />

      {/* Editorial Procurement Banner + Summary Strip */}
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden bg-moss-dark px-6 py-5 text-white">
          <img
            src="/images/wholesale-buyer-crates.jpg"
            alt="Fresh tomatoes, onions, and potatoes in wholesale crates"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-55 sm:w-2/3"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-moss-dark via-moss-dark/90 to-moss-dark/25" />
          <div className="relative z-10 max-w-xl">
            <div className="text-xs font-bold text-marigold">
              {w(l3('Crops from checked farmers', 'नोंदणीकृत शेतकरी माल', 'जाँचे हुए किसानों की फसल'))}
            </div>
            <div className="mt-0.5 text-xl font-bold sm:text-2xl">
              {authSession?.farmer_name ?? buyerProfile?.name ?? w(l3('Buyer Desk', 'खरेदी कक्ष', 'खरीद डेस्क'))}
            </div>
            <p className="mt-0.5 text-xs text-white/85">
              {w(l3('See the quality, offer your price, and check where it came from.', 'दर्जा पहा, भाव सांगा आणि पीक कुठून आले ते तपासा.', 'गुणवत्ता देखें, भाव बताएँ और जानें फसल कहाँ से आई।'))}
            </p>
          </div>
          <Link
            to="/matching"
            className="relative z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-marigold px-4 text-sm font-bold text-on-marigold shadow-xs transition-colors hover:bg-marigold-light"
          >
            <span>{w(l3('Find crops', 'पिके शोधा', 'फसलें खोजें'))}</span>
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4 sm:divide-y-0">
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Ready to buy', 'खरेदीसाठी तयार', 'खरीदने के लिए तैयार'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">{num(availableConsignments.length)}</div>
            <div className="text-xs text-ink-muted">
              {weight(availableConsignments.reduce((acc, c) => acc + (c.remaining_qty_q ?? c.total_qty_q), 0))}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('What I asked for', 'माझ्या मागण्या', 'मेरी माँगें'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
              {num(demands.filter((d) => d.status === 'OPEN').length)}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Open orders', 'चालू ऑर्डर', 'चालू ऑर्डर'))}
            </div>
            <div className={`mt-1 sz-num text-2xl font-extrabold ${openOrders.length > 0 ? 'text-ochre' : 'text-ink'}`}>
              {num(openOrders.length)}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-xs font-semibold text-ink-muted">
              {w(l3('Received', 'मिळालेल्या ऑर्डर', 'मिली ऑर्डर'))}
            </div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">{num(completedOrders.length)}</div>
          </div>
        </div>
      </section>

      <div id="work-list" className="scroll-mt-24" />
      <Tabs
        variant="underline"
        ariaLabel={w(l3('Buyer sections', 'खरेदी विभाग', 'खरीद अनुभाग'))}
        activeId={deskSection}
        onChange={(id) => setDeskSection(id as 'supply' | 'orders' | 'activity')}
        items={[
          { id: 'supply', label: w(l3('Crops to buy', 'खरेदीसाठी पिके', 'खरीदने की फसलें')), badge: availableConsignments.length },
          { id: 'orders', label: w(l3('My orders', 'माझ्या ऑर्डर', 'मेरे ऑर्डर')), badge: orders.length },
          { id: 'activity', label: w(l3('Recent updates', 'ताज्या नोंदी', 'हाल के अपडेट')), badge: activity.length },
        ]}
      />

      {deskSection === 'supply' && (
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Available Pooled Supply Catalog */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-bold text-ink">
                {w(l3('Ready crop bundles ({n})', 'तयार पिकांचे गट ({n})', 'तैयार फसल बंडल ({n})'), { n: num(filteredConsignments.length) })}
              </h2>
              <p className="text-xs text-ink-muted">
                {w(l3('Graded loads from farmer companies. Each crop has a checkable QR record.', 'शेतकरी कंपनीचे निवडलेले माल. प्रत्येक पिकाची QR नोंद पाहता येते.', 'किसान कंपनी से चुने हुए लोड। हर फसल का QR रिकॉर्ड देख सकते हैं।'))}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                value={supplyViewMode}
                onChange={setSupplyViewMode}
                ariaLabel={w(l3('View mode', 'पाहण्याची पद्धत', 'देखने का तरीका'))}
                options={[
                  { id: 'cards', label: w(l3('Cards', 'कार्ड', 'कार्ड')) },
                  { id: 'table', label: w(l3('Table', 'तक्ता', 'तालिका')) },
                ]}
              />
              <Tabs
                variant="segmented"
                activeId={cropFilter}
                onChange={(id) => setCropFilter(id as 'all' | CropType)}
                ariaLabel={w(l3('Filter by crop', 'पिकानुसार गाळा', 'फसल के अनुसार छाँटें'))}
                items={[
                  { id: 'all', label: w(l3('All', 'सर्व', 'सब')) },
                  { id: 'tomato', label: crop('tomato') },
                  { id: 'onion', label: crop('onion') },
                  { id: 'potato', label: crop('potato') },
                ]}
              />
            </div>
          </div>

          {filteredConsignments.length === 0 ? (
            <EmptyState
              title={w(l3('No ready crop bundles here right now', 'सध्या इथे तयार पिकांचे गट नाहीत', 'अभी यहाँ तैयार फसल बंडल नहीं हैं'))}
              description={w(
                l3(
                  'Use the request form to tell farmer companies what you need, or browse single crops.',
                  'मागणी फॉर्ममध्ये तुम्हाला काय हवे ते सांगा, किंवा एकेरी पिके पहा.',
                  'माँग फ़ॉर्म में बताएँ आपको क्या चाहिए, या अकेली फसलें देखें।',
                ),
              )}
              action={
                <Link
                  to="/matching"
                  className="inline-flex min-h-[44px] items-center rounded-md bg-moss px-4 text-sm font-semibold text-on-moss transition-colors hover:bg-moss-dark"
                >
                  {w(l3('Find single crops', 'एकेरी पिके शोधा', 'अकेली फसलें खोजें'))}
                </Link>
              }
            />
          ) : supplyViewMode === 'table' ? (
            <DataTable
              rows={filteredConsignments}
              rowKey={(c) => c.consignment_id}
              pageSize={8}
              caption={w(l3('Ready crop bundles', 'तयार पिकांचे गट', 'तैयार फसल बंडल'))}
              emptyTitle={w(l3('No ready crop bundles', 'तयार पिकांचे गट नाहीत', 'तैयार फसल बंडल नहीं'))}
              columns={[
                {
                  key: 'crop',
                  header: w(l3('Crop', 'पीक', 'फसल')),
                  sortValue: (c) => c.crop,
                  render: (c) => (
                    <div>
                      <div className="font-bold text-ink">{crop(c.crop)} · Grade {c.grade}</div>
                      <div className="font-mono text-xs text-ink-muted">{c.consignment_id}</div>
                    </div>
                  ),
                },
                {
                  key: 'qty',
                  header: w(l3('Weight left', 'शिल्लक वजन', 'बचा वज़न')),
                  align: 'right',
                  sortValue: (c) => c.remaining_qty_q ?? c.total_qty_q,
                  render: (c) => (
                    <span className="sz-num font-bold text-moss">
                      {weight(c.remaining_qty_q ?? c.total_qty_q)}
                    </span>
                  ),
                },
                {
                  key: 'destination',
                  header: w(l3('Where / when', 'कुठे / कधी', 'कहाँ / कब')),
                  sortValue: (c) => c.destination_id,
                  render: (c) => (
                    <div className="text-xs">
                      <div className="font-semibold text-ink">{placeName(lang, c.destination_id, c.destination_id)}</div>
                      <div className="text-ink-muted">{c.target_window}</div>
                    </div>
                  ),
                },
                {
                  key: 'lots',
                  header: w(l3('Farmers', 'शेतकरी', 'किसान')),
                  align: 'right',
                  sortValue: (c) => c.items.length,
                  render: (c) => <span className="tabular-nums text-xs">{num(c.items.length)}</span>,
                },
                {
                  key: 'action',
                  header: w(l3('Offer', 'ऑफर', 'ऑफ़र')),
                  align: 'right',
                  render: (c) => {
                    const remQ = c.remaining_qty_q ?? c.total_qty_q;
                    const canBid =
                      (c.procurement_eligible ?? true) &&
                      ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(c.status) &&
                      remQ > 0.05;
                    return (
                      <Button
                        size="sm"
                        variant={canBid ? 'primary' : 'secondary'}
                        disabled={!canBid || busyKey === `ord-${c.consignment_id}`}
                        onClick={() => handleOpenOfferModal(c)}
                      >
                        {w(l3('Offer', 'ऑफर', 'ऑफ़र'))}
                      </Button>
                    );
                  },
                },
              ]}
            />
          ) : (
            <div className="space-y-4">
              {filteredConsignments.map((con) => {
                const remQ = con.remaining_qty_q ?? con.total_qty_q;
                const canBid =
                  (con.procurement_eligible ?? true) &&
                  ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(con.status) &&
                  remQ > 0.05;
                return (
                  <article
                    key={con.consignment_id}
                    className="flex flex-col justify-between rounded-lg bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <CropVisual crop={con.crop} size="lg" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-heading text-lg font-bold text-ink">
                                {crop(con.crop)} · <span className="sz-num">{weight(remQ)}</span>
                              </h3>
                              <StatusPill
                                status={con.status === 'READY_FOR_BUYER' ? 'GREEN' : 'AMBER'}
                                label={statusText(t, con.status)}
                              />
                            </div>
                            <p className="mt-0.5 text-xs font-semibold text-ink-muted">
                              Grade {con.grade} · {placeName(lang, con.destination_id, con.destination_id)} · {con.target_window}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-ink-muted">{con.consignment_id}</p>
                          </div>
                        </div>
                      </div>

                      {con.items.length > 0 && (
                        <div className="mt-4 rounded-md bg-wash/75 p-3">
                          <div className="text-xs font-bold text-ink-muted">
                            {w(l3('From {n} farm lots (tap to check QR record)', '{n} शेतकऱ्यांचे पीक (QR पाहण्यासाठी दाबा)', '{n} किसान लॉट (QR देखने के लिए दबाएँ)'), { n: num(con.items.length) })}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {con.items.map((it) => (
                              <Link
                                key={it.item_id}
                                to={`/public/verify/${encodeURIComponent(it.lot_id)}`}
                                className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-moss hover:text-moss-dark"
                                title={w(l3('Check public QR record', 'QR नोंद पहा', 'QR रिकॉर्ड देखें'))}
                              >
                                <Icon name="shield" className="h-3.5 w-3.5 text-moss" />
                                <span>{it.farmer_name}</span>
                                <span className="font-mono text-xs text-ink-muted">({weight(it.allocated_qty_q)})</span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3.5">
                      <span className="text-xs text-ink-muted">
                        {w(l3('You can bid for part or all of this bundle.', 'तुम्ही पूर्ण किंवा अर्ध्या मालासाठी ऑफर देऊ शकता.', 'आप पूरे या आधे बंडल के लिए ऑफ़र दे सकते हैं।'))}
                      </span>
                      <Button
                        variant={canBid ? 'primary' : 'secondary'}
                        disabled={!canBid || busyKey === `ord-${con.consignment_id}`}
                        onClick={() => handleOpenOfferModal(con)}
                      >
                        {w(l3('Make offer', 'ऑफर द्या', 'ऑफ़र दें'))}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Compact Active / Recent Orders Preview right beneath Supply */}
          {orders.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-base font-bold text-ink">
                  {w(l3('Latest orders ({n})', 'अलीकडच्या ऑर्डर ({n})', 'हाल के ऑर्डर ({n})'), { n: num(orders.length) })}
                </h3>
                <button
                  type="button"
                  onClick={() => setDeskSection('orders')}
                  className="text-xs font-bold text-moss hover:underline"
                >
                  {w(l3('See all orders', 'सर्व ऑर्डर पहा', 'सारे ऑर्डर देखें'))}
                </button>
              </div>
              {orders.slice(0, 3).map((ord) => (
                <div
                  key={ord.order_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface px-4 py-3 shadow-xs ring-1 ring-inset ring-border/70"
                >
                  <div className="flex items-center gap-3">
                    <CropVisual crop={ord.crop} size="sm" />
                    <div>
                      <div className="text-sm font-bold text-ink">
                        {crop(ord.crop)} · <span className="sz-num">{weight(ord.agreed_qty_q)} · {money(ord.agreed_rate_inr_q)}/q</span>
                      </div>
                      <div className="text-xs text-ink-muted">
                        <span className="font-mono">{ord.order_id}</span> · <span className="sz-num">{money(ord.agreed_qty_q * ord.agreed_rate_inr_q)}</span>
                      </div>
                    </div>
                  </div>
                  <StatusPill
                    status={
                      ord.status === 'COMPLETED'
                        ? 'GREEN'
                        : ord.status === 'DISPUTED' || ord.status === 'CANCELLED'
                          ? 'RED'
                          : 'AMBER'
                    }
                    label={statusText(t, ord.status)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right 5 Cols: Sticky Demand Spec Sheet & Posted Specs */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
          <Card
            title={w(l3('Tell companies what you need', 'तुम्हाला काय हवे ते सांगा', 'बताएँ आपको क्या चाहिए'))}
            subtitle={w(l3('Farmer companies will group matching crops for you.', 'शेतकरी कंपन्या तुमच्यासाठी योग्य पिके गोळा करतील.', 'किसान कंपनियाँ आपके लिए सही फसलें जुटाएँगी।'))}
          >
            <form onSubmit={(e) => void handleCreateDemand(e)} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label={w(l3('Crop', 'पीक', 'फसल'))}
                  value={demandCrop}
                  onChange={(e) => setDemandCrop(e.target.value as CropType)}
                  options={[
                    { value: 'tomato', label: crop('tomato') },
                    { value: 'onion', label: crop('onion') },
                    { value: 'potato', label: crop('potato') },
                  ]}
                />
                <Select
                  label={w(l3('Min grade', 'किमान प्रत', 'न्यूनतम ग्रेड'))}
                  value={demandGrade}
                  onChange={(e) => setDemandGrade(e.target.value)}
                  options={[
                    { value: 'A', label: w(l3('Grade A', 'प्रत अ', 'ग्रेड A')) },
                    { value: 'B', label: w(l3('Grade B', 'प्रत ब', 'ग्रेड B')) },
                    { value: 'C', label: w(l3('Grade C', 'प्रत क', 'ग्रेड C')) },
                  ]}
                />
                <Input
                  label={w(l3('How much (q)', 'वजन (क्विं.)', 'वज़न (क्विं.)'))}
                  type="number"
                  min="1"
                  step="0.5"
                  value={demandQty}
                  onChange={(e) => setDemandQty(e.target.value)}
                />
                <Input
                  label={w(l3('Highest rate (₹/q)', 'कमाल दर (₹/क्विं.)', 'अधिकतम भाव (₹/क्विं.)'))}
                  type="number"
                  min="100"
                  step="50"
                  value={demandMaxPrice}
                  onChange={(e) => setDemandMaxPrice(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label={w(l3('Delivery place', 'पोहोचवण्याचे ठिकाण', 'पहुँचाने की जगह'))}
                  value={demandDest}
                  onChange={(e) => setDemandDest(e.target.value)}
                  options={markets.map((m) => ({ value: m.market_id, label: placeName(lang, m.market_id, m.name) }))}
                />
                <Input
                  label={w(l3('Needed by', 'कधीपर्यंत हवे', 'कब तक चाहिए'))}
                  type="text"
                  placeholder={w(l3('For example, within 24 hours', 'उदा. २४ तासांत', 'जैसे, 24 घंटे में'))}
                  value={demandNeededBy}
                  onChange={(e) => setDemandNeededBy(e.target.value)}
                />
              </div>

              <Input
                label={w(l3('Packing or quality notes', 'पॅकिंग किंवा दर्जा सूचना', 'पैकिंग या गुणवत्ता नोट'))}
                type="text"
                placeholder={w(l3('For example, plastic crates', 'उदा. प्लास्टिक क्रेटमध्ये', 'जैसे, प्लास्टिक क्रेट में'))}
                value={demandNotes}
                onChange={(e) => setDemandNotes(e.target.value)}
              />

              <Button type="submit" variant="primary" className="w-full" loading={busyKey === 'create-demand'} disabled={busyKey === 'create-demand'}>
                {w(l3('Post requirement', 'मागणी टाका', 'माँग भेजें'))}
              </Button>
            </form>
          </Card>

          <Card title={w(l3('What I asked for ({n})', 'माझ्या मागण्या ({n})', 'मेरी माँगें ({n})'), { n: num(demands.length) })}>
            {demands.length === 0 ? (
              <EmptyState
                title={w(l3('No requests posted yet', 'अजून कोणतीही मागणी नाही', 'अभी कोई माँग नहीं है'))}
                description={w(l3('Post what you need above so local farmer companies can prepare a bundle.', 'वर मागणी टाका म्हणजे स्थानिक कंपन्या पीक गोळा करतील.', 'ऊपर माँग लिखें ताकि स्थानीय कंपनियाँ फसल जुटाएँ।'))}
              />
            ) : (
              <div className="space-y-2.5">
                {demands.map((d) => (
                  <div
                    key={d.demand_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-wash/75 p-3.5 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                        <span>
                          {crop(d.crop)} · {weight(d.qty_q)} ({gradeText(t, d.grade)}) ≤ {w(l3('{rate} per quintal', '{rate} प्रति क्विंटल', '{rate} प्रति क्विंटल'), { rate: money(d.max_price_inr_q) })}
                        </span>
                        <StatusPill
                          status={d.status === 'OPEN' ? 'GREEN' : d.status === 'CANCELLED' ? 'RED' : 'AMBER'}
                          label={statusText(t, d.status)}
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {placeName(lang, d.destination_id, d.destination_id)} · {d.needed_by.includes('T') ? dayTime(d.needed_by) : d.needed_by}
                      </p>
                    </div>
                    {d.status === 'OPEN' && (
                      <div className="flex gap-2">
                        <Button
                          variant="secondary"
                          disabled={busyKey === `dem-${d.demand_id}`}
                          onClick={() => void handleCloseDemand(d.demand_id, 'FULFILLED')}
                        >
                          {w(l3('Mark done', 'पूर्ण झाले', 'पूरा हुआ'))}
                        </Button>
                        <Button
                          variant="warn"
                          disabled={busyKey === `dem-${d.demand_id}`}
                          onClick={() => setCancelDemandTarget(d)}
                        >
                          {w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </aside>
      </div>
      )}

      {deskSection === 'orders' && (
      <Card
        title={w(l3('My orders ({n})', 'माझ्या ऑर्डर ({n})', 'मेरे ऑर्डर ({n})'), { n: num(orders.length) })}
        subtitle={w(l3('Check the weight when the crop arrives, then confirm or note any problem.', 'पीक आल्यावर वजन तपासा आणि नोंद करा.', 'फसल आने पर वज़न जाँचें और पुष्टि करें या समस्या लिखें।'))}
      >
        {orders.length === 0 ? (
          <EmptyState
            title={w(l3('No orders yet', 'अजून ऑर्डर नाहीत', 'अभी कोई ऑर्डर नहीं है'))}
            description={w(l3('Pick a crop bundle in Crops to buy and send an offer.', 'खरेदीसाठी पिके मधून गट निवडा आणि ऑफर पाठवा.', 'खरीदने की फसलें में से बंडल चुनें और ऑफ़र भेजें।'))}
          />
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const isFinal = ['COMPLETED', 'DISPUTED', 'CANCELLED', 'REJECTED'].includes(ord.status);
              const canConfirmReceipt = ['ACCEPTED', 'PARTIALLY_FULFILLED'].includes(ord.status);
              const isPendingApproval = ord.status === 'OFFER_PENDING';
              const isExpanded = expandedOrderId === ord.order_id;
              const nextLine =
                ord.status === 'OFFER_PENDING'
                  ? w(l3('Waiting for the farmer company to say yes or no.', 'शेतकरी कंपनीच्या उत्तराची वाट पाहत आहोत.', 'किसान कंपनी के जवाब का इंतज़ार है।'))
                  : ord.status === 'ACCEPTED' || ord.status === 'PARTIALLY_FULFILLED'
                    ? w(l3('When the crop arrives, check the weight and confirm below.', 'माल आल्यावर वजन तपासा आणि खाली नोंद करा.', 'माल आने पर वज़न जाँचें और नीचे पुष्टि करें।'))
                    : ord.status === 'COMPLETED'
                      ? w(l3('Confirmed received. Nothing more to do.', 'माल मिळाल्याची नोंद पूर्ण.', 'माल मिलने की पुष्टि हो गई।'))
                      : ord.status === 'DISPUTED'
                        ? w(l3('Problem reported. ShelfZero will review it.', 'तक्रार नोंदवली. ShelfZero तपासेल.', 'दिक्कत दर्ज हुई। ShelfZero जाँचेगा।'))
                        : '';
              return (
                <div
                  key={ord.order_id}
                  className="rounded-md border border-border/80 bg-bg/50 p-4 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CropVisual crop={ord.crop} size="sm" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-base font-bold text-ink">
                            {crop(ord.crop)} · {weight(ord.agreed_qty_q)} · {money(ord.agreed_rate_inr_q)}/q
                          </span>
                          <StatusPill
                            status={
                              ord.status === 'COMPLETED'
                                ? 'GREEN'
                                : ord.status === 'DISPUTED' || ord.status === 'CANCELLED'
                                  ? 'RED'
                                  : 'AMBER'
                            }
                            label={statusText(t, ord.status)}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          <span className="font-mono">{ord.order_id}</span> · {ord.consignment_id} ·{' '}
                          <strong className="text-ink">{money(ord.agreed_qty_q * ord.agreed_rate_inr_q)}</strong>
                          {ord.terms ? ` · ${ord.terms}` : ''}
                        </p>
                        {nextLine && (
                          <p className={`mt-1 text-sm font-semibold ${canConfirmReceipt || isPendingApproval ? 'text-ochre' : 'text-moss-dark'}`}>
                            {nextLine}
                          </p>
                        )}
                      </div>
                    </div>

                    {isPendingApproval && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-sm border border-ochre/40 bg-ochre-tint px-3 py-1.5 text-xs font-semibold text-ochre">
                          {w(l3('Waiting for company answer', 'कंपनीच्या उत्तराची वाट', 'कंपनी के जवाब का इंतज़ार'))}
                        </span>
                        <Button
                          variant="secondary"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'CANCELLED')}
                        >
                          {w(l3('Take back offer', 'ऑफर परत घ्या', 'ऑफ़र वापस लें'))}
                        </Button>
                      </div>
                    )}

                      {canConfirmReceipt && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="lg"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'COMPLETED')}
                        >
                          {w(l3('Confirm all received ({q})', 'सर्व मिळाले ({q})', 'सब मिल गया ({q})'), { q: weight(ord.agreed_qty_q) })}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setExpandedOrderId((prev) => (prev === ord.order_id ? null : ord.order_id))
                          }
                        >
                          {isExpanded
                            ? w(l3('Close', 'बंद करा', 'बंद करें'))
                            : w(l3('Short or damaged?', 'कमी किंवा खराब माल?', 'कम या खराब माल?'))}
                        </Button>
                      </div>
                    )}
                  </div>

                  {isExpanded && canConfirmReceipt && !isFinal && (
                    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-12 sm:items-end">
                      <label className="block sm:col-span-3">
                        <span className="text-xs font-semibold text-ink-muted">{w(l3('Weight received (q)', 'मिळालेले वजन (क्विं.)', 'मिला वज़न (क्विं.)'))}</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          max={ord.agreed_qty_q}
                          placeholder={String(ord.agreed_qty_q)}
                          value={receivedQtys[ord.order_id] ?? String(ord.agreed_qty_q)}
                          onChange={(e) =>
                            setReceivedQtys((p) => ({ ...p, [ord.order_id]: e.target.value }))
                          }
                          className="mt-1 min-h-[42px] w-full rounded-sm border border-border bg-surface px-3 text-sm text-ink"
                        />
                      </label>
                      <label className="block sm:col-span-5">
                        <span className="text-xs font-semibold text-ink-muted">{w(l3('What was wrong?', 'काय अडचण आली?', 'क्या दिक्कत थी?'))}</span>
                        <input
                          type="text"
                          placeholder={w(l3('Needed if weight is short or crop is damaged', 'वजन कमी किंवा माल खराब असल्यास लिहा', 'वज़न कम या माल खराब हो तो लिखें'))}
                          value={disputeNotes[ord.order_id] ?? ''}
                          onChange={(e) =>
                            setDisputeNotes((p) => ({ ...p, [ord.order_id]: e.target.value }))
                          }
                          className="mt-1 min-h-[42px] w-full rounded-sm border border-border bg-surface px-3 text-sm text-ink"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2 sm:col-span-4 sm:justify-end">
                        <Button
                          variant="secondary"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'PARTIALLY_FULFILLED')}
                        >
                          {w(l3('Part received', 'अर्धा माल आला', 'आधा माल मिला'))}
                        </Button>
                        <Button
                          variant="warn"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'DISPUTED')}
                        >
                          {w(l3('Report problem', 'तक्रार करा', 'दिक्कत लिखें'))}
                        </Button>
                        <Button
                          variant="danger"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'CANCELLED')}
                        >
                          {w(l3('Cancel order', 'ऑर्डर रद्द करा', 'ऑर्डर रद्द करें'))}
                        </Button>
                      </div>
                    </div>
                  )}

                  {ord.discrepancy_notes && (
                    <p className="mt-2 rounded-sm bg-ochre-tint/40 px-3 py-1.5 text-xs font-medium text-soil">
                      Inspection Note: {ord.discrepancy_notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
      )}

      {deskSection === 'activity' && (
      <Card title={w(l3('Recent updates ({n})', 'ताज्या नोंदी ({n})', 'हाल के अपडेट ({n})'), { n: num(activity.length) })}>
        <DataTable
          rows={activity}
          rowKey={(ev) => ev.event_id}
          pageSize={8}
          caption={w(l3('Recent updates', 'ताज्या नोंदी', 'हाल के अपडेट'))}
          emptyTitle={w(l3('No updates yet', 'अजून नोंदी नाहीत', 'अभी कोई अपडेट नहीं'))}
          emptyDescription={w(l3('Offers, replies, and deliveries will appear here.', 'ऑफर, उत्तरे आणि डिलिव्हरी इथे दिसतील.', 'ऑफ़र, जवाब और डिलीवरी यहाँ दिखेंगे।'))}
          columns={[
            {
              key: 'stage',
              header: w(l3('Step', 'टप्पा', 'कदम')),
              sortValue: (ev) => stageText(t, ev.event_type),
              render: (ev) => (
                <span className="inline-flex rounded-xs bg-moss-tint px-2 py-0.5 text-xs font-semibold text-moss">
                  {stageText(t, ev.event_type)}
                </span>
              ),
            },
            {
              key: 'details',
              header: w(l3('What happened', 'काय झाले', 'क्या हुआ')),
              sortValue: (ev) => ev.details,
              render: (ev) => <span className="text-xs text-ink">{historyLine(t, ev.details)}</span>,
            },
            {
              key: 'ts',
              header: w(l3('When', 'कधी', 'कब')),
              align: 'right',
              sortValue: (ev) => ev.ts,
              render: (ev) => <span className="font-mono text-xs text-ink-muted">{dayTime(ev.ts)}</span>,
            },
          ]}
        />
      </Card>
      )}

      {/* Offer Customization & Economics Confirmation Modal */}
      {offerModalCon && (
        <Modal
          open={Boolean(offerModalCon)}
          closeDisabled={busyKey === `ord-${offerModalCon.consignment_id}`}
          onClose={() => {
            if (busyKey !== `ord-${offerModalCon.consignment_id}`) {
              setModalError(null);
              setOfferModalCon(null);
            }
          }}
          title={w(l3('Make an offer — {crop}', 'ऑफर द्या — {crop}', 'ऑफ़र दें — {crop}'), { crop: crop(offerModalCon.crop) })}
        >
          <div className="p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-border/60 pb-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-ink">
                  {w(l3('Make an offer — {crop}', 'ऑफर द्या — {crop}', 'ऑफ़र दें — {crop}'), { crop: crop(offerModalCon.crop) })}
                </h2>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {weight(offerModalCon.remaining_qty_q ?? offerModalCon.total_qty_q)} · {gradeText(t, offerModalCon.grade)} → {placeName(lang, offerModalCon.destination_id, offerModalCon.destination_id)}
                </p>
              </div>
              <ModalCloseButton onClick={() => setOfferModalCon(null)} />
            </div>
            {modalError && <ErrorState variant="inline" message={modalError} className="mb-4" />}
            {(() => {
            const conId = offerModalCon.consignment_id;
            const maxRemQ = offerModalCon.remaining_qty_q ?? offerModalCon.total_qty_q;
            const bidQty = Number(offerQtys[conId] || maxRemQ) || 0;
            const bidRate = Number(offerRates[conId] || 0) || 0;
            const totalOfferInr = Math.round(bidQty * bidRate);
            return (
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-md bg-bg p-3.5">
                  <CropVisual crop={offerModalCon.crop} size="md" />
                  <div>
                    <div className="text-sm font-bold text-ink">
                      {crop(offerModalCon.crop)} · {weight(maxRemQ)}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {offerModalCon.target_window} · {num(offerModalCon.items.length)} {w(l3('farm lots', 'शेतकरी लॉट', 'किसान लॉट'))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label={w(l3('How much (q)', 'वजन (क्विं.)', 'वज़न (क्विं.)'))}
                    type="number"
                    min="0.5"
                    step="0.5"
                    max={maxRemQ}
                    value={offerQtys[conId] ?? String(maxRemQ)}
                    onChange={(e) =>
                      setOfferQtys((p) => ({ ...p, [conId]: e.target.value }))
                    }
                  />
                  <Input
                    label={w(l3('Your rate (₹/q)', 'तुमचा दर (₹/क्विं.)', 'आपका भाव (₹/क्विं.)'))}
                    type="number"
                    min="100"
                    step="50"
                    placeholder={w(l3('Enter ₹ per quintal', '₹ प्रति क्विंटल टाका', '₹ प्रति क्विंटल लिखें'))}
                    value={offerRates[conId] ?? ''}
                    onChange={(e) =>
                      setOfferRates((p) => ({ ...p, [conId]: e.target.value }))
                    }
                  />
                </div>

                <Input
                  label={w(l3('Terms or notes', 'अटी किंवा सूचना', 'शर्तें या नोट'))}
                  type="text"
                  placeholder={w(l3('For example, check grade on arrival', 'उदा. आल्यावर प्रत तपासून पेमेंट', 'जैसे, आने पर ग्रेड जाँच कर भुगतान'))}
                  value={offerTerms[conId] ?? ''}
                  onChange={(e) =>
                    setOfferTerms((p) => ({ ...p, [conId]: e.target.value }))
                  }
                />

                <div className="flex items-center justify-between rounded-md border border-moss/25 bg-moss-tint/60 p-3.5">
                  <span className="text-sm font-semibold text-moss-dark">
                    {w(l3('Total offer value', 'एकूण रक्कम', 'कुल रकम'))}
                  </span>
                  <span className="font-heading text-xl font-extrabold text-moss-dark tabular-nums">
                    {money(totalOfferInr)}
                  </span>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button variant="secondary" disabled={busyKey === `ord-${conId}`} onClick={() => setOfferModalCon(null)}>
                    {w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}
                  </Button>
                  <Button
                    variant="primary"
                    loading={busyKey === `ord-${conId}`}
                    disabled={busyKey === `ord-${conId}`}
                    onClick={() => void handlePlaceOrder(offerModalCon)}
                  >
                    {w(l3('Send offer', 'ऑफर पाठवा', 'ऑफ़र भेजें'))}
                  </Button>
                </div>
              </div>
            );
          })()}
          </div>
        </Modal>
      )}

      {cancelDemandTarget && (
        <ConfirmationDialog
          open={Boolean(cancelDemandTarget)}
          onClose={() => setCancelDemandTarget(null)}
          onConfirm={async () => {
            await handleCloseDemand(cancelDemandTarget.demand_id, 'CANCELLED');
            setCancelDemandTarget(null);
          }}
          title={w(l3('Cancel this request?', 'ही मागणी रद्द करायची?', 'यह माँग रद्द करें?'))}
          message={`${crop(cancelDemandTarget.crop)} · ${weight(cancelDemandTarget.qty_q)}`}
          confirmLabel={w(l3('Yes, cancel', 'हो, रद्द करा', 'हाँ, रद्द करें'))}
          cancelLabel={w(l3('Keep open', 'चालू ठेवा', 'चालू रखें'))}
          variant="warn"
          loading={busyKey === `dem-${cancelDemandTarget.demand_id}`}
        />
      )}
    </div>
  );
};
