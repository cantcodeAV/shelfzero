import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { useShelfZeroState } from '../hooks';

/** Codes and numbers from the server. The sentences live in cropWords.ts, in three languages. */
export interface CropStep {
  code: string;
  state: 'done' | 'now' | 'next';
  ts: string | null;
}
export interface CropPlace {
  type: string;
  id: string;
  name: string;
  phone: string;
  area: string;
  km: number | null;
  lat: number | null;
  lng: number | null;
  sure?: boolean;
  room?: string;
  temp_c?: number;
  until?: string | null;
}
export interface CropMoney {
  kind: 'sale' | 'donation' | 'cost' | 'none';
  certainty?: 'estimate' | 'final';
  rate_inr_q?: number;
  gross_inr?: number;
  cuts_inr?: number;
  net_inr?: number;
  paid_inr?: number;
  left_inr?: number;
  per_day_inr?: number;
  status?: string;
}
export interface CropPerson {
  role: string;
  id: string;
  name: string;
  phone: string;
  area: string;
}
export interface CropPart {
  part_id: string;
  kind: 'group' | 'donation' | 'direct' | 'unsafe' | 'store' | 'truck';
  qty_q: number;
  state: 'your_answer' | 'held' | 'moving' | 'done';
  phase?: string;
  now: string | null;
  steps: CropStep[];
  with: CropPerson | null;
  place: CropPlace | null;
  driver: { name: string; phone: string; truck: string; eta: string | null; late?: boolean; late_reason?: string } | null;
  money: CropMoney;
  pickup_ts: string | null;
  waiting_on: string;
  can_cancel: boolean;
  asked_by: { role: string; name: string } | null;
  problem: { code: string; qty_q?: number; note?: string } | null;
  receipt?: { name: string; note: string } | null;
  still_possible?: boolean;
  days?: number;
  until?: string | null;
}
export interface CropView {
  lot_id: string;
  crop: string;
  grade: string;
  qty_q: number;
  village: string;
  harvest_ts: string | null;
  hours_left: number;
  risk: 'GREEN' | 'AMBER' | 'RED';
  keep: string;
  open_q: number;
  undecided_q: number;
  at: CropPlace | null;
  plan: { intent: 'sell' | 'store'; place: CropPlace; place_id: string; days: number; rate_inr_q: number | null; net_inr: number; saved_ts: string | null } | null;
  parts: CropPart[];
  headline: { code: string; part_id?: string; yours: boolean; urgent?: boolean };
  news: { code: string; name: string; qty_q: number; reason: string; ts: string }[];
  money: { due_inr: number; paid_inr: number };
  story?: { type: string; ts: string | null; role: string; entity: string }[];
}

export interface SellOption {
  key: string;
  kind: 'mandi' | 'buyer' | 'group' | 'factory' | 'food_bank' | 'animal_feed';
  how: 'plan' | 'group' | 'direct';
  id: string;
  name: string;
  area: string;
  phone: string;
  km: number | null;
  hours: number | null;
  rate_inr_q: number;
  gross_inr: number;
  truck_inr: number;
  loss_inr: number;
  net_inr: number;
  ok: boolean;
  why: 'too_far' | 'full' | 'not_safe' | null;
  truck_to: string | null;
  tier?: 2 | 3 | 4;
  price_date?: string;
  can_take_q?: number;
}
export interface SellOptions {
  lot_id: string;
  crop: string;
  grade: string;
  qty_q: number;
  hours_left: number;
  risk: string;
  price_date: string | null;
  price_age_days: number | null;
  price_old: boolean;
  options: SellOption[];
  wait: { days: number; ok: boolean; store_inr: number; net_inr: number; diff_inr: number; reason: string | null; mandi: string } | null;
}

const enc = encodeURIComponent;
export const cropsApi = {
  mine: () => apiRequest<CropView[]>('/api/farmer/crops'),
  track: (lot: string) => apiRequest<CropView>(`/api/lots/${enc(lot)}/track`),
  sellOptions: (lot: string, days = 3) => apiRequest<SellOptions>(`/api/lots/${enc(lot)}/sell-options?days=${days}`),
  answer: (lot: string, part: string, yes: boolean) =>
    apiRequest<CropView>(`/api/lots/${enc(lot)}/parts/${enc(part)}/answer`, { method: 'POST', body: JSON.stringify({ yes }) }),
  cancel: (lot: string, part: string) =>
    apiRequest<CropView>(`/api/lots/${enc(lot)}/parts/${enc(part)}/cancel`, { method: 'POST' }),
};

/** Loads on open, when the person comes back to the screen, and quietly every 20 seconds. */
export function useLive<T>(load: () => Promise<T>): {
  data: T | null;
  failed: boolean;
  loading: boolean;
  reload: () => Promise<void>;
  set: (value: T) => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    setLoading(true);
    void reload();
    const again = () => document.visibilityState === 'visible' && void reload();
    const timer = window.setInterval(again, 20000);
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('online', again);
    };
  }, [reload]);

  return { data, failed, loading, reload, set: setData };
}

export function useMyCrops() {
  const { activeFarmerId } = useShelfZeroState();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => cropsApi.mine(), [activeFarmerId]);
  return useLive(load);
}

export function useCrop(lotId: string) {
  const load = useCallback(() => cropsApi.track(lotId), [lotId]);
  return useLive(load);
}
