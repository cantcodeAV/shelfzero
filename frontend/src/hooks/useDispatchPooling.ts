import { useCallback, useEffect, useState } from 'react';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import { shelfZeroApi } from '../services/api';
import type { DispatchComparison } from '../types/shelfzero';

export function useDispatchPooling(autoPreview = true) {
  const { refreshState } = useShelfZeroContext();
  const [comparison, setComparison] = useState<DispatchComparison | null>(null);
  const [pooledView, setPooledView] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const runPooling = useCallback(
    async (options?: { lotIds?: string[]; apply?: boolean }) => {
      const apply = options?.apply ?? false;
      setLoading(true);
      try {
        const res = await shelfZeroApi.poolDispatch({
          lot_ids: options?.lotIds,
          apply,
        });
        setComparison(res);
        setError(null);
        if (apply) {
          await refreshState();
        }
        return res;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to run dispatch pooling');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [refreshState],
  );

  useEffect(() => {
    if (autoPreview) {
      void runPooling({ apply: false });
    }
  }, [autoPreview, runPooling]);

  return {
    comparison,
    pooledView,
    setPooledView,
    loading,
    error,
    previewPooling: (lotIds?: string[]) => runPooling({ lotIds, apply: false }),
    commitPooling: (lotIds?: string[]) => runPooling({ lotIds, apply: true }),
  };
}
