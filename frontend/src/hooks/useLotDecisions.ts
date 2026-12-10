import { useCallback, useEffect, useState } from 'react';
import { shelfZeroApi } from '../services/api';
import type { DecisionReport } from '../types/shelfzero';

export function useLotDecisions(
  lotId: string | null,
  holdDays = 3,
  lambdaRisk = 0.35,
) {
  const [report, setReport] = useState<DecisionReport | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!lotId) {
      setReport(null);
      return null;
    }
    setLoading(true);
    try {
      const res = await shelfZeroApi.getLotDecisions(lotId, {
        hold_days: holdDays,
        lambda_risk: lambdaRisk,
      });
      setReport(res);
      setError(null);
      return res;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load decision report');
      return null;
    } finally {
      setLoading(false);
    }
  }, [lotId, holdDays, lambdaRisk]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { report, loading, error, refetch };
}
