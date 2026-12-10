import React, { useState } from 'react';
import { useForecast, useLotDecisions, useShelfZeroState } from '../hooks';

export const DecisionsPage: React.FC = () => {
  const { lots } = useShelfZeroState();
  const [lotId, setLotId] = useState<string>('LOT-NSK-101');
  const [holdDays, setHoldDays] = useState<number>(3);
  const { forecast } = useForecast('all');
  const { report, loading } = useLotDecisions(lotId, holdDays);

  return (
    <section data-route="/decisions">
      <h2>/decisions — Headless Placeholder</h2>
      <label>
        Lot:{' '}
        <select value={lotId} onChange={(e) => setLotId(e.target.value)}>
          {lots.map((l) => (
            <option key={l.lot_id} value={l.lot_id}>
              {l.lot_id} ({l.crop}, {l.quantity_q}q)
            </option>
          ))}
        </select>
      </label>{' '}
      <label>
        Hold Days:{' '}
        <input
          type="number"
          min={1}
          max={6}
          value={holdDays}
          onChange={(e) => setHoldDays(Number(e.target.value))}
        />
      </label>
      <p>Status: {loading ? 'loading...' : 'ready'}</p>
      <pre>
        {JSON.stringify(
          {
            recommended_storage_tier: report?.recommended_storage_tier,
            recommended_action: report?.recommended_action,
            tomato_glut_days: forecast?.crops?.tomato?.glut_days,
          },
          null,
          2,
        )}
      </pre>
    </section>
  );
};
