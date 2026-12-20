import React from 'react';
import { Link } from 'react-router-dom';
import { usePath, type PathStop } from '../../lib/path';
import { l3, useWords } from '../../lib/words';
import { Icon } from '../ui/Icon';

const Dot: React.FC<{ stop: PathStop; n: number; small?: boolean }> = ({ stop, n, small }) => {
  const { num } = useWords();
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full font-extrabold leading-none ${small ? 'h-7 w-7 text-xs' : 'h-8 w-8 text-sm'} ${
        stop.state === 'now' ? 'bg-marigold text-on-marigold' : stop.state === 'done' ? 'bg-moss text-on-moss' : 'bg-soil-tint text-ink-muted'
      }`}
    >
      {stop.state === 'done' ? <Icon name="check" className="h-4 w-4" /> : num(n)}
    </span>
  );
};

/** The stops as a row of dots on one road. Small enough to sit above any page. */
export const PathDots: React.FC = () => {
  const { path } = usePath();
  if (!path) return null;
  return (
    <span aria-hidden="true" className="flex items-center">
      {path.stops.map((s, i) => (
        <React.Fragment key={s.title.en}>
          {i > 0 && <span className={`h-[3px] w-4 sm:w-6 ${s.state === 'next' ? 'bg-sand' : 'bg-moss'}`} />}
          <Dot stop={s} n={i + 1} small />
        </React.Fragment>
      ))}
    </span>
  );
};

/** The whole path on a home page: where you are, what waits at each stop, and a way to go there. */
export const PathSteps: React.FC = () => {
  const { w, num } = useWords();
  const { path } = usePath();
  if (!path) return null;
  return (
    <section
      data-no-translate="true"
      aria-label={w(l3('Your steps', 'तुमच्या पायऱ्या', 'आपके कदम'))}
      className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5"
    >
      <ol className={`grid gap-2.5 sm:grid-cols-2 ${path.stops.length === 4 ? 'lg:grid-cols-4' : 'md:grid-cols-3'}`}>
        {path.stops.map((s, i) => (
          <li key={s.title.en}>
            <Link
              to={s.to}
              aria-current={s.state === 'now' ? 'step' : undefined}
              className={`flex h-full min-h-[68px] items-start gap-3 rounded-md border px-3.5 py-3 transition-colors ${
                s.state === 'now'
                  ? 'border-moss bg-moss-tint/70 ring-1 ring-moss/30'
                  : 'border-border bg-bg/50 hover:border-border-strong hover:bg-surface'
              }`}
            >
              <Dot stop={s} n={i + 1} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold leading-tight text-ink">{w(s.title)}</span>
                <span className="mt-0.5 block text-xs leading-snug text-ink-muted">{w(s.text)}</span>
                {s.waiting > 0 && (
                  <span className="mt-1.5 inline-block rounded-full bg-marigold px-2.5 py-0.5 text-xs font-bold text-on-marigold">
                    {w(l3('{n} waiting', '{n} बाकी', '{n} बाकी'), { n: num(s.waiting) })}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
};
