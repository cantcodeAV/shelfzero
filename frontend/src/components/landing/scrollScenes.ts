import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Tiny scroll-scene engine for the landing page.
 *
 * One passive scroll/resize listener and one requestAnimationFrame per frame measure every
 * registered scene and write its progress (0..1) into the CSS variable `--p`. All motion is then
 * done in CSS with transform / opacity / clip-path, so the browser keeps native scrolling.
 *
 *  - mode 'pin'     : progress through a tall section whose child is `position: sticky`
 *                      (0 when the section top reaches the viewport top, 1 when its bottom
 *                      reaches the viewport bottom).
 *  - mode 'through' : progress while the element travels through the viewport
 *                      (0 when its top enters at the bottom, 1 when its bottom leaves at the top).
 */

type Mode = 'pin' | 'through';
type Listener = (p: number) => void;

interface Scene {
  el: HTMLElement;
  mode: Mode;
  last: number;
  listener?: Listener;
}

const scenes = new Set<Scene>();
let frame = 0;
let bound = false;

const measure = () => {
  frame = 0;
  const vh = window.innerHeight || 1;
  scenes.forEach((s) => {
    const r = s.el.getBoundingClientRect();
    let p: number;
    if (s.mode === 'pin') {
      const span = r.height - vh;
      p = span <= 0 ? (r.top < 0 ? 1 : 0) : -r.top / span;
    } else {
      p = (vh - r.top) / (vh + r.height);
    }
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    if (Math.abs(p - s.last) > 0.0004) {
      s.last = p;
      s.el.style.setProperty('--p', p.toFixed(4));
      s.listener?.(p);
    }
  });
};

const request = () => {
  if (!frame) frame = window.requestAnimationFrame(measure);
};

const bind = () => {
  if (bound) return;
  bound = true;
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
};

const unbindIfIdle = () => {
  if (scenes.size || !bound) return;
  bound = false;
  window.removeEventListener('scroll', request);
  window.removeEventListener('resize', request);
  if (frame) window.cancelAnimationFrame(frame);
  frame = 0;
};

/** Register an element as a scroll scene. The optional listener receives progress on change. */
export function useScene<T extends HTMLElement>(mode: Mode, listener?: Listener): RefObject<T> {
  const ref = useRef<T>(null);
  const listenerRef = useRef<Listener | undefined>(listener);
  listenerRef.current = listener;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const scene: Scene = { el, mode, last: -1, listener: (p) => listenerRef.current?.(p) };
    scenes.add(scene);
    bind();
    request();
    return () => {
      scenes.delete(scene);
      unbindIfIdle();
    };
  }, [mode]);

  return ref;
}

/** Re-measure all scenes (e.g. after content changes height). */
export const refreshScenes = () => request();

/** Adds `is-in` to every `[data-reveal]` inside root once it scrolls into view. */
export function useReveals(root: RefObject<HTMLElement>, deps: unknown[] = []) {
  useEffect(() => {
    const host = root.current;
    if (!host) return undefined;
    const targets = Array.from(host.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)'));
    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach((t) => t.classList.add('is-in'));
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Tracks `prefers-reduced-motion`. */
export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/** Tracks a min-width media query (used to switch pinned layouts off on small screens). */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [match, setMatch] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : true,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return match;
}
