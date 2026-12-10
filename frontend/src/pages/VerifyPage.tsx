import React, { useState } from 'react';
import { usePassport, useShelfZeroState } from '../hooks';

export const VerifyPage: React.FC = () => {
  const { lots, counterfactualLedger, gapHeatmap, secondaryBuyers } = useShelfZeroState();
  const [lotId, setLotId] = useState<string>('LOT-NSK-104');
  const { passport, refetch } = usePassport(lotId);

  return (
    <section data-route="/verify">
      <h2>/verify — Headless Placeholder</h2>
      <label>
        Passport Lot:{' '}
        <select value={lotId} onChange={(e) => setLotId(e.target.value)}>
          {lots.map((l) => (
            <option key={l.lot_id} value={l.lot_id}>
              {l.lot_id}
            </option>
          ))}
        </select>
      </label>{' '}
      <button onClick={() => void refetch()}>Refresh Passport</button>
      <pre>
        {JSON.stringify(
          {
            passport_chain_valid: passport?.chain_valid,
            passport_blocks: passport?.blocks,
            counterfactual_rows: counterfactualLedger.length,
            gap_heatmap_blocks: gapHeatmap.length,
            secondary_buyers: secondaryBuyers.length,
          },
          null,
          2,
        )}
      </pre>
    </section>
  );
};
