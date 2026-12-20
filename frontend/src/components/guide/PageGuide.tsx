import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { Icon } from '../ui/Icon';
import { Listen } from '../ui/Listen';
import { guideFor } from './pageGuides';

const read = (id: string) => {
  try {
    return window.localStorage.getItem(id) === '1';
  } catch {
    return false;
  }
};

/** Remembers, on this phone, which guides have already been closed. */
export function useSeen(key: string): [boolean, (seen: boolean) => void] {
  const id = `shelfzero_guide:${key}`;
  const [seen, setSeen] = useState(() => read(id));
  useEffect(() => setSeen(read(id)), [id]);
  return [
    seen,
    (next) => {
      setSeen(next);
      try {
        if (next) window.localStorage.setItem(id, '1');
        else window.localStorage.removeItem(id);
      } catch {
        // Private browsing: the guide simply opens again next time.
      }
    },
  ];
}

/** What this screen is for, in three steps. Open on the first visit, one tap away after that. */
export const PageGuide: React.FC = () => {
  const { pathname } = useLocation();
  const { productRole } = useShelfZeroState();
  const { w, num } = useWords();
  const steps = guideFor(pathname);
  const page = pathname.startsWith('/passport') ? '/passport' : pathname.startsWith('/intelligence') ? '/intelligence' : pathname;
  const [seen, setSeen] = useSeen(`${productRole}:${page}`);
  if (!steps) return null;
  const name = w(l3('How this page works', 'हे पान कसे वापरायचे', 'यह पेज कैसे काम करता है'));

  if (seen) {
    return (
      <button
        type="button"
        data-no-translate="true"
        onClick={() => setSeen(false)}
        className="mt-1 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-moss underline-offset-4 hover:underline"
      >
        <Icon name="help" className="h-5 w-5" />
        {name}
      </button>
    );
  }

  return (
    <section data-no-translate="true" aria-label={name} className="mt-4 rounded-md bg-ochre-tint px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
        <ol className="grid flex-1 gap-2.5 md:grid-cols-3 md:gap-5">
          {steps.map((s, i) => (
            <li key={s.en} className="flex items-center gap-3 text-sm font-semibold leading-snug text-ink">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marigold font-extrabold leading-none text-on-marigold">
                {num(i + 1)}
              </span>
              {w(s)}
            </li>
          ))}
        </ol>
        <div className="flex shrink-0 items-center gap-2">
          <Listen compact text={steps.map((s) => w(s)).join('. ')} />
          <button
            type="button"
            onClick={() => setSeen(true)}
            className="min-h-[44px] rounded-full bg-soil px-5 text-sm font-bold text-bg transition-colors hover:bg-soil-dark"
          >
            {w(l3('Got it', 'समजले', 'समझ गए'))}
          </button>
        </div>
      </div>
    </section>
  );
};
