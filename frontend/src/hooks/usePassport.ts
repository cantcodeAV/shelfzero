import { useCallback, useEffect, useState } from 'react';
import { shelfZeroApi } from '../services/api';
import type { PassportResponse } from '../types/shelfzero';

export function usePassport(lotId: string | null) {
  const [passport, setPassport] = useState<PassportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!lotId) {
      setPassport(null);
      return null;
    }
    setLoading(true);
    try {
      const res = await shelfZeroApi.getPassport(lotId);
      setPassport(res);
      setError(null);
      return res;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load lot passport');
      return null;
    } finally {
      setLoading(false);
    }
  }, [lotId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { passport, loading, error, refetch };
}
