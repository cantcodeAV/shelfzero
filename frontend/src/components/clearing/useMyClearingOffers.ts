import { useCallback, useEffect, useRef, useState } from 'react';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerClearingOffer } from '../../types/clearing';

/** Loads the signed-in farmer's Sell Together offers and keeps them fresh with live state ticks. */
export function useMyClearingOffers(enabled: boolean) {
  const { tickCount, refreshState } = useShelfZeroState();
  const [offers, setOffers] = useState<FarmerClearingOffer[]>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    inFlight.current = true;
    try {
      const data = await shelfZeroApi.getMyClearingOffers();
      setOffers(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'load_failed');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  const respond = useCallback(
    async (offer: FarmerClearingOffer, lotId: string, decision: 'ACCEPT' | 'DECLINE'): Promise<boolean> => {
      setBusyKey(`${offer.round_id}:${lotId}`);
      setError(null);
      try {
        await shelfZeroApi.respondClearingOffer(offer.round_id, { lot_id: lotId, decision, version: offer.version });
        await load();
        if (decision === 'DECLINE') void refreshState();
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'respond_failed');
        await load(); // an updated version (409) must be shown to the farmer before they retry
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [load, refreshState],
  );

  const active = offers.filter((o) => o.status === 'PENDING_ACCEPTANCE' || o.status === 'AGREED');
  const pendingForMe = active.reduce(
    (n, o) => n + o.my_lots.filter((l) => l.response === 'PENDING').length,
    0,
  );

  return { offers, active, pendingForMe, loading, error, busyKey, reload: load, respond, setError };
}
