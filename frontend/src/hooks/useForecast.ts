import { useCallback, useEffect, useState } from 'react';
import { shelfZeroApi } from '../services/api';
import type { CropType, ForecastResponse } from '../types/shelfzero';

export function useForecast(crop: CropType | 'all' = 'all') {
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      const res = await shelfZeroApi.getAvailabilityForecast(crop);
      setData(res);
      setError(null);
      return res;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load availability forecast');
      return null;
    } finally {
      setLoading(false);
    }
  }, [crop]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { forecast: data, loading, error, refetch };
}
