/** Brings the work list of a home page into view, after the filter above it has changed. */
export function showList(id = 'work-list'): void {
  window.setTimeout(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, 60);
}
