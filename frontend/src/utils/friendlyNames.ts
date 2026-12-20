import { placeName } from '../lib/places';
const PLACE_NAMES: Record<string, string> = {
  'APMC-PUNE': 'Pune Gultekdi Mandi',
  'APMC-MUM': 'Mumbai Vashi Mandi',
  'APMC-NSK': 'Nashik Mandi',
  'APMC-LSG': 'Lasalgaon Mandi',
  'HUB-PMP-01': 'Pimpalgaon Hub',
  'HUB-LSG-02': 'Lasalgaon Hub',
  'HUB-SNR-03': 'Sinnar Cold Store',
  'CHM-PMP-EVAP1': 'Pimpalgaon Evaporative Store',
  'CHM-PMP-ZECC1': 'Pimpalgaon Brick Cooler',
  'CHM-LSG-SOL1': 'Lasalgaon Solar Store',
  'CHM-LSG-AMB1': 'Lasalgaon Onion Chawl',
  'CHM-SNR-COLD1': 'Sinnar Cold Store',
  'HUB-DEMO-01': 'Pimpalgaon Cool & Evaporative Hub',
  'HUB-DEMO-02': 'Lasalgaon Onion & Solar Hub',
  'CHM-DEMO-1A': 'Evaporative Cool Chamber E1',
  'CHM-DEMO-1B': 'ZECC Clay Vault Z1',
  'CHM-DEMO-2A': 'Solar Cooling Vault S1',
  'CHM-DEMO-2B': 'Lasalgaon Dry Chawl A1',
  'FARM-DEMO-01': 'Pimpalgaon Baswant Farm',
  'FARM-DEMO-02': 'Lasalgaon Farm',
  'FARM-DEMO-03': 'Sinnar Farm',
  'VEH-DEMO-1A': 'Sahyadri Reefer Van #1',
  'VEH-DEMO-2A': 'Godavari Express Truck #2',
  'BUY-DEMO-01': 'Pune FreshMart & Hospitality',
  'BUY-DEMO-02': 'Mumbai Metro Foods & Exports',
  'AGG-DEMO-01': 'Sahyadri FPO Collective',
  'AGG-DEMO-02': 'Lasalgaon Kisan FPO',
  'TRK-01': 'Truck 1',
  'TRK-02': 'Truck 2',
  'TRK-03': 'Truck 3',
};

export function friendlyPlace(id?: string | null): string {
  if (id?.startsWith('TOWN-')) return placeName('en', id, id);
  if (!id) return '';
  if (PLACE_NAMES[id]) return PLACE_NAMES[id];
  if (id.startsWith('TRK-POOL-')) {
    return `Shared Truck ${id.replace('TRK-POOL-', '').replace(/^0+/, '') || '1'}`;
  }
  if (id.startsWith('TRK-')) {
    return `Truck ${id.replace('TRK-', '').replace(/^0+/, '') || '1'}`;
  }
  return id;
}

export function friendlyCrop(crop: string): string {
  return crop ? crop.charAt(0).toUpperCase() + crop.slice(1) : '';
}

export function friendlyStage(stage: string, language: 'en' | 'mr' | 'hi' = 'en'): string {
  const MAP: Record<string, { en: string; mr: string; hi: string }> = {
    HARVEST_LOGGED: { en: 'Crop added', mr: 'पीक नोंदवले', hi: 'फसल जोड़ी' },
    STORAGE_BOOKED: { en: 'Cool room booked', mr: 'थंड खोली ठरली', hi: 'ठंडा कमरा बुक हुआ' },
    STORAGE_BOOKING_REQUESTED: { en: 'Asked for a cool room', mr: 'थंड खोली मागितली', hi: 'ठंडा कमरा माँगा' },
    STORAGE_REQUESTED: { en: 'Asked for a cool room', mr: 'थंड खोली मागितली', hi: 'ठंडा कमरा माँगा' },
    STORAGE_APPROVED: { en: 'Cool room booked', mr: 'थंड खोली ठरली', hi: 'ठंडा कमरा बुक हुआ' },
    STORAGE_REJECTED: { en: 'No cool room', mr: 'थंड खोली मिळाली नाही', hi: 'ठंडा कमरा नहीं मिला' },
    STORAGE_CANCELLED: { en: 'Cool room cancelled', mr: 'थंड खोली रद्द', hi: 'ठंडा कमरा रद्द' },
    STORAGE_ASSIGNED: { en: 'Cool room booked', mr: 'थंड खोली ठरली', hi: 'ठंडा कमरा बुक हुआ' },
    INV_STORAGE_CHAMBER_RESERVED: { en: 'Cool room booked', mr: 'थंड खोली ठरली', hi: 'ठंडा कमरा बुक हुआ' },
    STORAGE_RECEIVED: { en: 'In the cool room', mr: 'थंड खोलीत ठेवले', hi: 'ठंडे कमरे में रखा' },
    STORAGE_RECEIVED_IN_STORAGE: { en: 'In the cool room', mr: 'थंड खोलीत ठेवले', hi: 'ठंडे कमरे में रखा' },
    STORAGE_RELEASED: { en: 'Out of the cool room', mr: 'थंड खोलीतून काढले', hi: 'ठंडे कमरे से निकाला' },
    COLLECTION_REQUESTED: { en: 'Pick-up asked', mr: 'पीक नेण्यास सांगितले', hi: 'फसल ले जाने को कहा' },
    COLLECTION_ACCEPTED: { en: 'Company said yes', mr: 'कंपनीने होकार दिला', hi: 'कंपनी ने हाँ कहा' },
    COLLECTION_COLLECTED: { en: 'Company picked it up', mr: 'कंपनीने पीक नेले', hi: 'कंपनी फसल ले गई' },
    COLLECTION_REJECTED: { en: 'Company said no', mr: 'कंपनीने नकार दिला', hi: 'कंपनी ने मना किया' },
    COLLECTED: { en: 'Company picked it up', mr: 'कंपनीने पीक नेले', hi: 'कंपनी फसल ले गई' },
    COLLECTED_BY_AGGREGATOR: { en: 'Company picked it up', mr: 'कंपनीने पीक नेले', hi: 'कंपनी फसल ले गई' },
    AGGREGATOR_ACCEPTED: { en: 'Company said yes', mr: 'कंपनीने होकार दिला', hi: 'कंपनी ने हाँ कहा' },
    LISTED_TO_AGGREGATOR: { en: 'Offered to a company', mr: 'कंपनीला दिले', hi: 'कंपनी को दी' },
    LISTING_CREATED: { en: 'Offered to a company', mr: 'कंपनीला दिले', hi: 'कंपनी को दी' },
    LISTING_ACCEPTED: { en: 'Company said yes', mr: 'कंपनीने होकार दिला', hi: 'कंपनी ने हाँ कहा' },
    LISTING_COLLECTED: { en: 'Company picked it up', mr: 'कंपनीने पीक नेले', hi: 'कंपनी फसल ले गई' },
    LISTING_REJECTED: { en: 'Company said no', mr: 'कंपनीने नकार दिला', hi: 'कंपनी ने मना किया' },
    LISTING_SOLD: { en: 'Sold', mr: 'विकले', hi: 'बिक गई' },
    SOLD_BY_AGGREGATOR: { en: 'Sold', mr: 'विकले', hi: 'बिक गई' },
    FARMER_ASKED: { en: 'Farmer was asked', mr: 'शेतकऱ्याला विचारले', hi: 'किसान से पूछा' },
    FARMER_SAID_YES: { en: 'Farmer said yes', mr: 'शेतकऱ्याने होकार दिला', hi: 'किसान ने हाँ कहा' },
    FARMER_SAID_NO: { en: 'Farmer said no', mr: 'शेतकऱ्याने नकार दिला', hi: 'किसान ने मना किया' },
    CONSIGNMENT_CREATED: { en: 'In a shared load', mr: 'एकत्र मालात ठेवले', hi: 'साझा माल में रखा' },
    BUYER_ORDER_CREATED: { en: 'Buyer made an offer', mr: 'खरेदीदाराने ऑफर दिली', hi: 'खरीदार ने पेशकश की' },
    BUYER_ORDER_ACCEPTED: { en: 'Offer accepted', mr: 'ऑफर स्वीकारली', hi: 'पेशकश मान ली' },
    BUYER_ORDER_REJECTED: { en: 'Offer not accepted', mr: 'ऑफर स्वीकारली नाही', hi: 'पेशकश नहीं मानी' },
    BUYER_ORDER_COMPLETED: { en: 'Buyer received it', mr: 'खरेदीदाराला मिळाले', hi: 'खरीदार को मिल गई' },
    ORDER_COMPLETED: { en: 'Buyer received it', mr: 'खरेदीदाराला मिळाले', hi: 'खरीदार को मिल गई' },
    SETTLEMENT_CREATED: { en: 'Money worked out', mr: 'पैशांचा हिशोब झाला', hi: 'पैसों का हिसाब हुआ' },
    PAYMENT_PAID: { en: 'Farmer paid', mr: 'शेतकऱ्याला पैसे दिले', hi: 'किसान को पैसे मिले' },
    PAYMENT_PARTIALLY_PAID: { en: 'Part of the money paid', mr: 'काही पैसे दिले', hi: 'कुछ पैसे दिए' },
    INSPECTION_RECORDED: { en: 'Quality checked', mr: 'दर्जा तपासला', hi: 'हालत जाँची' },
    TRIP_PLANNED: { en: 'Truck arranged', mr: 'ट्रक ठरला', hi: 'ट्रक तय हुआ' },
    TRIP_SCHEDULED: { en: 'Truck arranged', mr: 'ट्रक ठरला', hi: 'ट्रक तय हुआ' },
    TRIP_ASSIGNED: { en: 'Truck arranged', mr: 'ट्रक ठरला', hi: 'ट्रक तय हुआ' },
    TRIP_DISPATCHED: { en: 'On the road', mr: 'वाटेत', hi: 'रास्ते में' },
    TRIP_PICKED_UP: { en: 'Driver picked it up', mr: 'चालकाने पीक घेतले', hi: 'ड्राइवर ने फसल ली' },
    TRIP_IN_TRANSIT: { en: 'On the road', mr: 'वाटेत', hi: 'रास्ते में' },
    TRIP_ARRIVED: { en: 'Truck arrived', mr: 'ट्रक पोहोचला', hi: 'ट्रक पहुँचा' },
    TRIP_DELIVERED: { en: 'Reached the buyer', mr: 'खरेदीदाराकडे पोहोचले', hi: 'खरीदार के पास पहुँची' },
    IN_STORAGE: { en: 'In the cool room', mr: 'थंड खोलीत', hi: 'ठंडे कमरे में' },
    POOLED_DISPATCH: { en: 'Shared truck planned', mr: 'सामायिक ट्रक ठरला', hi: 'साझा ट्रक तय' },
    POOL_DISPATCHED: { en: 'Shared truck planned', mr: 'सामायिक ट्रक ठरला', hi: 'साझा ट्रक तय' },
    PLAN_CONFIRMED: { en: 'Farmer decided', mr: 'शेतकऱ्याने ठरवले', hi: 'किसान ने तय किया' },
    IN_TRANSIT: { en: 'On the road', mr: 'वाटेत', hi: 'रास्ते में' },
    IN_TRANSIT_DISPATCHED: { en: 'On the road', mr: 'वाटेत', hi: 'रास्ते में' },
    CRISIS_DETECTED: { en: 'Crop may spoil', mr: 'पीक खराब होऊ शकते', hi: 'फसल ख़राब हो सकती है' },
    INV_HARVEST_REGISTERED: { en: 'Crop added', mr: 'पीक नोंदवले', hi: 'फसल जोड़ी' },
    INV_RESERVED: { en: 'Kept aside', mr: 'बाजूला ठेवले', hi: 'अलग रखी' },
    INV_RESERVE: { en: 'Kept aside', mr: 'बाजूला ठेवले', hi: 'अलग रखी' },
    INV_RELEASE: { en: 'Free again', mr: 'पुन्हा मोकळे', hi: 'फिर से खाली' },
    INV_RELEASED: { en: 'Free again', mr: 'पुन्हा मोकळे', hi: 'फिर से खाली' },
    INV_ALLOCATED: { en: 'In a shared load', mr: 'एकत्र मालात ठेवले', hi: 'साझा माल में रखा' },
    INV_CONSIGNMENT_ALLOCATED: { en: 'In a shared load', mr: 'एकत्र मालात ठेवले', hi: 'साझा माल में रखा' },
    INV_TRANSPORT_TRIP_RESERVED: { en: 'Truck space booked', mr: 'ट्रकमध्ये जागा ठरली', hi: 'ट्रक में जगह बुक' },
    SHARED_TRUCK_REQUESTED: { en: 'Asked for a truck', mr: 'ट्रक मागितला', hi: 'ट्रक माँगा' },
    INV_DISPATCHED: { en: 'On the road', mr: 'वाटेत', hi: 'रास्ते में' },
    INV_DELIVERED: { en: 'Reached the buyer', mr: 'खरेदीदाराकडे पोहोचले', hi: 'खरीदार के पास पहुँची' },
    INV_SOLD: { en: 'Sold', mr: 'विकले', hi: 'बिक गई' },
    RESCUE_TIER_1: { en: 'Sent to a nearer market', mr: 'जवळच्या बाजारात पाठवले', hi: 'नज़दीकी मंडी भेजी' },
    RESCUE_TIER_1_APPROVED: { en: 'Sent to a nearer market', mr: 'जवळच्या बाजारात पाठवले', hi: 'नज़दीकी मंडी भेजी' },
    RESCUE_TIER_2: { en: 'Sold to a nearby buyer', mr: 'जवळच्या खरेदीदाराला विकले', hi: 'नज़दीकी खरीदार को बेची' },
    RESCUE_TIER_2_APPROVED: { en: 'Sold to a nearby buyer', mr: 'जवळच्या खरेदीदाराला विकले', hi: 'नज़दीकी खरीदार को बेची' },
    RESCUE_TIER_3: { en: 'Sent to a factory', mr: 'कारखान्यात पाठवले', hi: 'कारखाने भेजी' },
    RESCUE_TIER_3_APPROVED: { en: 'Sent to a factory', mr: 'कारखान्यात पाठवले', hi: 'कारखाने भेजी' },
    RESCUE_TIER_4: { en: 'Given to a food bank', mr: 'अन्न बँकेला दिले', hi: 'फ़ूड बैंक को दी' },
    RESCUE_TIER_4_APPROVED: { en: 'Given to a food bank', mr: 'अन्न बँकेला दिले', hi: 'फ़ूड बैंक को दी' },
  };
  const found = MAP[stage];
  if (found) return found[language];
  const plain = stage.replace(/^INV_/, '').replace(/_/g, ' ').toLowerCase();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

export function friendlyWarning(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('ethylene') && lower.includes('tomato') && lower.includes('potato')) {
    return 'Keep tomatoes and potatoes in separate rooms.';
  }
  if (lower.includes('ethylene')) {
    return 'Keep ripening crops separated from sensitive crops.';
  }
  if (lower.includes('wet-bulb') || lower.includes('stull')) {
    return 'High humidity today: water cooling is less effective.';
  }
  if (lower.includes('nasa power') || lower.includes('solar caas')) {
    return 'Good sunlight today: solar cooling is fully charged.';
  }
  if (lower.includes('chilling injury')) {
    return 'Too cold for tomatoes (below 10°C causes cold damage).';
  }
  if (lower.includes('odor') || lower.includes('onion')) {
    return 'Keep onions in a separate room so smell does not spread.';
  }
  return raw.replace(/—/g, ':');
}

export function friendlyDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function friendlyMessage(raw: string): string {
  return raw
    .replace(/ALERT\s*\[[^\]]+\]:\s*/gi, 'Urgent notice: ')
    .replace(/\[LOT-[A-Z0-9-]+\]/gi, '')
    .replace(/LOT-NSK-\d+/gi, 'your crop batch')
    .replace(/Compressor Fault/gi, 'Truck cooling stopped')
    .replace(/Recommended:\s*Tier\s*\d+\s*[—-]\s*[^->]+->\s*/gi, 'Suggested action: send to ')
    .replace(/Reply\s*'1'\s*to\s*APPROVE\.?/gi, 'Tap Confirm below to approve.')
    .replace(/APMC-PUNE/g, 'Pune Gultekdi Mandi')
    .replace(/APMC-MUM/g, 'Mumbai Vashi Mandi')
    .replace(/APMC-NSK/g, 'Nashik Mandi')
    .replace(/APMC-LSG/g, 'Lasalgaon Mandi')
    .replace(/CHM-PMP-EVAP1/g, 'Pimpalgaon Evaporative Store')
    .replace(/CHM-PMP-ZECC1/g, 'Pimpalgaon Brick Cooler')
    .replace(/CHM-LSG-SOL1/g, 'Lasalgaon Solar Store')
    .replace(/CHM-LSG-AMB1/g, 'Lasalgaon Onion Chawl')
    .replace(/CHM-SNR-COLD1/g, 'Sinnar Cold Store')
    .replace(/HUB-PMP-01/g, 'Pimpalgaon Hub')
    .replace(/HUB-LSG-02/g, 'Lasalgaon Hub')
    .replace(/HUB-SNR-03/g, 'Sinnar Cold Store')
    .replace(/TRK-POOL-(\d+)/g, 'Shared Truck $1')
    .replace(/TRK-(\d+)/g, 'Truck $1')
    .replace(/—/g, ':')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const STATUS_MAP: Record<string, string> = {
  REQUESTED: 'Requested',
  PENDING: 'Pending Approval',
  OFFER_PENDING: 'Offer Pending',
  ORDER_PENDING: 'Order Pending',
  ACCEPTED: 'Accepted',
  PARTIALLY_ACCEPTED: 'Partially Accepted',
  CONFIRMED: 'Confirmed',
  COLLECTED: 'Collected',
  IN_STOCK: 'In Stock',
  IN_STORAGE: 'Stored in Chamber',
  CONSOLIDATED: 'Pooled Consignment',
  IN_TRANSIT: 'In Transit',
  SCHEDULED: 'Scheduled',
  EN_ROUTE: 'En Route',
  DELIVERED: 'Delivered',
  COMPLETED: 'Completed',
  PARTIALLY_FULFILLED: 'Partial Delivery',
  DISPUTED: 'Quality Disputed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Declined',
  SOLD: 'Sold',
  SETTLED: 'Settled',
  PAID: 'Paid Out',
  OPEN: 'Open',
  CLOSED: 'Closed',
  CHECKED_IN: 'Checked In',
  CHECKED_OUT: 'Taken Out',
};

export function friendlyStatus(status?: string | null): string {
  if (!status) return '';
  const key = status.toUpperCase();
  if (STATUS_MAP[key]) return STATUS_MAP[key];
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
