import { useCallback, useState } from 'react';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import type { CrisisType, RescueApproveResponse, RescueCascadeResult } from '../types/shelfzero';

export function useCrisisRescue() {
  const {
    activeCrisis,
    injectCrisis,
    approveRescue,
    resetDemo,
    dismissActiveCrisis,
  } = useShelfZeroContext();
  const [busy, setBusy] = useState<boolean>(false);
  const [lastApproval, setLastApproval] = useState<RescueApproveResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const triggerCrisis = useCallback(
    async (type: CrisisType, targetId?: string): Promise<RescueCascadeResult | null> => {
      setBusy(true);
      setError(null);
      try {
        return await injectCrisis(type, targetId);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Crisis injection failed');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [injectCrisis],
  );

  const approveTier = useCallback(
    async (lotId: string, tier: 1 | 2 | 3 | 4): Promise<RescueApproveResponse | null> => {
      setBusy(true);
      setError(null);
      try {
        const res = await approveRescue(lotId, tier);
        setLastApproval(res);
        return res;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Rescue approval failed');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [approveRescue],
  );

  const reset = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setLastApproval(null);
      await resetDemo();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  }, [resetDemo]);

  const clearApproval = useCallback(() => setLastApproval(null), []);

  return {
    activeCrisis,
    clearApproval,
    lastApproval,
    busy,
    error,
    triggerCrisis,
    approveTier,
    reset,
    dismissActiveCrisis,
  };
}
