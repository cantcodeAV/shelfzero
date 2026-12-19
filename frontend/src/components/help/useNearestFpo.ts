import { useEffect, useState } from 'react';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo } from '../../types/shelfzero';

let cache: { key: string; rows: AggregatorInfo[] } | null = null;

/** The farmer company closest to this farmer: the person to call for help. */
export function useNearestFpo(): AggregatorInfo | null {
  const { authSession } = useShelfZeroState();
  const key = authSession?.farmer_id ?? '';
  const [rows, setRows] = useState<AggregatorInfo[]>(cache?.key === key ? cache.rows : []);

  useEffect(() => {
    if (!key || cache?.key === key) return;
    let live = true;
    shelfZeroApi
      .getAggregators()
      .then((r) => {
        cache = { key, rows: r };
        if (live) setRows(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [key]);

  return rows.reduce<AggregatorInfo | null>((best, a) => (!best || a.distance_km < best.distance_km ? a : best), null);
}
