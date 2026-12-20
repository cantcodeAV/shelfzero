import React from 'react';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';
import { l3, useWords, type L3 } from '../../lib/words';
import type { CrisisType } from '../../types/shelfzero';
import { Button, ErrorState, Icon, Modal, ModalCloseButton, type IconName } from '../ui';

const FAULTS: { type: CrisisType; target: string; icon: IconName; label: L3 }[] = [
  {
    type: 'compressor_fail',
    target: 'TRK-01',
    icon: 'thermometer',
    label: l3('Cooling stops in truck 1', 'ट्रक १ मधील थंडावा बंद पडतो', 'ट्रक १ की ठंडक बंद होती है'),
  },
  {
    type: 'door_open',
    target: 'CHM-PMP-EVAP1',
    icon: 'warehouse',
    label: l3('Cold store door left open', 'शीतगृहाचे दार उघडे राहते', 'कोल्ड स्टोरेज का दरवाज़ा खुला रहता है'),
  },
  {
    type: 'highway_jam',
    target: 'TRK-01',
    icon: 'truck',
    label: l3('Six-hour traffic jam', 'सहा तासांची वाहतूक कोंडी', 'छह घंटे का जाम'),
  },
  {
    type: 'ethylene_alert',
    target: 'CHM-PMP-EVAP1',
    icon: 'alert',
    label: l3('Ripening gas in a mixed room', 'मिश्र खोलीत पिकवणारा वायू', 'मिले-जुले कमरे में पकाने वाली गैस'),
  },
];

/** For showing the app to others: cause a problem and see how the network reacts. */
export const DemoTools: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { virtualMode, toggleSensorMode } = useShelfZeroState();
  const { busy, error, triggerCrisis, reset } = useCrisisRescue();
  const { w } = useWords();

  return (
    <Modal open={open} onClose={onClose} title={w(l3('Demo tools', 'डेमो साधने', 'डेमो टूल'))} maxWidthClass="max-w-lg">
      <div data-no-translate="true" className="space-y-4 overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold">{w(l3('Demo tools', 'डेमो साधने', 'डेमो टूल'))}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {w(
                l3(
                  'Cause a pretend problem and watch what the app does. Demo data only.',
                  'खोटी अडचण निर्माण करा आणि ॲप काय करते ते पहा. फक्त डेमो माहिती.',
                  'एक नकली समस्या बनाएँ और देखें ऐप क्या करता है। सिर्फ़ डेमो जानकारी।',
                ),
              )}
            </p>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>
        {error && <ErrorState variant="inline" message={error} />}
        <div className="grid gap-2">
          {FAULTS.map((f) => (
            <button
              key={f.type}
              type="button"
              disabled={busy}
              onClick={() => {
                void triggerCrisis(f.type, f.target);
                onClose();
              }}
              className="flex min-h-[52px] items-center gap-3 rounded-md border border-border px-4 text-left text-sm font-semibold hover:bg-soil-tint disabled:opacity-60"
            >
              <Icon name={f.icon} className="h-5 w-5 shrink-0 text-brick" />
              {w(f.label)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button size="sm" onClick={() => void toggleSensorMode()}>
            {virtualMode
              ? w(l3('Sensors: pretend. Use real ones', 'सेन्सर: आभासी. खरे वापरा', 'सेंसर: नकली। असली इस्तेमाल करें'))
              : w(l3('Sensors: real. Use pretend ones', 'सेन्सर: खरे. आभासी वापरा', 'सेंसर: असली। नकली इस्तेमाल करें'))}
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => {
              void reset();
              onClose();
            }}
          >
            {w(l3('Start demo again', 'डेमो पुन्हा सुरू करा', 'डेमो फिर से शुरू करें'))}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
