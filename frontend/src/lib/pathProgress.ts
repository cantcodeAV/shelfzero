import { shelfZeroApi } from '../services/api';
import type { ProductRole } from '../types/shelfzero';
import { l3, type L3 } from './words';

/** Where the work of a company, buyer, store, driver or network team stands right now. */
export interface Progress {
  /** The step that needs them first, counted from 1. The steps are the ones in howItWorks.ts. */
  at: number;
  /** Jobs waiting at each step. */
  waiting: number[];
  text: L3;
  /** Fills {n} in the text. */
  n?: number;
  go: { label: L3; to: string };
  urgent?: boolean;
}

const ANSWER = l3('Answer now', 'आता उत्तर द्या', 'अभी जवाब दें');
const ORDERS = l3('See my orders', 'माझ्या ऑर्डर पहा', 'मेरे ऑर्डर देखें');
const ASKED: [L3, L3] = [
  l3('1 farmer is waiting for your yes or no.', '१ शेतकरी तुमच्या हो किंवा नाहीची वाट पाहत आहे.', '1 किसान आपके हाँ या ना का इंतज़ार कर रहा है।'),
  l3('{n} farmers are waiting for your yes or no.', '{n} शेतकरी तुमच्या हो किंवा नाहीची वाट पाहत आहेत.', '{n} किसान आपके हाँ या ना का इंतज़ार कर रहे हैं।'),
];
const count = (n: number, [one, more]: [L3, L3]) => ({ n, text: n === 1 ? one : more });

async function aggregator(org: string): Promise<Progress> {
  const [listings, orders, settlements] = await Promise.all([
    shelfZeroApi.getAggregatorListings(org),
    shelfZeroApi.listBuyerOrders().catch(() => []),
    shelfZeroApi.listSettlements().catch(() => []),
  ]);
  const asked = listings.filter((l) => l.status === 'LISTED').length;
  const pickup = listings.filter((l) => l.status === 'ACCEPTED').length;
  const stock = listings.filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK').length;
  const settled = new Set(settlements.map((s) => s.order_id));
  const unpaid =
    settlements.filter((s) => s.status !== 'PAID').length +
    orders.filter((o) => o.status === 'COMPLETED' && !settled.has(o.order_id)).length;
  const waiting = [asked, pickup + stock, unpaid];

  if (asked) return { at: 1, waiting, urgent: true, ...count(asked, ASKED), go: { label: ANSWER, to: '/agg/listings' } };
  if (pickup)
    return {
      at: 2,
      waiting,
      urgent: true,
      ...count(pickup, [
        l3('1 crop is waiting for pickup.', '१ पीक उचलायचे आहे.', '1 फसल उठानी है।'),
        l3('{n} crops are waiting for pickup.', '{n} पिके उचलायची आहेत.', '{n} फसलें उठानी हैं।'),
      ]),
      go: { label: l3('See the pickup', 'उचलायचे पीक पहा', 'उठाने की फसल देखें'), to: '/agg/listings' },
    };
  if (unpaid)
    return {
      at: 3,
      waiting,
      urgent: true,
      ...count(unpaid, [
        l3('1 sale is done. Its farmers are waiting for money.', '१ विक्री झाली. त्यातील शेतकरी पैशांची वाट पाहत आहेत.', '1 बिक्री हो गई। उसके किसान पैसे का इंतज़ार कर रहे हैं।'),
        l3('{n} sales are done. Their farmers are waiting for money.', '{n} विक्री झाल्या. त्यातील शेतकरी पैशांची वाट पाहत आहेत.', '{n} बिक्री हो गईं। उनके किसान पैसे का इंतज़ार कर रहे हैं।'),
      ]),
      go: { label: l3('Pay the farmers', 'शेतकऱ्यांना पैसे द्या', 'किसानों को भुगतान करें'), to: '/aggregator' },
    };
  if (stock)
    return {
      at: 2,
      waiting,
      text: l3('You have crops in stock. Put them in one load for a buyer.', 'तुमच्याकडे पिके आहेत. खरेदीदारासाठी एका भारात घाला.', 'आपके पास फसलें हैं। खरीदार के लिए एक लोड में रखें।'),
      go: { label: l3('Sell to buyers', 'खरेदीदारांना विका', 'खरीदारों को बेचें'), to: '/aggregator' },
    };
  return {
    at: 1,
    waiting,
    text: l3('No one is waiting. New requests from farmers will come here.', 'कोणीही वाट पाहत नाही. शेतकऱ्यांच्या नव्या विनंत्या इथे येतील.', 'कोई इंतज़ार में नहीं है। किसानों के नए अनुरोध यहाँ आएँगे।'),
    go: { label: l3('See requests', 'विनंत्या पहा', 'अनुरोध देखें'), to: '/agg/listings' },
  };
}

async function buyer(): Promise<Progress> {
  const [loads, orders] = await Promise.all([
    shelfZeroApi.listConsignments(undefined, { availableOnly: true }),
    shelfZeroApi.listBuyerOrders().catch(() => []),
  ]);
  const ready = loads.filter(
    (c) =>
      (c.procurement_eligible ?? true) &&
      ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(c.status) &&
      (c.remaining_qty_q ?? c.total_qty_q) > 0.05,
  ).length;
  const coming = orders.filter((o) => o.status === 'IN_TRANSIT').length;
  const open = orders.filter((o) => ['OFFER_PENDING', 'ACCEPTED', 'PARTIALLY_FULFILLED'].includes(o.status)).length;
  const waiting = [0, ready, coming];

  if (coming)
    return {
      at: 3,
      waiting,
      urgent: true,
      ...count(coming, [
        l3('1 order is coming to you. Weigh it when it arrives, then confirm.', '१ ऑर्डर तुमच्याकडे येत आहे. आल्यावर वजन करा आणि नोंदवा.', '1 ऑर्डर आपके पास आ रहा है। आने पर तौलें और पुष्टि करें।'),
        l3('{n} orders are coming to you. Weigh each one when it arrives, then confirm.', '{n} ऑर्डर तुमच्याकडे येत आहेत. आल्यावर वजन करा आणि नोंदवा.', '{n} ऑर्डर आपके पास आ रहे हैं। आने पर तौलें और पुष्टि करें।'),
      ]),
      go: { label: ORDERS, to: '/buyer' },
    };
  if (ready)
    return {
      at: 2,
      waiting,
      ...count(ready, [
        l3('1 load is ready to buy. Offer your price.', '१ भार खरेदीसाठी तयार आहे. तुमचा भाव सांगा.', '1 लोड खरीदने के लिए तैयार है। अपना भाव बताएँ।'),
        l3('{n} loads are ready to buy. Pick one and offer your price.', '{n} भार खरेदीसाठी तयार आहेत. एक निवडा आणि भाव सांगा.', '{n} लोड खरीदने के लिए तैयार हैं। एक चुनें और भाव बताएँ।'),
      ]),
      go: { label: l3('See the crops', 'पिके पहा', 'फसलें देखें'), to: '/buyer' },
    };
  if (open)
    return {
      at: 2,
      waiting,
      text: l3('Your offer is sent. The farmer company will answer.', 'तुमची ऑफर पाठवली. शेतकरी कंपनी उत्तर देईल.', 'आपका ऑफ़र भेज दिया। किसान कंपनी जवाब देगी।'),
      go: { label: ORDERS, to: '/buyer' },
    };
  return {
    at: 1,
    waiting,
    text: l3('Tell farmers the crop, weight and price you want.', 'हवे ते पीक, वजन आणि भाव शेतकऱ्यांना सांगा.', 'किसानों को फसल, वज़न और भाव बताएँ।'),
    go: { label: l3('Ask for a crop', 'पीक मागा', 'फसल माँगें'), to: '/buyer' },
  };
}

async function storage(hub: string): Promise<Progress> {
  const [mine, all] = await Promise.all([
    shelfZeroApi.getHubBookings(hub),
    shelfZeroApi.listStorageBookings().catch(() => []),
  ]);
  // The same booking can be written in both books. Count it once, as the bookings page does.
  const shared = all.filter((b) => b.hub_id === hub);
  const keys = new Set(shared.map((b) => `${b.lot_id}:${Number(b.requested_qty_q).toFixed(1)}`));
  const states: string[] = [
    ...shared.map((b) => b.status),
    ...mine.filter((b) => !keys.has(`${b.lot_id}:${Number(b.quantity_q).toFixed(1)}`)).map((b) => b.status),
  ];
  const n = (...s: string[]) => states.filter((x) => s.includes(x)).length;
  const asked = n('REQUESTED');
  const coming = n('APPROVED', 'BOOKED');
  const kept = n('STORED', 'RECEIVED_IN_STORAGE', 'RELEASE_REQUESTED');
  const waiting = [0, asked, coming + kept];
  const to = '/store/bookings';

  if (asked) return { at: 2, waiting, urgent: true, ...count(asked, ASKED), go: { label: ANSWER, to } };
  if (coming)
    return {
      at: 3,
      waiting,
      ...count(coming, [
        l3('1 crop is coming to you. Mark it when it arrives.', '१ पीक तुमच्याकडे येत आहे. आल्यावर नोंदवा.', '1 फसल आपके पास आ रही है। आने पर दर्ज करें।'),
        l3('{n} crops are coming to you. Mark each one when it arrives.', '{n} पिके तुमच्याकडे येत आहेत. आल्यावर नोंदवा.', '{n} फसलें आपके पास आ रही हैं। आने पर दर्ज करें।'),
      ]),
      go: { label: l3('See bookings', 'बुकिंग पहा', 'बुकिंग देखें'), to },
    };
  if (kept)
    return {
      at: 3,
      waiting,
      ...count(kept, [
        l3('You are keeping 1 crop. Mark it when the farmer takes it out.', 'तुम्ही १ पीक ठेवले आहे. शेतकरी नेईल तेव्हा नोंदवा.', 'आपने 1 फसल रखी है। किसान ले जाए तब दर्ज करें।'),
        l3('You are keeping {n} crops. Mark each one when the farmer takes it out.', 'तुम्ही {n} पिके ठेवली आहेत. शेतकरी नेईल तेव्हा नोंदवा.', 'आपने {n} फसलें रखी हैं। किसान ले जाए तब दर्ज करें।'),
      ]),
      go: { label: l3('See stored crops', 'ठेवलेली पिके पहा', 'रखी फसलें देखें'), to },
    };
  return {
    at: 1,
    waiting,
    text: l3('Check your free space and price, so farmers can find you.', 'रिकामी जागा आणि दर तपासा, म्हणजे शेतकरी तुम्हाला शोधू शकतील.', 'खाली जगह और दाम जाँचें, ताकि किसान आपको ढूँढ सकें।'),
    go: { label: l3('My rooms', 'माझ्या खोल्या', 'मेरे कमरे'), to: '/store/details' },
  };
}

async function transport(owner: string): Promise<Progress> {
  const jobs = await shelfZeroApi.getOwnerTransportBookings(owner);
  const n = (s: string) => jobs.filter((b) => b.status === s).length;
  const asked = n('REQUESTED');
  const pickup = n('BOOKED');
  const moving = n('IN_TRANSIT');
  const waiting = [0, asked, pickup + moving];
  const to = '/transport/bookings';

  if (asked)
    return {
      at: 2,
      waiting,
      urgent: true,
      ...count(asked, [
        l3('1 farmer needs a truck. Say yes or no.', '१ शेतकऱ्याला ट्रक हवा आहे. हो किंवा नाही सांगा.', '1 किसान को ट्रक चाहिए। हाँ या ना बताएँ।'),
        l3('{n} farmers need a truck. Say yes or no to each one.', '{n} शेतकऱ्यांना ट्रक हवा आहे. प्रत्येकाला हो किंवा नाही सांगा.', '{n} किसानों को ट्रक चाहिए। हर एक को हाँ या ना बताएँ।'),
      ]),
      go: { label: ANSWER, to },
    };
  if (pickup)
    return {
      at: 3,
      waiting,
      urgent: true,
      ...count(pickup, [
        l3('1 load is ready to pick up.', '१ माल उचलायला तयार आहे.', '1 माल उठाने के लिए तैयार है।'),
        l3('{n} loads are ready to pick up.', '{n} माल उचलायला तयार आहेत.', '{n} माल उठाने के लिए तैयार हैं।'),
      ]),
      go: { label: l3('See the pickup', 'उचलायचा माल पहा', 'उठाने का माल देखें'), to },
    };
  if (moving)
    return {
      at: 3,
      waiting,
      ...count(moving, [
        l3('1 load is on the road. Tell us when it reaches.', '१ माल वाटेत आहे. पोहोचल्यावर सांगा.', '1 माल रास्ते में है। पहुँचने पर बताएँ।'),
        l3('{n} loads are on the road. Tell us when each one reaches.', '{n} माल वाटेत आहेत. पोहोचल्यावर सांगा.', '{n} माल रास्ते में हैं। पहुँचने पर बताएँ।'),
      ]),
      go: { label: l3('See the load', 'माल पहा', 'माल देखें'), to },
    };
  return {
    at: 1,
    waiting,
    text: l3('Going somewhere with empty space? Farmers on the way can fill it.', 'ट्रकमध्ये जागा रिकामी आहे? वाटेतील शेतकरी ती भरतील.', 'ट्रक में जगह खाली है? रास्ते के किसान उसे भर देंगे।'),
    go: { label: l3('Add a trip', 'फेरी जोडा', 'यात्रा जोड़ें'), to: '/transport/trips' },
  };
}

async function operator(): Promise<Progress> {
  const o = await shelfZeroApi.getOperatorOverview();
  const red = o.counts.freshness_risk_alerts ?? 0;
  const open = o.action_queue.length;
  const waiting = [red, open, 0];

  if (red)
    return {
      at: 1,
      waiting,
      urgent: true,
      ...count(red, [
        l3('1 crop will spoil soon.', '१ पीक लवकर खराब होईल.', '1 फसल जल्दी खराब होगी।'),
        l3('{n} crops will spoil soon.', '{n} पिके लवकर खराब होतील.', '{n} फसलें जल्दी खराब होंगी।'),
      ]),
      go: { label: l3('Save these crops', 'ही पिके वाचवा', 'ये फसलें बचाएँ'), to: '/rescue' },
    };
  if (open)
    return {
      at: 2,
      waiting,
      ...count(open, [
        l3('1 thing is waiting for help.', '१ काम मदतीची वाट पाहत आहे.', '1 काम को मदद चाहिए।'),
        l3('{n} things are waiting for help.', '{n} कामे मदतीची वाट पाहत आहेत.', '{n} कामों को मदद चाहिए।'),
      ]),
      go: { label: l3('See the list', 'यादी पहा', 'सूची देखें'), to: '/command' },
    };
  return {
    at: 3,
    waiting,
    text: l3('Everything is moving. No crop is spoiling.', 'सर्व सुरळीत आहे. कोणतेही पीक खराब होत नाही.', 'सब ठीक चल रहा है। कोई फसल खराब नहीं हो रही।'),
    go: { label: l3('See the results', 'निकाल पहा', 'नतीजे देखें'), to: '/analytics' },
  };
}

/** Farmers are not here: their path follows one crop, see path.tsx. */
export function workProgress(role: Exclude<ProductRole, 'farmer'>, org: string): Promise<Progress> {
  if (role === 'aggregator') return aggregator(org);
  if (role === 'buyer') return buyer();
  if (role === 'storage') return storage(org);
  if (role === 'transport') return transport(org);
  return operator();
}
