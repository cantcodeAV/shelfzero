import React from 'react';
import { useShelfZeroState } from '../hooks';

export const StoragePage: React.FC = () => {
  const { hubs, virtualMode, toggleSensorMode } = useShelfZeroState();

  return (
    <section data-route="/storage">
      <h2>/storage — Headless Placeholder</h2>
      <button onClick={() => void toggleSensorMode()}>
        Sensor Mode: {virtualMode ? 'Virtual' : 'ESP32 Live'} (Toggle)
      </button>
      <pre>
        {JSON.stringify(
          hubs.map((h) => ({
            hub_id: h.hub_id,
            chambers: h.chambers.map((c) => ({
              chamber_id: c.chamber_id,
              tier: c.storage_tier,
              occupied_q: c.occupied_q,
              capacity_q: c.capacity_q,
              temp_c: c.temp_c,
              rh_pct: c.rh_pct,
              warnings: c.compatibility_warnings,
            })),
          })),
          null,
          2,
        )}
      </pre>
    </section>
  );
};
