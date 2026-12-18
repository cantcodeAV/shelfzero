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

export function friendlyStage(stage: string): string {
  const MAP: Record<string, string> = {
    HARVEST_LOGGED: 'Harvest Logged',
    STORAGE_BOOKED: 'Storage Reserved',
    STORAGE_ASSIGNED: 'Storage Reserved',
    STORAGE_RECEIVED: 'Received in Storage',
    STORAGE_RELEASED: 'Released from Storage',
    COLLECTION_REQUESTED: 'Collection Requested',
    COLLECTION_ACCEPTED: 'Collection Accepted',
    COLLECTED: 'Collected by Aggregator',
    CONSIGNMENT_CREATED: 'Pooled into Consignment',
    BUYER_ORDER_CREATED: 'Buyer Bid Submitted',
    BUYER_ORDER_ACCEPTED: 'Buyer Bid Accepted',
    BUYER_ORDER_COMPLETED: 'Delivery Confirmed by Buyer',
    ORDER_COMPLETED: 'Delivery Confirmed by Buyer',
    TRIP_ASSIGNED: 'Transport Assigned',
    TRIP_DISPATCHED: 'Dispatched for Delivery',
    TRIP_PICKED_UP: 'Picked Up by Transporter',
    TRIP_IN_TRANSIT: 'In Transit',
    TRIP_DELIVERED: 'Delivered to Buyer',
    IN_STORAGE: 'In Storage',
    POOLED_DISPATCH: 'Shared Truck Planned',
    POOL_DISPATCHED: 'Shared Truck Planned',
    PLAN_CONFIRMED: 'Farmer Plan Confirmed',
    IN_TRANSIT: 'On the Way',
    IN_TRANSIT_DISPATCHED: 'Dispatched in Transit',
    CRISIS_DETECTED: 'Freshness Alert',
    INV_HARVEST_REGISTERED: 'Harvest Added to Ledger',
    INV_RESERVED: 'Stock Reserved',
    INV_ALLOCATED: 'Consignment Stock Allocated',
    INV_CONSIGNMENT_ALLOCATED: 'Consignment Stock Allocated',
    INV_TRANSPORT_TRIP_RESERVED: 'Shared Truck Space Reserved',
    SHARED_TRUCK_REQUESTED: 'Transport Request Sent',
    INV_DISPATCHED: 'Dispatched for Delivery',
    INV_DELIVERED: 'Delivered & Settled',
    RESCUE_TIER_1: 'Moved to Nearby Market',
    RESCUE_TIER_1_APPROVED: 'Crop Rescue Plan Approved',
    RESCUE_TIER_2: 'Sold to Nearby Buyer',
    RESCUE_TIER_2_APPROVED: 'Buyer Rescue Plan Approved',
    RESCUE_TIER_3: 'Sent to Processing Plant',
    RESCUE_TIER_3_APPROVED: 'Processor Salvage Approved',
    RESCUE_TIER_4: 'Donated to Food Bank',
    RESCUE_TIER_4_APPROVED: 'Food Bank Donation Approved',
  };
  return MAP[stage] ?? stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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
