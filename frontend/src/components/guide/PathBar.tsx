import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { usePath } from '../../lib/path';
import { l3, useWords } from '../../lib/words';
import { ROLE_NAV } from '../layout/nav';
import { buttonClass } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Listen } from '../ui/Listen';
import { PathDots } from './PathSteps';

/** Walks with the person from page to page: which step they are on, and the way to the next one. */
export const PathBar: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { pathname } = useLocation();
  const { w, num } = useWords();
  const { path, waiting, hidden, setHidden } = usePath();
  // The home page shows the full path, and adding a harvest has its own steps.
  if (hidden || pathname === ROLE_NAV[productRole].home || pathname === '/add') return null;
  if (!path) {
    // Keep the place free while the steps load, so the page below does not jump.
    return waiting ? (
      <div aria-hidden="true" className="mx-auto w-full max-w-content px-4 pt-4 sm:px-6 lg:px-8">
        <div className="h-28 rounded-lg border border-border bg-surface sm:h-[70px]" />
      </div>
    ) : null;
  }

  const total = path.stops.length;
  const stop = path.stops[path.at - 1];
  const where = stop
    ? w(l3('Step {a} of {b}: {what}', 'पायरी {a} / {b}: {what}', 'कदम {a} / {b}: {what}'), {
        a: num(path.at),
        b: num(total),
        what: w(stop.title),
      })
    : w(l3('All steps done', 'सर्व पायऱ्या पूर्ण', 'सभी कदम पूरे'));
  const go = path.now.go;
  const here = go?.to.split('?')[0] === pathname;
  // These pages already say the same thing in large letters. Here the bar only shows the place on the road.
  const quiet =
    pathname.startsWith('/crop/') || (go?.to === '/add' && ['/decisions', '/storage', '/dispatch', '/passport'].includes(pathname));
  const tools = (
    <>
      <Listen compact text={`${where}. ${path.now.text}`} />
      <button
        type="button"
        aria-label={w(l3('Hide these steps', 'या पायऱ्या लपवा', 'ये कदम छिपाएँ'))}
        onClick={() => setHidden(true)}
        className="flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-soil-tint hover:text-ink"
      >
        <Icon name="close" className="h-5 w-5" />
      </button>
    </>
  );

  return (
    <div className="mx-auto w-full max-w-content px-4 pt-4 sm:px-6 lg:px-8">
      <section
        data-no-translate="true"
        aria-label={w(l3('Your steps', 'तुमच्या पायऱ्या', 'आपके कदम'))}
        className={`flex flex-wrap items-center gap-x-5 gap-y-2.5 rounded-lg border bg-surface px-4 py-2.5 shadow-xs ${
          path.now.urgent ? 'border-marigold' : 'border-border'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
          <PathDots />
          <span className="flex items-center gap-1 sm:hidden">{tools}</span>
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <p className={quiet ? 'text-sm font-bold text-ink' : 'text-xs font-semibold text-ink-muted'}>{path.about ? `${path.about}. ${where}` : where}</p>
          {!quiet && <p className="text-base font-bold leading-snug text-ink">{path.now.text}</p>}
        </div>
        {go &&
          !quiet &&
          (here ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-moss">
              <Icon name="check" className="h-4 w-4 shrink-0" />
              {w(l3('You are on the right page', 'तुम्ही योग्य पानावर आहात', 'आप सही पेज पर हैं'))}
            </span>
          ) : (
            <Link to={go.to} className={`${buttonClass({ variant: path.now.urgent ? 'next' : 'primary' })} w-full sm:w-auto`}>
              {go.label}
              <Icon name="arrow-right" className="h-4 w-4 shrink-0" />
            </Link>
          ))}
        <span className="hidden items-center gap-1 sm:flex">{tools}</span>
      </section>
    </div>
  );
};

/** Brings the steps back after they were put away. Shows only then. */
export const ShowPathAgain: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { hidden, setHidden } = usePath();
  const { w } = useWords();
  if (!hidden) return null;
  return (
    <button
      type="button"
      data-no-translate="true"
      onClick={() => setHidden(false)}
      className={`inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-moss underline-offset-4 hover:underline ${className}`}
    >
      <Icon name="list" className="h-5 w-5" />
      {w(l3('Show my steps on every page', 'प्रत्येक पानावर माझ्या पायऱ्या दाखवा', 'हर पेज पर मेरे कदम दिखाएँ'))}
    </button>
  );
};
