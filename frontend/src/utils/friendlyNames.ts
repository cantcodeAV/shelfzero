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
    IN_STORAGE: 'In Storage',
    POOLED_DISPATCH: 'Shared Truck Planned',
    POOL_DISPATCHED: 'Shared Truck Planned',
    PLAN_CONFIRMED: 'Farmer Plan Confirmed',
    IN_TRANSIT: 'On the Way',
    CRISIS_DETECTED: 'Freshness Alert',
    RESCUE_TIER_1: 'Moved to Nearby Market',
    RESCUE_TIER_2: 'Sold to Nearby Buyer',
    RESCUE_TIER_3: 'Sent to Processing Plant',
    RESCUE_TIER_4: 'Donated to Food Bank',
  };
  return MAP[stage] ?? stage.replace(/_/g, ' ');
}

