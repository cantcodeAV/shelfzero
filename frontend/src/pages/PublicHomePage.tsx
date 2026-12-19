import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { LP, fill, tl } from '../components/landing/landingCopy';
import { useMinWidth, useReducedMotion } from '../components/landing/mediaHooks';
import { StoryStage, readStory } from '../components/landing/StoryStage';
import { LINES, STORY } from '../components/landing/storyCopy';
import { fmtDate, inr, useCorridorData } from '../components/landing/useCorridorData';
import '../components/landing/story.css';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import type { FarmerLanguage } from '../types/shelfzero';

type CSSVars = React.CSSProperties & Record<`--${string}`, string | number>;

const LeafMark: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
    <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" fill="#155734" />
    <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" fill="#D97706" />
  </svg>
);

const Logo: React.FC = () => (
  <Link to="/" className="st-logo" aria-label="ShelfZero home" onClick={() => window.scrollTo({ top: 0 })}>
    <LeafMark />
    <span>
      Shelf<b>Zero</b>
    </span>
  </Link>
);

const LangSwitch: React.FC<{ language: FarmerLanguage; setLanguage: (l: FarmerLanguage) => void; label: string }> = ({ language, setLanguage, label }) => (
  <div className="st-lang" role="group" aria-label={label}>
    {(
      [
        ['en', 'EN'],
        ['mr', 'मराठी'],
        ['hi', 'हिंदी'],
      ] as const
    ).map(([code, text]) => (
      <button key={code} type="button" aria-pressed={language === code} onClick={() => setLanguage(code)} lang={code}>
        {text}
      </button>
    ))}
  </div>
);

/** One scene of the story: a tall section whose copy stays pinned while the 3D plays behind it. */
const Beat: React.FC<{
  index: number;
  height: number;
  lang: FarmerLanguage;
  id?: string;
  className?: string;
  labelledBy: string;
  children: React.ReactNode;
}> = ({ index, height, lang, id, className = '', labelledBy, children }) => (
  <section
    id={id}
    data-beat={index}
    data-cut={index === 9 ? 'true' : undefined}
    className={`st-beat ${className}`}
    aria-labelledby={labelledBy}
    style={{ '--h': `${height}vh` } as CSSVars}
  >
    <div className="st-beat__pin">
      {children}
      <p className="sr-only">
        {LINES.filter((l) => l.beat === index)
          .map((l) => `${l.who === 'pip' ? 'Pip' : 'Ganesh'}: ${tl(l.text, lang)}`)
          .join(' ')}
      </p>
    </div>
  </section>
);

interface Pick {
  name: string;
  desc: string;
  facts?: string;
}

/** Options that the scroll steps through; clicking one scrolls to its moment in the scene. */
const Picks: React.FC<{ items: Pick[]; active: number; onPick: (i: number) => void; tight?: boolean }> = ({ items, active, onPick, tight }) => (
  <ul className={`st-picks${tight ? ' st-picks--tight' : ''}`}>
    {items.map((it, i) => (
      <li key={it.name}>
        <button type="button" className="st-pick" aria-current={i === active ? 'true' : undefined} onClick={() => onPick(i)}>
          <strong>{it.name}</strong>
          <span className="st-pick__more">
            <span>
              {it.desc}
              {it.facts ? <span className="st-pick__facts">{it.facts}</span> : null}
            </span>
          </span>
        </button>
      </li>
    ))}
  </ul>
);

const STEPS: Record<number, number> = { 3: 3, 4: 3, 6: 4, 8: 6 };

export const PublicHomePage: React.FC = () => {
  const { authSession, productRole } = useShelfZeroContext();
  const { language: lang, setLanguage } = useSiteLanguage();
  const reduced = useReducedMotion();
  const desktop = useMinWidth(1180);
  const rootRef = useRef<HTMLDivElement>(null);

  const { rates, status, stale, latest, source, geo } = useCorridorData();
  const tomato = rates.find((r) => r.crop === 'tomato' && r.count > 1);

  const workspaceRoute = authSession ? getRoleHomeRoute(productRole) : '/login';
  const togetherRoute = authSession && ['farmer', 'aggregator', 'operator'].includes(productRole) ? '/together' : workspaceRoute;

  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  useEffect(() => {
    if (desktop) setMenuOpen(false);
  }, [desktop]);

  /* Which option each stepped scene is on, derived from the scroll position. */
  const [picks, setPicks] = useState<Record<number, number>>({ 3: 0, 4: 0, 6: 0, 8: 0 });
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      if (!rootRef.current) return;
      const { t, holds } = readStory(rootRef.current);
      const beat = Math.floor(t);
      const n = STEPS[beat];
      if (!n) return;
      const i = Math.min(n - 1, Math.floor(Math.min(1, (t - beat) / holds[beat]) * (n - 0.001)));
      setPicks((prev) => (prev[beat] === i ? prev : { ...prev, [beat]: i }));
    };
    const on = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', on, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', on);
    };
  }, []);

  const jump = (beat: number) => (i: number) => {
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-beat="${beat}"]`);
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY + ((i + 0.5) / STEPS[beat]) * span;
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };

  const worldCopy = useMemo(
    () => ({
      low: tomato ? inr(tomato.min) : '',
      high: tomato ? inr(tomato.max) : '',
      lowNote: tomato ? tomato.minMarket : tl(STORY.heat.low, lang),
      highNote: tomato ? tomato.maxMarket : tl(STORY.heat.high, lang),
      choices: STORY.plan.options.map((o) => tl(o.name, lang)),
      fresh: tl(STORY.plan.fresh, lang),
    }),
    [tomato, lang],
  );

  const navLinks = [
    { href: '#overview', label: tl(LP.nav.overview, lang) },
    { href: '#how-it-works', label: tl(LP.nav.how, lang) },
    { href: '#crops', label: tl(LP.nav.crops, lang) },
    { href: '#roles', label: tl(LP.nav.roles, lang) },
    { href: '#rates', label: tl(LP.nav.rates, lang) },
  ];
  const workspaceLabel = authSession ? tl(LP.nav.openWorkspace, lang) : tl(LP.nav.signIn, lang);
  const langLabel = tl(LP.nav.language, lang);

  return (
    <div ref={rootRef} className="st" data-no-translate="true" data-scene="0" lang={lang}>
      <StoryStage rootRef={rootRef} lang={lang} reduced={reduced} copy={worldCopy} />

      <header className="st-header">
        <Logo />
        <nav className="st-nav" aria-label="Landing sections">
          {navLinks.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="st-header__right">
          <LangSwitch language={lang} setLanguage={setLanguage} label={langLabel} />
          <Link to={workspaceRoute} className="st-btn st-btn--small">
            {workspaceLabel}
          </Link>
          <button type="button" className="st-menu-btn" aria-expanded={menuOpen} aria-controls="st-drawer" onClick={() => setMenuOpen((v) => !v)}>
            {menuOpen ? tl(LP.nav.close, lang) : tl(LP.nav.menu, lang)}
          </button>
        </div>
      </header>
      <div id="st-drawer" className="st-drawer" data-open={menuOpen}>
        <nav aria-label="Landing sections">
          {navLinks.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)}>
              {l.label}
            </a>
          ))}
        </nav>
        <LangSwitch language={lang} setLanguage={setLanguage} label={langLabel} />
      </div>

      <main>
        <Beat index={0} height={190} lang={lang} className="st-beat--hero" labelledBy="st-hero">
          <h1 id="st-hero" className="st-display">
            <span>{tl(LP.hero.line1, lang)}</span>
            <span>{tl(LP.hero.line2, lang)}</span>
          </h1>
          <div className="st-copy">
            <p>{tl(LP.hero.sub, lang)}</p>
            <div className="st-actions">
              <Link to={workspaceRoute} className="st-btn">
                {authSession ? tl(LP.nav.openWorkspace, lang) : tl(LP.hero.ctaFarmer, lang)}
              </Link>
              <a href="#overview" className="st-btn st-btn--plain">
                {tl(LP.hero.ctaExplore, lang)}
              </a>
            </div>
          </div>
        </Beat>

        <Beat index={1} height={220} lang={lang} id="overview" labelledBy="st-harvest">
          <div className="st-copy">
            <h2 id="st-harvest" className="st-display">
              {tl(STORY.harvest.title, lang)}
            </h2>
            <p>{tl(STORY.harvest.body, lang)}</p>
          </div>
        </Beat>

        <Beat index={2} height={240} lang={lang} labelledBy="st-heat">
          <div className="st-copy">
            <h2 id="st-heat" className="st-display">
              {tl(STORY.heat.title, lang)}
            </h2>
            <p>{tl(LP.problem.closing, lang)}</p>
            {tomato ? (
              <dl className="st-prices">
                <div>
                  <dt>{tl(LP.problem.lowest, lang)}</dt>
                  <dd>
                    {inr(tomato.min)}
                    <small>{tomato.minMarket}</small>
                  </dd>
                </div>
                <div className="is-best">
                  <dt>{tl(LP.problem.highest, lang)}</dt>
                  <dd>
                    {inr(tomato.max)}
                    <small>{tomato.maxMarket}</small>
                  </dd>
                </div>
              </dl>
            ) : null}
            <p className="st-fine">
              {tomato ? fill(tl(LP.problem.caption, lang), { date: fmtDate(tomato.date, lang), n: tomato.count }) : tl(LP.problem.fallback, lang)}
              {tomato ? ` ₹ ${tl(LP.problem.perQ, lang)}${stale ? `, ${tl(LP.problem.notLive, lang)}` : ''}.` : ''}
            </p>
          </div>
        </Beat>

        <Beat index={3} height={320} lang={lang} id="how-it-works" labelledBy="st-plan">
          <div className="st-copy">
            <h2 id="st-plan" className="st-display">
              {tl(STORY.plan.title, lang)}
            </h2>
            <p>{tl(STORY.plan.body, lang)}</p>
            <Picks items={STORY.plan.options.map((o) => ({ name: tl(o.name, lang), desc: tl(o.desc, lang) }))} active={picks[3]} onPick={jump(3)} />
          </div>
        </Beat>

        <Beat index={4} height={340} lang={lang} id="crops" labelledBy="st-crops">
          <div className="st-copy">
            <h2 id="st-crops" className="st-display">
              {tl(LP.crops.title, lang)}
            </h2>
            <Picks
              items={LP.crops.items.map((c) => {
                const r = rates.find((x) => x.crop === c.crop);
                return {
                  name: tl(c.name, lang),
                  desc: tl(c.tip, lang),
                  facts: `${tl(c.temp, lang)}${r ? `. ${tl(LP.crops.median, lang)}: ${inr(r.median)} ${tl(LP.problem.perQ, lang)} (${fmtDate(r.date, lang)})` : ''}`,
                };
              })}
              active={picks[4]}
              onPick={jump(4)}
            />
          </div>
        </Beat>

        <Beat index={5} height={240} lang={lang} labelledBy="st-pool">
          <div className="st-copy">
            <h2 id="st-pool" className="st-display">
              {tl(LP.together.title, lang)}
            </h2>
            <dl className="st-prices">
              <div>
                <dt>{tl(STORY.pool.solo, lang)}</dt>
                <dd>₹316</dd>
              </div>
              <div className="is-best">
                <dt>{tl(STORY.pool.shared, lang)}</dt>
                <dd>₹200</dd>
              </div>
            </dl>
            <p className="st-fine" style={{ marginTop: '0.2rem' }}>
              {tl(STORY.pool.note, lang)}
            </p>
            <ul className="st-points">
              {LP.together.points.map((pt) => (
                <li key={pt.en}>{tl(pt, lang)}</li>
              ))}
            </ul>
            <div className="st-actions">
              <Link to={togetherRoute} className="st-btn">
                {tl(LP.together.cta, lang)}
              </Link>
            </div>
          </div>
        </Beat>

        <Beat index={6} height={360} lang={lang} labelledBy="st-rescue">
          <div className="st-copy">
            <h2 id="st-rescue" className="st-display">
              {tl(STORY.rescue.title, lang)}
            </h2>
            <p>{tl(STORY.rescue.body, lang)}</p>
            <Picks items={STORY.rescue.options.map((o) => ({ name: tl(o.name, lang), desc: tl(o.desc, lang) }))} active={picks[6]} onPick={jump(6)} tight />
          </div>
        </Beat>

        <Beat index={7} height={230} lang={lang} labelledBy="st-settle">
          <div className="st-copy">
            <h2 id="st-settle" className="st-display">
              {tl(STORY.settle.title, lang)}
            </h2>
            <p>{tl(STORY.settle.body, lang)}</p>
            <div className="st-actions">
              <Link to="/public/verify" className="st-btn">
                {tl(LP.final.qr, lang)}
              </Link>
            </div>
          </div>
        </Beat>

        <Beat index={8} height={460} lang={lang} id="roles" labelledBy="st-roles">
          <div className="st-copy">
            <h2 id="st-roles" className="st-display">
              {tl(LP.roles.title, lang)}
            </h2>
            <Picks items={LP.roles.items.map((r) => ({ name: tl(r.title, lang), desc: tl(r.desc, lang) }))} active={picks[8]} onPick={jump(8)} tight />
          </div>
        </Beat>

        <div className="st-solid" data-solid-section>
          <section id="rates" className="st-rates" aria-labelledby="st-rates-title">
            <div className="st-awning" aria-hidden="true" />
            <div className="st-wrap">
              <div className="st-rates__head">
                <h2 id="st-rates-title" className="st-display">
                  {tl(LP.rates.title, lang)}
                </h2>
                <p>
                  {tl(LP.rates.note, lang)} {stale && latest ? <strong>{fill(tl(LP.rates.stale, lang), { date: fmtDate(latest, lang) })}</strong> : null}
                </p>
              </div>
              {status === 'ready' ? (
                <table className="st-rates__table">
                  <thead>
                    <tr>
                      <th scope="col">{tl(LP.rates.crop, lang)}</th>
                      <th scope="col">{tl(LP.rates.median, lang)}</th>
                      <th scope="col" className="st-rates__hide">
                        {tl(LP.rates.range, lang)}
                      </th>
                      <th scope="col">{tl(LP.rates.mandis, lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rates.map((r) => {
                      const item = LP.crops.items.find((c) => c.crop === r.crop);
                      return (
                        <tr key={r.crop}>
                          <td>
                            <span className="st-rates__big">{item ? tl(item.name, lang) : r.crop}</span>
                            <small>{fmtDate(r.date, lang)}</small>
                          </td>
                          <td>
                            <span className="st-rates__big">{inr(r.median)}</span>
                            <small>₹{(r.median / 100).toFixed(1)}/kg</small>
                          </td>
                          <td className="st-rates__hide">
                            <span className="st-rates__big">
                              {inr(r.min)} – {inr(r.max)}
                            </span>
                            <small>
                              {r.minMarket} – {r.maxMarket}
                            </small>
                          </td>
                          <td>
                            <span className="st-rates__big">{r.count}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="st-rates__msg" role="status">
                  {tl(status === 'loading' ? LP.rates.loading : LP.rates.unavailable, lang)}
                </p>
              )}
              <div className="st-rates__foot">
                <p>
                  {source ? `${tl(LP.rates.source, lang)}: ${source}. ` : ''}
                  {geo.apmcs} {tl(LP.hero.metaApmcs, lang)}, {geo.cold} {tl(LP.hero.metaCold, lang)}.
                </p>
                <Link to={workspaceRoute} className="st-btn st-btn--plain">
                  {tl(LP.rates.compare, lang)}
                </Link>
              </div>
            </div>
          </section>

          <section className="st-engines" aria-labelledby="st-engines-title">
            <div className="st-wrap">
              <h2 id="st-engines-title" className="st-display">
                {tl(LP.engines.title, lang)}
              </h2>
              <ul>
                {LP.engines.items.map((e) => (
                  <li key={e.title.en}>
                    <h3>{tl(e.title, lang)}</h3>
                    <p>{tl(e.desc, lang)}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        <Beat index={9} height={210} lang={lang} labelledBy="st-final">
          <div className="st-copy">
            <h2 id="st-final" className="st-display">
              {tl(LP.final.line1, lang)} {tl(LP.final.line2, lang)}
            </h2>
            <p>{tl(LP.final.sub, lang)}</p>
            <div className="st-actions">
              <Link to={workspaceRoute} className="st-btn">
                {authSession ? tl(LP.nav.openWorkspace, lang) : tl(LP.final.cta, lang)}
              </Link>
              <Link to="/public/verify" className="st-btn st-btn--plain">
                {tl(LP.final.qr, lang)}
              </Link>
            </div>
          </div>
        </Beat>
      </main>

      <footer className="st-footer" data-solid-section>
        <div className="st-wrap">
          <div className="st-footer__grid">
            <div>
              <Logo />
              <p className="st-footer__tag">{tl(LP.footer.tagline, lang)}</p>
            </div>
            <div>
              <h2>{tl(LP.footer.explore, lang)}</h2>
              <ul>
                {navLinks.map((l) => (
                  <li key={l.href}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2>{tl(LP.footer.access, lang)}</h2>
              <ul>
                <li>
                  <Link to={workspaceRoute}>{workspaceLabel}</Link>
                </li>
                <li>
                  <Link to="/public/verify">{tl(LP.final.qr, lang)}</Link>
                </li>
              </ul>
            </div>
            <div>
              <h2>{tl(LP.footer.data, lang)}</h2>
              <p>{tl(LP.footer.dataBody, lang)}</p>
              <p>{tl(STORY.clock.note, lang)}: {tl(STORY.clock.label, lang)}.</p>
            </div>
          </div>
          <p className="st-footer__base">© {new Date().getFullYear()} ShelfZero</p>
        </div>
      </footer>
    </div>
  );
};
