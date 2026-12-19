import { useEffect, useState } from 'react';
import { shelfZeroApi } from '../../services/api';
import type { CropType, FarmerLanguage } from '../../types/shelfzero';

export interface CropRate {
  crop: CropType;
  median: number;
  min: number;
  max: number;
  minMarket: string;
  maxMarket: string;
  count: number;
  date: string;
}

interface GeoCounts {
  apmcs: number;
  cold: number;
}

const CROPS: CropType[] = ['tomato', 'onion', 'potato'];
const LOCALE: Record<FarmerLanguage, string> = { en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export const fmtDate = (iso: string, lang: FarmerLanguage): string => {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' });
};

const cleanSource = (raw: string): string => {
  if (!raw) return '';
  if (raw.includes('data.gov.in')) return 'data.gov.in — Government of India open data (APMC modal prices)';
  return raw.replace(/_/g, ' ');
};

/** Observed mandi prices for the three corridor crops, plus registry counts. */
export function useCorridorData() {
  const [rates, setRates] = useState<CropRate[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState('');
  const [source, setSource] = useState('');
  const [geo, setGeo] = useState<GeoCounts>({ apmcs: 82, cold: 77 });

  useEffect(() => {
    let alive = true;
    Promise.allSettled([...CROPS.map((c) => shelfZeroApi.getMandiIntelligence(c)), shelfZeroApi.getGeoInfrastructure()]).then(
      (results) => {
        if (!alive) return;
        const next: CropRate[] = [];
        let anyStale = false;
        let newest = '';
        let src = '';
        CROPS.forEach((crop, idx) => {
          const res = results[idx];
          if (res.status !== 'fulfilled') return;
          const payload = res.value as Record<string, unknown>;
          const list = (
            Array.isArray(payload.corridor_markets)
              ? payload.corridor_markets
              : Array.isArray(payload.market_comparisons)
                ? payload.market_comparisons
                : []
          ) as Record<string, unknown>[];
          const fresh = (payload.data_freshness as Record<string, unknown> | undefined) ?? {};
          const prov = (payload.provenance as Record<string, string> | undefined) ?? {};
          if (!src && prov.recent_market_spreads) src = prov.recent_market_spreads;
          if (fresh.is_stale === true) anyStale = true;
          const rows = list
            .map((m) => ({ market: String(m.market ?? ''), price: Number(m.modal_price_inr_q ?? 0), date: String(m.arrival_date ?? '') }))
            .filter((m) => Number.isFinite(m.price) && m.price > 0);
          if (!rows.length) return;
          const lo = rows.reduce((a, b) => (b.price < a.price ? b : a));
          const hi = rows.reduce((a, b) => (b.price > a.price ? b : a));
          const date = String(fresh.latest_arrival_date ?? rows[0].date ?? '');
          if (date > newest) newest = date;
          next.push({
            crop,
            median: median(rows.map((r) => r.price)),
            min: lo.price,
            max: hi.price,
            minMarket: lo.market,
            maxMarket: hi.market,
            count: rows.length,
            date,
          });
        });
        const geoRes = results[3];
        if (geoRes.status === 'fulfilled') {
          const counts = (geoRes.value as { counts?: Record<string, number> }).counts;
          if (counts) {
            setGeo({ apmcs: counts.verified_maharashtra_apmcs ?? 82, cold: counts.mofpi_mh_cold_chains ?? 77 });
          }
        }
        setRates(next);
        setStale(anyStale);
        setLatest(newest);
        setSource(cleanSource(src));
        setStatus(next.length ? 'ready' : 'error');
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  return { rates, status, stale, latest, source, geo };
}
