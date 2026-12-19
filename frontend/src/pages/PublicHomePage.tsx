import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { LP, fill, img, tl } from '../components/landing/landingCopy';
import { refreshScenes, useMinWidth, useReducedMotion, useReveals, useScene } from '../components/landing/scrollScenes';
import '../components/landing/landing.css';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import { shelfZeroApi } from '../services/api';
import type { CropType, FarmerLanguage } from '../types/shelfzero';

/* ------------------------------------------------------------------ data */

interface CropRate {
  crop: CropType;
  median: number;
  min: number;
  max: number;
  minMarket: string;
  maxMarket: string;
  count: number;
  date: string;
}

interface GeoCounts {
  apmcs: number;
  cold: number;
}

const CROPS: CropType[] = ['tomato', 'onion', 'potato'];
const LOCALE: Record<FarmerLanguage, string> = { en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

const fmtDate = (iso: string, lang: FarmerLanguage): string => {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' });
};

const cleanSource = (raw: string): string => {
  if (!raw) return '';
  if (raw.includes('data.gov.in')) return 'data.gov.in — Government of India open data (APMC modal prices)';
  return raw.replace(/_/g, ' ');
};

function useCorridorData() {
  const [rates, setRates] = useState<CropRate[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState('');
  const [source, setSource] = useState('');
  const [geo, setGeo] = useState<GeoCounts>({ apmcs: 82, cold: 77 });

  useEffect(() => {
    let alive = true;
    Promise.allSettled([...CROPS.map((c) => shelfZeroApi.getMandiIntelligence(c)), shelfZeroApi.getGeoInfrastructure()]).then(
      (results) => {
        if (!alive) return;
        const next: CropRate[] = [];
        let anyStale = false;
        let newest = '';
        let src = '';
        CROPS.forEach((crop, idx) => {
          const res = results[idx];
          if (res.status !== 'fulfilled') return;
          const payload = res.value as Record<string, unknown>;
          const list = (
            Array.isArray(payload.corridor_markets)
              ? payload.corridor_markets
              : Array.isArray(payload.market_comparisons)
                ? payload.market_comparisons
                : []
          ) as Record<string, unknown>[];
          const fresh = (payload.data_freshness as Record<string, unknown> | undefined) ?? {};
          const prov = (payload.provenance as Record<string, string> | undefined) ?? {};
          if (!src && prov.recent_market_spreads) src = prov.recent_market_spreads;
          if (fresh.is_stale === true) anyStale = true;
          const rows = list
            .map((m) => ({ market: String(m.market ?? ''), price: Number(m.modal_price_inr_q ?? 0), date: String(m.arrival_date ?? '') }))
            .filter((m) => Number.isFinite(m.price) && m.price > 0);
          if (!rows.length) return;
          const lo = rows.reduce((a, b) => (b.price < a.price ? b : a));
          const hi = rows.reduce((a, b) => (b.price > a.price ? b : a));
          const date = String(fresh.latest_arrival_date ?? rows[0].date ?? '');
          if (date > newest) newest = date;
          next.push({
            crop,
            median: median(rows.map((r) => r.price)),
            min: lo.price,
            max: hi.price,
            minMarket: lo.market,
            maxMarket: hi.market,
            count: rows.length,
            date,
          });
        });
        const geoRes = results[3];
        if (geoRes.status === 'fulfilled') {
          const counts = (geoRes.value as { counts?: Record<string, number> }).counts;
          if (counts) {
            setGeo({ apmcs: counts.verified_maharashtra_apmcs ?? 82, cold: counts.mofpi_mh_cold_chains ?? 77 });
          }
        }
        setRates(next);
        setStale(anyStale);
        setLatest(newest);
        setSource(cleanSource(src));
        setStatus(next.length ? 'ready' : 'error');
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  return { rates, status, stale, latest, source, geo };
}

/* ------------------------------------------------------------------ small pieces */

type CSSVars = React.CSSProperties & Record<`--${string}`, string | number>;

const Pic: React.FC<{
  name: string;
  alt: string;
  sizes?: string;
  eager?: boolean;
  pos?: string;
  className?: string;
}> = ({ name, alt, sizes = '100vw', eager = false, pos, className }) => (
  <img
    src={img(name, 'lg')}
    srcSet={`${img(name, 'sm')} 800w, ${img(name, 'lg')} 1344w`}
    sizes={sizes}
    alt={alt}
    width={1344}
    height={756}
    loading={eager ? 'eager' : 'lazy'}
    decoding="async"
    // eslint-disable-next-line react/no-unknown-property
    {...(eager ? { fetchpriority: 'high' } : {})}
    className={className}
    style={pos ? { objectPosition: pos } : undefined}
  />
);

const Lines: React.FC<{ lines: string[]; delay?: number; step?: number }> = ({ lines, delay = 0, step = 0.08 }) => (
  <>
    {lines.map((l, i) => (
      <span className="lp-line" key={`${l}-${i}`}>
        <span style={{ '--d': `${delay + i * step}s` } as CSSVars}>{l}</span>
      </span>
    ))}
  </>
);

const Steps: React.FC = () => (
  <div className="lp-steps" aria-hidden="true">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <span key={i} style={{ '--i': i } as CSSVars} />
    ))}
  </div>
);

const LeafMark: React.FC<{ className?: string; size?: number }> = ({ className, size = 32 }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true">
    <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" fill="#155734" />
    <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" fill="#D97706" />
  </svg>
);

const Arrow: React.FC = () => (
  <span className="lp-btn__arrow" aria-hidden="true">
    <span>→</span>
  </span>
);

const LangSwitch: React.FC<{ language: FarmerLanguage; setLanguage: (l: FarmerLanguage) => void; label: string }> = ({
  language,
  setLanguage,
  label,
}) => (
  <div className="lp-lang" role="group" aria-label={label}>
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

/** Splits copy into words; words wrapped in *stars* are accents. */
const tokenize = (s: string) =>
  s.split(/\s+/).filter(Boolean).map((tok) => {
    const m = tok.match(/^\*(.+?)\*(.*)$/);
    return m ? { text: m[1], tail: m[2], accent: true } : { text: tok, tail: '', accent: false };
  });

/* ------------------------------------------------------------------ page */

export const PublicHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { authSession, productRole } = useShelfZeroContext();
  const { language, setLanguage } = useSiteLanguage();
  const lang = language;
  const reduced = useReducedMotion();
  const desktop = useMinWidth(1024);
  const pinJourney = desktop && !reduced;

  const { rates, status, stale, latest, source, geo } = useCorridorData();
  const tomato = rates.find((r) => r.crop === 'tomato');
  const rateFor = (c: CropType) => rates.find((r) => r.crop === c);

  const workspaceRoute = authSession ? getRoleHomeRoute(productRole) : '/login';
  const farmerRoute = authSession ? (productRole === 'farmer' ? '/farmer' : workspaceRoute) : '/login';

  /* header state */
  const [solid, setSolid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > window.innerHeight * 1.02);
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on, { passive: true });
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  useEffect(() => {
    if (desktop) setMenuOpen(false);
  }, [desktop]);

  /* scenes */
  const [heroLive, setHeroLive] = useState(true);
  const heroRef = useScene<HTMLElement>('pin', (p) => setHeroLive(p < 0.62));
  const problemRef = useScene<HTMLDivElement>('through');
  const statementRef = useScene<HTMLElement>('pin');
  const [step, setStep] = useState(0);
  const journeyRef = useScene<HTMLElement>('pin', (p) => setStep(Math.min(6, Math.floor(p * 7 * 0.9999))));
  const [maskLive, setMaskLive] = useState(false);
  const maskRef = useScene<HTMLElement>('pin', (p) => setMaskLive(p > 0.6));
  const dataRef = useScene<HTMLElement>('through');
  const [finalLive, setFinalLive] = useState(false);
  const finalRef = useScene<HTMLElement>('pin', (p) => setFinalLive(p > 0.3 && p < 0.7));

  /* crop parallax scenes */
  const cropRef0 = useScene<HTMLDivElement>('through');
  const cropRef1 = useScene<HTMLDivElement>('through');
  const cropRef2 = useScene<HTMLDivElement>('through');
  const cropRefs = [cropRef0, cropRef1, cropRef2];

  /* roles: active item follows the scroll position */
  const [role, setRole] = useState(0);
  const roleItems = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setRole(Number((e.target as HTMLElement).dataset.index ?? 0));
        });
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    roleItems.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [desktop]);

  /* reveals */
  const rootRef = useRef<HTMLDivElement>(null);
  useReveals(rootRef, [lang, status, pinJourney, reduced]);
  useEffect(() => {
    refreshScenes();
  }, [lang, status, pinJourney]);

  const statementWords = useMemo(() => tokenize(LP.statement[lang] ?? LP.statement.en), [lang]);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const heroDelay = 0.15;

  const navLinks = [
    { href: '#overview', label: tl(LP.nav.overview, lang) },
    { href: '#how-it-works', label: tl(LP.nav.how, lang) },
    { href: '#crops', label: tl(LP.nav.crops, lang) },
    { href: '#roles', label: tl(LP.nav.roles, lang) },
    { href: '#rates', label: tl(LP.nav.rates, lang) },
  ];

  const headerCta = authSession ? (
    <button type="button" className="lp-btn lp-btn--mustard lp-header__cta" onClick={() => navigate(workspaceRoute)}>
      {tl(LP.nav.openWorkspace, lang)}
      <Arrow />
    </button>
  ) : (
    <Link to="/login" className="lp-btn lp-btn--mustard lp-header__cta">
      {tl(LP.nav.signIn, lang)}
      <Arrow />
    </Link>
  );

  const marquee = tl(LP.together.marquee, lang);
  const marqueeParts = `${marquee} ${marquee} ${marquee}`.split('·');

  return (
    <div ref={rootRef} data-no-translate="true" lang={lang} className={`lp${reduced ? ' lp--still' : ''}`}>
      {/* ---------------- header ---------------- */}
      <header className="lp-header" data-solid={solid || menuOpen} data-open={menuOpen}>
        <div className="lp-wrap lp-header__inner">
          <div>
            <nav className="lp-header__nav" aria-label="Landing sections">
              {navLinks.map((l) => (
                <a key={l.href} href={l.href}>
                  {l.label}
                </a>
              ))}
            </nav>
            <button
              type="button"
              className="lp-header__menu"
              aria-expanded={menuOpen}
              aria-controls="lp-drawer"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="lp-burger" aria-hidden="true" />
              {menuOpen ? tl(LP.nav.close, lang) : tl(LP.nav.menu, lang)}
            </button>
          </div>
          <Link to="/" className="lp-logo" aria-label="ShelfZero home" onClick={() => window.scrollTo({ top: 0 })}>
            <LeafMark size={30} />
            <span className="lp-logo__word">
              <span style={{ color: solid || menuOpen ? '#155734' : 'inherit' }}>Shelf</span>
              <span style={{ color: '#D97706' }}>Zero</span>
            </span>
          </Link>
          <div className="lp-header__right">
            <LangSwitch language={lang} setLanguage={setLanguage} label={tl(LP.nav.language, lang)} />
            {headerCta}
          </div>
        </div>
      </header>
      <div id="lp-drawer" className="lp-drawer" data-open={menuOpen} aria-hidden={!menuOpen}>
        <nav className="lp-drawer__links" aria-label="Landing sections">
          {navLinks.map((l) => (
            <a key={l.href} href={l.href} onClick={closeMenu} tabIndex={menuOpen ? 0 : -1}>
              {l.label}
              <span aria-hidden="true">→</span>
            </a>
          ))}
        </nav>
        <div className="lp-drawer__foot">
          <LangSwitch language={lang} setLanguage={setLanguage} label={tl(LP.nav.language, lang)} />
        </div>
      </div>

      <main>
        {/* ---------------- 1. hero ---------------- */}
        <section ref={heroRef} className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-hero__sticky">
            <div className="lp-hero__bg" aria-hidden="true">
              <Pic name="farm-sunrise" alt="" eager />
            </div>
            <div className="lp-hero__arch" aria-hidden="true">
              <div className="lp-hero__arch-inner">
                <Pic name="hero-farmer" alt="" eager sizes="340px" />
              </div>
              <span className="lp-hero__arch-tag">{tl(LP.hero.metaCrops, lang)}</span>
            </div>
            <div className="lp-hero__content lp-wrap" style={{ visibility: heroLive || reduced ? 'visible' : 'hidden' }}>
              <p className="lp-kicker lp-hero__eyebrow" data-intro style={{ '--d': '0.1s' } as CSSVars}>
                {tl(LP.hero.eyebrow, lang)}
              </p>
              <h1 id="lp-hero-title" className="lp-display lp-hero__title" key={lang}>
                <Lines lines={[tl(LP.hero.line1, lang), tl(LP.hero.line2, lang)]} delay={heroDelay} step={0.12} />
              </h1>
              <div className="lp-hero__bottom">
                <div>
                  <p className="lp-hero__sub" data-intro style={{ '--d': '0.55s' } as CSSVars}>
                    {tl(LP.hero.sub, lang)}
                  </p>
                  <div className="lp-hero__ctas" data-intro style={{ '--d': '0.7s' } as CSSVars}>
                    <button type="button" className="lp-btn lp-btn--mustard" onClick={() => navigate(farmerRoute)}>
                      {tl(LP.hero.ctaFarmer, lang)}
                      <Arrow />
                    </button>
                    <a href="#overview" className="lp-btn lp-btn--ghost-light">
                      {tl(LP.hero.ctaExplore, lang)}
                    </a>
                  </div>
                </div>
                <dl className="lp-hero__meta" data-intro style={{ '--d': '0.85s' } as CSSVars}>
                  <div>
                    <dt className="sr-only">{tl(LP.hero.metaApmcs, lang)}</dt>
                    <dd>
                      <strong>{geo.apmcs}</strong>
                      <span>{tl(LP.hero.metaApmcs, lang)}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">{tl(LP.hero.metaCold, lang)}</dt>
                    <dd>
                      <strong>{geo.cold}</strong>
                      <span>{tl(LP.hero.metaCold, lang)}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">{tl(LP.hero.metaCrops, lang)}</dt>
                    <dd>
                      <strong>3</strong>
                      <span>{tl(LP.hero.metaCrops, lang)}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <span className="lp-hero__scroll lp-kicker" aria-hidden="true">
              {tl(LP.hero.scroll, lang)}
              <i />
            </span>
            <Steps />
          </div>
        </section>

        {/* ---------------- 2. the problem ---------------- */}
        <section id="overview" className="lp-problem" aria-labelledby="lp-problem-title">
          <div className="lp-wrap">
            <p className="lp-kicker" style={{ color: 'var(--olive)' }} data-reveal="fade">
              {tl(LP.problem.kicker, lang)}
            </p>
            <div ref={problemRef} className="lp-problem__row" style={{ marginTop: '2.5rem' }}>
              <h2 id="lp-problem-title" className="lp-display lp-problem__word" data-reveal="lines">
                <Lines lines={[tl(LP.problem.sameCrop, lang)]} />
              </h2>
              <div className="lp-problem__media">
                <Pic name="tomato" alt={tl(LP.crops.items[0].name, lang)} sizes="(min-width: 900px) 380px, 78vw" />
              </div>
              <p className="lp-display lp-problem__word lp-problem__word--right" data-reveal="lines">
                <Lines lines={[tl(LP.problem.sameDay, lang)]} delay={0.15} />
              </p>
            </div>

            {tomato && tomato.count > 1 ? (
              <div className="lp-problem__prices">
                <div className="lp-price lp-price--low" data-reveal="fade">
                  <p className="lp-kicker lp-price__label">{tl(LP.problem.lowest, lang)}</p>
                  <p className="lp-display lp-price__value">{inr(tomato.min)}</p>
                  <p className="lp-price__market">
                    {tomato.minMarket} · <span style={{ color: 'var(--muted)', fontWeight: 500 }}>{tl(LP.problem.perQ, lang)}</span>
                  </p>
                </div>
                <div className="lp-price lp-price--high" data-reveal="fade" style={{ '--d': '0.12s' } as CSSVars}>
                  <p className="lp-kicker lp-price__label">{tl(LP.problem.highest, lang)}</p>
                  <p className="lp-display lp-price__value">{inr(tomato.max)}</p>
                  <p className="lp-price__market">
                    {tomato.maxMarket} · <span style={{ color: 'var(--muted)', fontWeight: 500 }}>{tl(LP.problem.perQ, lang)}</span>
                  </p>
                </div>
              </div>
            ) : null}

            <div className="lp-problem__foot">
              <p className="lp-display lp-problem__closing" data-reveal="fade">
                {tl(LP.problem.closing, lang)}
              </p>
              <p className="lp-problem__caption" data-reveal="fade" style={{ '--d': '0.1s' } as CSSVars}>
                {tomato && tomato.count > 1
                  ? fill(tl(LP.problem.caption, lang), { date: fmtDate(tomato.date, lang), n: tomato.count })
                  : tl(LP.problem.fallback, lang)}
                {tomato && stale ? ` (${tl(LP.problem.notLive, lang)})` : ''}
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- 3. statement ---------------- */}
        <section ref={statementRef} className="lp-statement" aria-label={LP.statement[lang].replace(/\*/g, '')}>
          <div className="lp-statement__sticky">
            <p className="lp-kicker lp-statement__kicker" aria-hidden="true">
              ShelfZero
            </p>
            <div className="lp-wrap">
              <p className="lp-display lp-statement__text" aria-hidden="true">
                {statementWords.map((w, i) => (
                  <React.Fragment key={`${w.text}-${i}`}>
                    <span
                      className={`lp-word${w.accent ? ' lp-word--accent' : ''}`}
                      style={{ '--i': i, '--n': statementWords.length } as CSSVars}
                    >
                      {w.text}
                      {w.tail}
                    </span>{' '}
                  </React.Fragment>
                ))}
              </p>
            </div>
            <div className="lp-statement__bar" aria-hidden="true" />
          </div>
        </section>

        {/* ---------------- 4. journey ---------------- */}
        <section
          id="how-it-works"
          ref={journeyRef}
          className={`lp-journey ${pinJourney ? 'lp-journey--pinned' : 'lp-journey--stacked'}`}
          aria-labelledby="lp-journey-title"
        >
          {pinJourney ? (
            <div className="lp-journey__sticky lp-wrap">
              <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <p className="lp-kicker lp-journey__kicker">{tl(LP.journey.kicker, lang)}</p>
                <h2 id="lp-journey-title" className="lp-display lp-journey__title">
                  {tl(LP.journey.title, lang)}
                </h2>
                <p className="lp-journey__sub">{tl(LP.journey.sub, lang)}</p>
                <ol className="lp-journey__list">
                  {LP.journey.steps.map((s, i) => (
                    <li key={i} className="lp-jstep" data-active={i === step} aria-current={i === step ? 'step' : undefined}>
                      <span className="lp-jstep__num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="lp-jstep__title">{tl(s.title, lang)}</span>
                      <span className="lp-jstep__desc">
                        <span>{tl(s.desc, lang)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="lp-journey__stage" aria-hidden="true">
                {LP.journey.steps.map((s, i) => (
                  <div key={i} className="lp-journey__frame" data-state={i === step ? 'on' : i < step ? 'past' : 'next'}>
                    <Pic name={s.img} alt="" sizes="55vw" pos={s.pos} />
                  </div>
                ))}
                <div className="lp-journey__caption">
                  <span className="lp-journey__count">
                    {String(step + 1).padStart(2, '0')}
                    <small>/ 07</small>
                  </span>
                  <span className="lp-journey__cap-title">
                    <span key={`${step}-${lang}`}>{tl(LP.journey.steps[step].title, lang)}</span>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="lp-wrap">
              <p className="lp-kicker lp-journey__kicker" data-reveal="fade">
                {tl(LP.journey.kicker, lang)}
              </p>
              <h2 id="lp-journey-title" className="lp-display lp-journey__title" data-reveal="fade">
                {tl(LP.journey.title, lang)}
              </h2>
              <p className="lp-journey__sub" data-reveal="fade">
                {tl(LP.journey.sub, lang)}
              </p>
              <ol className="lp-journey__stack">
                {LP.journey.steps.map((s, i) => (
                  <li key={i} className="lp-jcard">
                    <div className="lp-jcard__media" data-reveal="clip">
                      <Pic name={s.img} alt={tl(s.title, lang)} sizes="(min-width: 700px) 50vw, 100vw" pos={s.pos} />
                    </div>
                    <div className="lp-jcard__head" data-reveal="fade">
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <h3>{tl(s.title, lang)}</h3>
                    </div>
                    <p data-reveal="fade">{tl(s.desc, lang)}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>

        {/* ---------------- 5. crops ---------------- */}
        <section id="crops" className="lp-crops" aria-labelledby="lp-crops-title">
          <div className="lp-wrap">
            <div className="lp-crops__head">
              <div>
                <p className="lp-kicker lp-crops__kicker" data-reveal="fade">
                  {tl(LP.crops.kicker, lang)}
                </p>
                <h2 id="lp-crops-title" className="lp-display lp-crops__title" style={{ marginTop: '1rem' }} data-reveal="fade">
                  {tl(LP.crops.title, lang)}
                </h2>
              </div>
            </div>
            {LP.crops.items.map((c, i) => {
              const r = rateFor(c.crop);
              return (
                <article key={c.crop} className="lp-crop">
                  <div className="lp-crop__media" data-reveal="clip" ref={cropRefs[i]}>
                    <div className="lp-crop__parallax">
                      <Pic name={c.img} alt={tl(c.name, lang)} sizes="(min-width: 900px) 58vw, 100vw" />
                    </div>
                  </div>
                  <div>
                    <p className="lp-kicker lp-crop__region" data-reveal="fade">
                      {tl(c.region, lang)}
                    </p>
                    <h3 className="lp-display lp-crop__name" data-reveal="fade" style={{ '--d': '0.06s' } as CSSVars}>
                      {tl(c.name, lang)}
                    </h3>
                    <p className="lp-crop__tip" data-reveal="fade" style={{ '--d': '0.12s' } as CSSVars}>
                      {tl(c.tip, lang)}
                    </p>
                    <span className="lp-crop__temp" data-reveal="fade" style={{ '--d': '0.18s' } as CSSVars}>
                      {tl(c.temp, lang)}
                    </span>
                    {r ? (
                      <dl className="lp-crop__rate" data-reveal="fade" style={{ '--d': '0.24s' } as CSSVars}>
                        <div>
                          <dt>{tl(LP.crops.median, lang)}</dt>
                          <dd>
                            {inr(r.median)} <small>/ q</small>
                          </dd>
                        </div>
                        <div>
                          <dt>{tl(LP.crops.range, lang)}</dt>
                          <dd>
                            {inr(r.min)}–{inr(r.max).slice(1)} <small>· {fmtDate(r.date, lang)}</small>
                          </dd>
                        </div>
                      </dl>
                    ) : null}
                    <div>
                      <Link to={farmerRoute} className="lp-link lp-crop__cta">
                        {tl(LP.crops.cta, lang)} <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ---------------- 6. marquee → leaf reveal → Sell Together ---------------- */}
        <section ref={maskRef} className="lp-mask" data-live={maskLive} aria-labelledby="lp-together-title">
          <div className="lp-mask__sticky">
            <div className="lp-mask__img" aria-hidden="true">
              <Pic name="reefer-freight-corridor" alt="" />
            </div>
            <svg className="lp-mask__svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <defs>
                <mask id="lp-leaf-mask" maskUnits="userSpaceOnUse" x="-100" y="-100" width="300" height="300">
                  <rect x="-100" y="-100" width="300" height="300" fill="#fff" />
                  <g className="lp-mask__leaf" fill="#000">
                    <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" />
                    <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" />
                  </g>
                </mask>
              </defs>
              <rect x="-100" y="-100" width="300" height="300" fill="#faf1d4" mask="url(#lp-leaf-mask)" />
            </svg>
            <p className="lp-display lp-mask__marquee" aria-hidden="true">
              {marqueeParts.map((part, i) => (
                <React.Fragment key={i}>
                  {part}
                  {i < marqueeParts.length - 1 ? <span>·</span> : null}
                </React.Fragment>
              ))}
            </p>
            <div className="lp-together">
              <p className="lp-kicker lp-together__kicker">{tl(LP.together.kicker, lang)}</p>
              <h2 id="lp-together-title" className="lp-display lp-together__title">
                {tl(LP.together.title, lang)}
              </h2>
              <p className="lp-together__body">{tl(LP.together.body, lang)}</p>
              <ul className="lp-together__points">
                {LP.together.points.map((pt, i) => (
                  <li key={i}>{tl(pt, lang)}</li>
                ))}
              </ul>
              <div className="lp-together__cta">
                <button
                  type="button"
                  className="lp-btn lp-btn--mustard"
                  onClick={() => navigate(authSession ? (productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator' ? '/together' : workspaceRoute) : '/login')}
                  tabIndex={maskLive || reduced ? 0 : -1}
                >
                  {tl(LP.together.cta, lang)}
                  <Arrow />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- 7. roles ---------------- */}
        <section id="roles" className="lp-roles" aria-labelledby="lp-roles-title">
          <div className="lp-wrap lp-roles__grid">
            <div className="lp-roles__aside">
              <p className="lp-kicker lp-roles__kicker" data-reveal="fade">
                {tl(LP.roles.kicker, lang)}
              </p>
              <h2 id="lp-roles-title" className="lp-display lp-roles__title" data-reveal="fade">
                {tl(LP.roles.title, lang)}
              </h2>
              <p className="lp-roles__sub" data-reveal="fade">
                {tl(LP.roles.sub, lang)}
              </p>
              {desktop ? (
                <div className="lp-roles__stage" aria-hidden="true">
                  {LP.roles.items.map((r, i) => (
                    <div key={i} className="lp-roles__frame" data-on={i === role}>
                      <Pic name={r.img} alt="" sizes="45vw" pos={r.pos} />
                    </div>
                  ))}
                  <span className="lp-roles__badge">{tl(LP.roles.items[role].badge, lang)}</span>
                </div>
              ) : null}
            </div>
            <div>
              {LP.roles.items.map((r, i) => (
                <article
                  key={i}
                  ref={(el) => {
                    roleItems.current[i] = el;
                  }}
                  data-index={i}
                  data-on={i === role}
                  className="lp-role"
                >
                  <p className="lp-role__num">{String(i + 1).padStart(2, '0')} / 06</p>
                  <h3 className="lp-display lp-role__title">{tl(r.title, lang)}</h3>
                  <p className="lp-kicker lp-role__badge">{tl(r.badge, lang)}</p>
                  {!desktop ? (
                    <div className="lp-role__inline" data-reveal="clip">
                      <Pic name={r.img} alt={tl(r.title, lang)} sizes="100vw" pos={r.pos} />
                    </div>
                  ) : null}
                  <p className="lp-role__desc">{tl(r.desc, lang)}</p>
                  <p className="lp-role__meta">
                    <span>{tl(LP.roles.decision, lang)}</span>
                    <span>{tl(LP.roles.audit, lang)}</span>
                  </p>
                  <div style={{ marginTop: '0.75rem' }}>
                    <Link to={authSession ? workspaceRoute : '/login'} className="lp-link" style={{ color: 'var(--green)' }}>
                      {tl(LP.roles.open, lang)} <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ---------------- 8. engines + rates ---------------- */}
        <section ref={dataRef} className="lp-data" aria-labelledby="lp-engines-title">
          <div className="lp-wrap">
            <p className="lp-kicker lp-data__kicker" data-reveal="fade">
              {tl(LP.engines.kicker, lang)}
            </p>
            <h2 id="lp-engines-title" className="lp-display lp-data__title" data-reveal="fade">
              {tl(LP.engines.title, lang)}
            </h2>
            <ol className="lp-engines">
              {LP.engines.items.map((e, i) => (
                <li key={i} className="lp-engine" data-reveal="fade" style={{ '--d': `${(i % 2) * 0.08}s` } as CSSVars}>
                  <span className="lp-engine__num">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{tl(e.title, lang)}</h3>
                  <p>{tl(e.desc, lang)}</p>
                </li>
              ))}
            </ol>

            <div id="rates" className="lp-rates">
              <div>
                <p className="lp-kicker lp-data__kicker" data-reveal="fade">
                  {tl(LP.rates.kicker, lang)}
                </p>
                <h2 className="lp-display lp-rates__title" data-reveal="fade">
                  {tl(LP.rates.title, lang)}
                </h2>
                <p className="lp-rates__note" data-reveal="fade">
                  {tl(LP.rates.note, lang)}
                </p>
                {stale && latest ? (
                  <p className="lp-rates__stale" role="status">
                    {fill(tl(LP.rates.stale, lang), { date: fmtDate(latest, lang) })}
                  </p>
                ) : null}
                <div style={{ marginTop: '0.75rem' }}>
                  <Link to={farmerRoute} className="lp-link">
                    {tl(LP.rates.compare, lang)} <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
              <div data-reveal="fade">
                {status === 'loading' ? (
                  <p className="lp-rates__msg" role="status">
                    {tl(LP.rates.loading, lang)}
                  </p>
                ) : status === 'error' ? (
                  <p className="lp-rates__msg">{tl(LP.rates.unavailable, lang)}</p>
                ) : (
                  <div className="lp-rates__scroll">
                    <table className="lp-rates__table">
                      <thead>
                        <tr>
                          <th scope="col">{tl(LP.rates.crop, lang)}</th>
                          <th scope="col">{tl(LP.rates.median, lang)}</th>
                          <th scope="col">{tl(LP.rates.range, lang)}</th>
                          <th scope="col" className="lp-rates__hide-sm">
                            {tl(LP.rates.mandis, lang)}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rates.map((r) => {
                          const item = LP.crops.items.find((c) => c.crop === r.crop);
                          return (
                            <tr key={r.crop}>
                              <td className="lp-rates__crop">
                                {item ? tl(item.name, lang) : r.crop}
                                <small>
                                  {tl(LP.rates.observed, lang)} {fmtDate(r.date, lang)}
                                </small>
                              </td>
                              <td>
                                <strong>{inr(r.median)}</strong>
                                <small>₹{(r.median / 100).toFixed(1)}/kg</small>
                              </td>
                              <td>
                                {inr(r.min)} – {inr(r.max)}
                                <small>
                                  {r.minMarket} → {r.maxMarket}
                                </small>
                              </td>
                              <td className="lp-rates__hide-sm">{r.count}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {source ? (
                  <p className="lp-rates__src">
                    {tl(LP.rates.source, lang)}: {source}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- 9. final ---------------- */}
        <section ref={finalRef} className="lp-final" aria-labelledby="lp-final-title">
          <div className="lp-final__sticky">
            <div className="lp-final__img" aria-hidden="true">
              <Pic name="fpo-collection-center" alt="" />
            </div>
            <div className="lp-final__content">
              <h2 id="lp-final-title" className="lp-display" style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="lp-final__line lp-final__line--a">{tl(LP.final.line1, lang)}</span>
                <span className="lp-final__line lp-final__line--b">{tl(LP.final.line2, lang)}</span>
              </h2>
              <div className="lp-final__foot" style={{ visibility: finalLive || reduced ? 'visible' : 'hidden' }}>
                <p>{tl(LP.final.sub, lang)}</p>
                <div className="lp-final__ctas">
                  <Link to={authSession ? workspaceRoute : '/login'} className="lp-btn lp-btn--mustard">
                    {authSession ? tl(LP.nav.openWorkspace, lang) : tl(LP.final.cta, lang)}
                    <Arrow />
                  </Link>
                  <Link to="/public/verify" className="lp-btn lp-btn--ghost-light">
                    {tl(LP.final.qr, lang)}
                  </Link>
                </div>
              </div>
            </div>
            <Steps />
          </div>
        </section>
      </main>

      {/* ---------------- 10. footer ---------------- */}
      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer__grid">
            <div>
              <Link to="/" className="lp-logo" onClick={() => window.scrollTo({ top: 0 })} aria-label="ShelfZero home">
                <LeafMark size={30} />
                <span className="lp-logo__word">
                  <span style={{ color: '#155734' }}>Shelf</span>
                  <span style={{ color: '#D97706' }}>Zero</span>
                </span>
              </Link>
              <p className="lp-footer__tag">{tl(LP.footer.tagline, lang)}</p>
            </div>
            <div>
              <h4 className="lp-kicker">{tl(LP.footer.explore, lang)}</h4>
              <ul>
                {navLinks.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="lp-link">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="lp-kicker">{tl(LP.footer.access, lang)}</h4>
              <ul>
                <li>
                  <Link to={authSession ? workspaceRoute : '/login'} className="lp-link">
                    {authSession ? tl(LP.nav.openWorkspace, lang) : tl(LP.nav.signIn, lang)}
                  </Link>
                </li>
                <li>
                  <Link to="/public/verify" className="lp-link">
                    {tl(LP.final.qr, lang)}
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="lp-kicker">{tl(LP.footer.data, lang)}</h4>
              <p className="lp-footer__data">{tl(LP.footer.dataBody, lang)}</p>
              <div style={{ marginTop: '1rem' }}>
                <LangSwitch language={lang} setLanguage={setLanguage} label={tl(LP.nav.language, lang)} />
              </div>
            </div>
          </div>
          <div className="lp-footer__mark" data-reveal="fade" aria-hidden="true">
            <LeafMark />
          </div>
          <p className="lp-footer__word" aria-hidden="true">
            <span style={{ color: '#155734' }}>Shelf</span>
            <span style={{ color: '#D97706' }}>Zero</span>
          </p>
          <div className="lp-footer__base">
            <span>© {new Date().getFullYear()} ShelfZero</span>
            <span>{tl(LP.footer.tagline, lang)}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PublicHomePage;
