import React from 'react';
import { useDispatchPooling } from '../hooks';

export const DispatchPage: React.FC = () => {
  const { comparison, pooledView, setPooledView, loading, commitPooling } = useDispatchPooling(true);

  return (
    <section data-route="/dispatch">
      <h2>/dispatch — Headless Placeholder</h2>
      <div>
        <button onClick={() => setPooledView(!pooledView)}>
          Toggle View (Current: {pooledView ? 'Pooled' : 'Unpooled'})
        </button>{' '}
        <button disabled={loading} onClick={() => void commitPooling()}>
          Commit OR-Tools Pooled Dispatch
        </button>
      </div>
      <pre>
        {JSON.stringify(
          comparison
            ? {
                solver_used: comparison.solver_used,
                unpooled_cost_per_q: comparison.unpooled_cost_per_q,
                pooled_cost_per_q: comparison.pooled_cost_per_q,
                freight_savings_pct: comparison.freight_savings_pct,
                applied: comparison.applied,
                routes: comparison.routes.map((r) => ({
                  route_id: r.route_id,
                  fill_rate_pct: r.fill_rate_pct,
                  compatibility_checks: r.compatibility_checks,
                })),
              }
            : null,
          null,
          2,
        )}
      </pre>
    </section>
  );
};
