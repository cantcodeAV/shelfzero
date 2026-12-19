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
    HARVEST_LOGGED: { en: 'Harvest Logged', mr: 'काढणी नोंदवली', hi: 'फसल दर्ज हुई' },
    STORAGE_BOOKED: { en: 'Storage Reserved', mr: 'गोदाम आरक्षित', hi: 'स्टोरेज आरक्षित' },
    STORAGE_BOOKING_REQUESTED: { en: 'Storage Request Sent', mr: 'गोदाम विनंती पाठवली', hi: 'स्टोरेज अनुरोध भेजा गया' },
    STORAGE_ASSIGNED: { en: 'Storage Reserved', mr: 'गोदाम आरक्षित', hi: 'स्टोरेज आरक्षित' },
    INV_STORAGE_CHAMBER_RESERVED: { en: 'Storage Chamber Reserved', mr: 'गोदाम कक्ष आरक्षित', hi: 'स्टोरेज कक्ष आरक्षित' },
    STORAGE_RECEIVED: { en: 'Received in Storage', mr: 'गोदामात जमा', hi: 'स्टोरेज में प्राप्त' },
    STORAGE_RELEASED: { en: 'Released from Storage', mr: 'गोदामातून बाहेर', hi: 'स्टोरेज से निकाला गया' },
    COLLECTION_REQUESTED: { en: 'Collection Requested', mr: 'संकलन विनंती', hi: 'संग्रह अनुरोध' },
    COLLECTION_ACCEPTED: { en: 'Collection Accepted', mr: 'संकलन मंजूर', hi: 'संग्रह स्वीकृत' },
    COLLECTED: { en: 'Collected by Aggregator', mr: 'गटाने संकलित केले', hi: 'समूह द्वारा एकत्रित' },
    CONSIGNMENT_CREATED: { en: 'Pooled into Consignment', mr: 'गट खेप तयार', hi: 'कंसाइनमेंट तैयार' },
    BUYER_ORDER_CREATED: { en: 'Buyer Bid Submitted', mr: 'खरेदीदार बोली नोंदवली', hi: 'खरीदार बोली दर्ज' },
    BUYER_ORDER_ACCEPTED: { en: 'Buyer Bid Accepted', mr: 'खरेदीदार बोली मंजूर', hi: 'खरीदार बोली स्वीकृत' },
    BUYER_ORDER_COMPLETED: { en: 'Delivery Confirmed by Buyer', mr: 'खरेदीदार पावती निश्चित', hi: 'खरीदार द्वारा डिलीवरी पक्की' },
    ORDER_COMPLETED: { en: 'Delivery Confirmed by Buyer', mr: 'खरेदीदार पावती निश्चित', hi: 'खरीदार द्वारा डिलीवरी पक्की' },
    TRIP_ASSIGNED: { en: 'Transport Assigned', mr: 'वाहतूक ठरली', hi: 'ट्रक तय हुआ' },
    TRIP_DISPATCHED: { en: 'Dispatched for Delivery', mr: 'वितरणासाठी रवाना', hi: 'डिलीवरी के लिए रवाना' },
    TRIP_PICKED_UP: { en: 'Picked Up by Transporter', mr: 'वाहतूकदाराने उचलले', hi: 'ट्रांसपोर्टर ने उठाया' },
    TRIP_IN_TRANSIT: { en: 'In Transit', mr: 'प्रवासात आहे', hi: 'मार्ग में है' },
    TRIP_DELIVERED: { en: 'Delivered to Buyer', mr: 'खरेदीदाराकडे पोहोचले', hi: 'खरीदार को डिलीवर' },
    IN_STORAGE: { en: 'In Storage', mr: 'गोदामात सुरक्षित', hi: 'स्टोरेज में सुरक्षित' },
    POOLED_DISPATCH: { en: 'Shared Truck Planned', mr: 'सामायिक ट्रक नियोजित', hi: 'साझा ट्रक तय' },
    POOL_DISPATCHED: { en: 'Shared Truck Planned', mr: 'सामायिक ट्रक नियोजित', hi: 'साझा ट्रक तय' },
    PLAN_CONFIRMED: { en: 'Farmer Plan Confirmed', mr: 'शेतकरी योजना निश्चित', hi: 'किसान योजना पक्की' },
    IN_TRANSIT: { en: 'On the Way', mr: 'रस्त्यावर आहे', hi: 'रास्ते में है' },
    IN_TRANSIT_DISPATCHED: { en: 'Dispatched in Transit', mr: 'प्रवासासाठी रवाना', hi: 'रवाना किया गया' },
    CRISIS_DETECTED: { en: 'Freshness Alert', mr: 'ताजेपणा इशारा', hi: 'ताज़गी चेतावनी' },
    INV_HARVEST_REGISTERED: { en: 'Harvest Added to Ledger', mr: 'काढणी खात्यात नोंदवली', hi: 'फसल खाते में दर्ज' },
    INV_RESERVED: { en: 'Stock Reserved', mr: 'साठा आरक्षित', hi: 'स्टॉक आरक्षित' },
    INV_ALLOCATED: { en: 'Consignment Stock Allocated', mr: 'खेप साठा वाटप', hi: 'कंसाइनमेंट स्टॉक आवंटित' },
    INV_CONSIGNMENT_ALLOCATED: { en: 'Consignment Stock Allocated', mr: 'खेप साठा वाटप', hi: 'कंसाइनमेंट स्टॉक आवंटित' },
    INV_TRANSPORT_TRIP_RESERVED: { en: 'Shared Truck Space Reserved', mr: 'सामायिक ट्रक जागा आरक्षित', hi: 'साझा ट्रक जगह आरक्षित' },
    SHARED_TRUCK_REQUESTED: { en: 'Transport Request Sent', mr: 'वाहतूक विनंती पाठवली', hi: 'परिवहन अनुरोध भेजा गया' },
    INV_DISPATCHED: { en: 'Dispatched for Delivery', mr: 'वितरणासाठी रवाना', hi: 'डिलीवरी के लिए रवाना' },
    INV_DELIVERED: { en: 'Delivered & Settled', mr: 'पोहोचले व हिशोब पूर्ण', hi: 'डिलीवर व हिसाब पूरा' },
    RESCUE_TIER_1: { en: 'Moved to Nearby Market', mr: 'जवळच्या बाजारात वळवले', hi: 'नजदीकी मंडी में भेजा गया' },
    RESCUE_TIER_1_APPROVED: { en: 'Crop Rescue Plan Approved', mr: 'पीक बचाव योजना मंजूर', hi: 'फसल बचाव योजना स्वीकृत' },
    RESCUE_TIER_2: { en: 'Sold to Nearby Buyer', mr: 'जवळच्या खरेदीदाराला विकले', hi: 'नजदीकी खरीदार को बेचा' },
    RESCUE_TIER_2_APPROVED: { en: 'Buyer Rescue Plan Approved', mr: 'खरेदीदार बचाव योजना मंजूर', hi: 'खरीदार बचाव योजना स्वीकृत' },
    RESCUE_TIER_3: { en: 'Sent to Processing Plant', mr: 'प्रक्रिया प्रकल्पाकडे पाठवले', hi: 'प्रोसेसिंग प्लांट को भेजा गया' },
    RESCUE_TIER_3_APPROVED: { en: 'Processor Salvage Approved', mr: 'प्रक्रिया प्रकल्प बचाव मंजूर', hi: 'प्रोसेसिंग बचाव स्वीकृत' },
    RESCUE_TIER_4: { en: 'Donated to Food Bank', mr: 'अन्न बँकेला दान केले', hi: 'फूड बैंक को दान किया गया' },
    RESCUE_TIER_4_APPROVED: { en: 'Food Bank Donation Approved', mr: 'अन्न बँक दान मंजूर', hi: 'फूड बैंक दान स्वीकृत' },
  };
  const found = MAP[stage];
  if (found) return found[language];
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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
