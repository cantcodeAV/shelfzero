import React, { useEffect, useRef, useState } from 'react';
import type { FarmerLanguage } from '../../types/shelfzero';
import { tl } from './landingCopy';
import { DAY, LINES, STORY } from './storyCopy';
import type { StoryWorld, WorldCopy } from './world/world';

export interface StoryProgress {
  /** Scene index plus progress within it. */
  t: number;
  /** For each scene, the share of its scroll during which it stays pinned. */
  holds: number[];
  /** True while a solid section hides the 3D canvas completely. */
  covered: boolean;
  /** True while a solid section or the footer overlaps the lower part of the screen. */
  busy: boolean;
}

/** Reads the scroll position off the `[data-beat]` sections. */
export function readStory(root: HTMLElement): StoryProgress {
  const vh = window.innerHeight || 1;
  const beats = Array.from(root.querySelectorAll<HTMLElement>('[data-beat]'));
  const holds = beats.map((b) => Math.max(0.05, 1 - vh / Math.max(vh * 1.06, b.offsetHeight)));
  let t = 0;
  beats.forEach((b, i) => {
    const r = b.getBoundingClientRect();
    if (r.top <= 1) t = i + Math.min(0.9999, Math.max(0, -r.top / r.height));
    else if (b.dataset.cut === 'true' && r.top < vh) t = i;
  });
  let covered = false;
  let busy = false;
  root.querySelectorAll<HTMLElement>('[data-solid-section]').forEach((s) => {
    const r = s.getBoundingClientRect();
    if (r.top <= 0 && r.bottom >= vh) covered = true;
    if (r.top < vh * 0.9 && r.bottom > vh * 0.12) busy = true;
  });
  return { t, holds, covered, busy };
}

const LOCALE: Record<FarmerLanguage, string> = { en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' };
const CIRC = 2 * Math.PI * 25;

export const StoryStage: React.FC<{
  rootRef: React.RefObject<HTMLDivElement>;
  lang: FarmerLanguage;
  reduced: boolean;
  copy: WorldCopy;
}> = ({ rootRef, lang, reduced, copy }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<StoryWorld | null>(null);
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const progress = useRef<StoryProgress>({ t: 0, holds: [], covered: false, busy: false });
  const bubbleRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  const [line, setLine] = useState(0);
  const lineRef = useRef(0);

  /* scroll → story */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let frame = 0;
    const fmt = new Intl.DateTimeFormat(LOCALE[lang], { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });
    const read = () => {
      frame = 0;
      const p = readStory(root);
      progress.current = p;
      const beat = Math.min(DAY.length - 1, Math.floor(p.t));
      const u = p.t - beat;
      root.dataset.scene = String(u > 0.5 + (p.holds[beat] ?? 0.5) / 2 && beat < DAY.length - 1 ? beat + 1 : beat);
      const a = DAY[beat];
      const b = DAY[Math.min(DAY.length - 1, beat + 1)];
      const fresh = a.fresh + (b.fresh - a.fresh) * u;
      const min = Math.round((a.min + (b.min - a.min) * u) / 5) * 5;
      if (ringRef.current) {
        ringRef.current.style.strokeDashoffset = String(CIRC * (1 - fresh / 100));
        ringRef.current.style.stroke = fresh > 85 ? '#7cc142' : '#ffb12b';
      }
      if (timeRef.current) timeRef.current.textContent = fmt.format(new Date(min * 60000));
      if (hudRef.current) hudRef.current.dataset.off = String(p.busy);
      // The 3D loop pauses while covered, so hide the bubble from here too.
      if (p.busy && bubbleRef.current) bubbleRef.current.dataset.on = 'false';

      const inHold = u / Math.max(0.01, p.holds[beat] ?? 0.5);
      const found = LINES.findIndex((l) => l.beat === beat && inHold >= l.from && inHold < l.to);
      if (found !== lineRef.current) {
        lineRef.current = found;
        if (found >= 0) setLine(found);
      }
      const w = worldRef.current;
      if (w) {
        w.setTime(p.t, p.holds);
        w.talk(found >= 0 ? LINES[found].who : null);
        w.setActive(!p.covered && !document.hidden);
      }
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    const ro = new ResizeObserver(request);
    ro.observe(root);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request, { passive: true });
    document.addEventListener('visibilitychange', request);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
      document.removeEventListener('visibilitychange', request);
    };
  }, [rootRef, lang, ready]);

  /* the 3D world, loaded after first paint */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let dead = false;
    let world: StoryWorld | null = null;
    const onResize = () => world?.resize();
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      world?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    const onTap = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('a, button, input, table')) return;
      world?.tap((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    const fonts = Promise.race([
      Promise.all([document.fonts?.load('400 40px "Yatra One"', 'ShelfZero पुणे'), document.fonts?.load('700 40px Mukta', 'पुणे 210')]).catch(() => undefined),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    Promise.all([import('./world/world'), fonts])
      .then(async ([{ createWorld }]) => {
        if (dead) return;
        world = createWorld(canvas, { reduced, small: window.matchMedia('(max-width: 820px), (pointer: coarse)').matches });
        worldRef.current = world;
        world.setCopy(copyRef.current);
        world.setTime(progress.current.t, progress.current.holds);
        await world.warm();
        if (dead) return;
        world.setTime(progress.current.t, progress.current.holds);
        world.snap();
        const size = { key: '', w: 0, h: 0 };
        world.onFrame = () => {
          const el = bubbleRef.current;
          if (!el || !world) return;
          const idx = lineRef.current;
          const l = idx >= 0 ? LINES[idx] : null;
          const a = l ? world.anchors[l.who] : null;
          const show = Boolean(a?.on) && !progress.current.busy;
          el.dataset.on = String(show);
          if (!a || !show) return;
          const W = window.innerWidth;
          // Measure only when the line changes; reading layout every frame is slow.
          const key = `${idx}|${W}|${el.textContent}`;
          if (key !== size.key) Object.assign(size, { key, w: el.offsetWidth, h: el.offsetHeight });
          const half = size.w / 2 + 12;
          // Keep the bubble off the copy column on wide screens.
          const min = W > 900 ? W * 0.43 + half : half;
          const x = Math.min(W - half, Math.max(min, a.x));
          const y = Math.min(window.innerHeight - 90, Math.max(size.h + (W > 900 ? 84 : 76), a.y));
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.style.setProperty('--tail', `${Math.max(-half + 34, Math.min(half - 34, a.x - x)).toFixed(1)}px`);
        };
        world.draw(0.016);
        world.setActive(!progress.current.covered && !document.hidden);
        if (import.meta.env.DEV) (window as unknown as { __story?: StoryWorld }).__story = world;
        setReady(true);
      })
      .catch((err: unknown) => {
        // No WebGL: the painted skies behind the copy carry the page.
        console.warn('3D story unavailable, showing the flat version.', err);
      });

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('click', onTap);
    return () => {
      dead = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onTap);
      worldRef.current = null;
      world?.dispose();
    };
  }, [reduced]);

  useEffect(() => {
    worldRef.current?.setCopy(copy);
  }, [copy]);

  const l = LINES[line];

  return (
    <>
    <div className="st-stage" aria-hidden="true">
      <div className="st-sky" />
      <canvas ref={canvasRef} className="st-canvas" data-ready={ready} />
    </div>
    <div className="st-over" aria-hidden="true">
      <div ref={bubbleRef} className="st-bubble" data-on="false" data-who={l.who}>
        <span key={`${line}-${lang}`}>{tl(l.text, lang)}</span>
      </div>
      <div ref={hudRef} className="st-clock" title={tl(STORY.clock.note, lang)}>
        <svg viewBox="0 0 64 64" width="64" height="64">
          <circle cx="32" cy="32" r="25" fill="none" stroke="rgba(255,240,207,.25)" strokeWidth="7" />
          <circle ref={ringRef} cx="32" cy="32" r="25" fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={CIRC} transform="rotate(-90 32 32)" />
          <ellipse cx="32" cy="34" rx="13" ry="11.5" fill="#f5351f" />
          <path d="M32 24c-3-4-7-4-9-2 3 2 6 3 9 2Zm0 0c3-4 7-4 9-2-3 2-6 3-9 2Z" fill="#8ed63f" />
          <ellipse cx="28" cy="33.5" rx="1.6" ry="2.6" fill="#22152b" />
          <ellipse cx="36" cy="33.5" rx="1.6" ry="2.6" fill="#22152b" />
        </svg>
        <span className="st-clock__text">
          <span ref={timeRef} className="st-clock__time" />
          <span className="st-clock__label">{tl(STORY.clock.label, lang)}</span>
        </span>
      </div>
    </div>
    </>
  );
};
