import React from 'react';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { HOW_IT_WORKS } from '../help/howItWorks';
import { Icon } from '../ui/Icon';
import { Listen } from '../ui/Listen';
import { CropRoad } from './CropRoad';
import { useSeen } from './PageGuide';
import { ShowPathAgain } from './PathBar';
import { PathSteps } from './PathSteps';

/** First use: the whole journey of a crop, then this person's jobs in it. After that it becomes the live path. */
export const WelcomeRoad: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w, num } = useWords();
  const [seen, setSeen] = useSeen(`welcome:${productRole}`);
  const steps = HOW_IT_WORKS[productRole];

  if (seen) {
    return (
      <div data-no-translate="true">
        <PathSteps />
        <button
          type="button"
          onClick={() => setSeen(false)}
          className="mt-1 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-moss underline-offset-4 hover:underline"
        >
          <Icon name="route" className="h-5 w-5" />
          {w(l3('See how ShelfZero works', 'ShelfZero कसे चालते ते पहा', 'देखें ShelfZero कैसे काम करता है'))}
        </button>
        <ShowPathAgain className="ml-5 mt-1" />
      </div>
    );
  }

  return (
    <section data-no-translate="true" className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold leading-snug">{w(l3('From farm to payment', 'शेतापासून पैशांपर्यंत', 'खेत से पैसे तक'))}</h2>
          <p className="text-sm text-ink-muted">
            {productRole === 'operator'
              ? w(l3('You watch over the whole road.', 'तुम्ही संपूर्ण मार्गावर लक्ष ठेवता.', 'आप पूरे रास्ते पर नज़र रखते हैं।'))
              : w(l3('Everyone does one part. This is yours.', 'प्रत्येकाचे एक काम आहे. हे तुमचे.', 'हर किसी का एक काम है। यह आपका है।'))}
          </p>
        </div>
        <Listen text={steps.map((s) => `${w(s.title)}. ${w(s.text)}`).join(' ')} />
      </div>

      <CropRoad role={productRole} />

      <ol className={`mt-6 grid gap-4 border-t border-border pt-5 md:gap-6 ${steps.length === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
        {steps.map((s, i) => (
          <li key={s.title.en} className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-marigold font-extrabold leading-none text-on-marigold">
              {num(i + 1)}
            </span>
            <div>
              <p className="text-base font-bold leading-snug">{w(s.title)}</p>
              <p className="text-sm text-ink-muted">{w(s.text)}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={() => setSeen(true)}
          className="min-h-[48px] w-full rounded-full bg-soil px-7 text-sm font-bold text-bg transition-colors hover:bg-soil-dark sm:w-auto"
        >
          {w(l3('Got it', 'समजले', 'समझ गए'))}
        </button>
      </div>
    </section>
  );
};
