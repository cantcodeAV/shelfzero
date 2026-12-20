import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMyCrops, type CropView } from '../../lib/crops';
import { l3, useWords, type L3 } from '../../lib/words';
import { Button, CropFace, EmptyState, Icon, PageHeader, SkeletonCard, buttonClass } from '../ui';
import { ChoiceTile } from './Steps';

interface PickCropProps {
  /** "Which crop needs a truck?" */
  question: L3;
  /** Shown when no crop is left for this. */
  none: L3;
  /** Which crops can be picked here. */
  fits?: (c: CropView) => boolean;
  children: (crop: CropView, reload: () => Promise<void>) => React.ReactNode;
}

/** Asks which crop only when there is more than one, then shows the page for it. */
export const PickCrop: React.FC<PickCropProps> = ({ question, none, fits = (c) => c.undecided_q > 0.05, children }) => {
  const { w, cropWeight, timeLeft } = useWords();
  const [params, setParams] = useSearchParams();
  const { data, loading, reload } = useMyCrops();
  const open = (data ?? []).filter(fits);
  const chosen = open.find((c) => c.lot_id === params.get('lot')) ?? (open.length === 1 ? open[0] : null);
  if (chosen) return <>{children(chosen, reload)}</>;

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(question)} />
      {!data && loading ? (
        <SkeletonCard />
      ) : !data ? (
        <EmptyState
          title={w(l3('Your crops could not be loaded', 'तुमची पिके दिसू शकली नाहीत', 'आपकी फसलें नहीं दिख सकीं'))}
          action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>}
        />
      ) : open.length === 0 ? (
        <EmptyState
          title={w(none)}
          description={w(l3('Add a harvest, or see where your other crops are.', 'नवीन पीक जोडा किंवा इतर पिके कुठे आहेत ते पहा.', 'नई फसल जोड़ें, या देखें बाकी फसलें कहाँ हैं।'))}
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to="/add" className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें'))}</Link>
              <Link to="/farmer" className={buttonClass({ size: 'lg' })}>{w(l3('My crops', 'माझी पिके', 'मेरी फसलें'))}</Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-3">
          {open.map((c) => (
            <ChoiceTile
              key={c.lot_id}
              title={cropWeight(c.crop, c.undecided_q)}
              note={w(l3('Stays fresh for {left}', '{left} ताजे राहील', '{left} ताज़ा रहेगी'), { left: timeLeft(c.hours_left) })}
              art={<CropFace crop={c.crop} className="h-14 w-14 shrink-0" />}
              right={<Icon name="chevron-right" className="h-6 w-6 shrink-0 text-ink-muted" />}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set('lot', c.lot_id);
                setParams(next);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
