import React from 'react';
import { useCrisisRescue, useShelfZeroState } from '../hooks';

export const CommandCenter: React.FC = () => {
  const { lots, trucks, kpis, alerts, wsStatus, simTime } = useShelfZeroState();
  const { activeCrisis, busy, triggerCrisis, approveTier, reset } = useCrisisRescue();

  return (
    <section data-route="/command">
      <h2>/command — Headless Placeholder</h2>
      <p>
        WS: {wsStatus} | SimTime: {simTime} | Lots: {lots.length} | Trucks: {trucks.length} | Alerts:{' '}
        {alerts.length}
      </p>
      <div>
        <button disabled={busy} onClick={() => void triggerCrisis('compressor_fail', 'TRK-01')}>
          Inject compressor_fail
        </button>{' '}
        <button disabled={busy} onClick={() => void triggerCrisis('door_open', 'CHM-PMP-EVAP1')}>
          Inject door_open
        </button>{' '}
        <button disabled={busy} onClick={() => void triggerCrisis('highway_jam', 'TRK-01')}>
          Inject highway_jam
        </button>{' '}
        <button disabled={busy} onClick={() => void triggerCrisis('ethylene_alert', 'CHM-PMP-EVAP1')}>
          Inject ethylene_alert
        </button>{' '}
        <button disabled={busy} onClick={() => void reset()}>
          Reset Demo
        </button>
      </div>
      {activeCrisis && (
        <div>
          <h3>Active Crisis: {activeCrisis.crisis_type} ({activeCrisis.primary_lot_id})</h3>
          {activeCrisis.options.map((opt) => (
            <div key={opt.tier}>
              <button
                disabled={busy}
                onClick={() => void approveTier(activeCrisis.primary_lot_id, opt.tier)}
              >
                Approve Tier {opt.tier}: {opt.target_name} (₹{opt.salvage_value_inr})
              </button>
            </div>
          ))}
        </div>
      )}
      <pre>{JSON.stringify({ kpis, red_lots: lots.filter((l) => l.risk_status === 'RED').map((l) => l.lot_id) }, null, 2)}</pre>
    </section>
  );
};
