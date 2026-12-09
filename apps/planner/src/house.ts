// The house's material, worn by the planner when Settings › Appearance › Look is House (house.css).
// What CSS alone can't do lives here: when the theme or the look changes, every color crossfades together
// over half a second, the way a room dims, rather than the page snapping to its new colors. Written here,
// so it meets the house's bar from birth.

import './house.css';

const CROSSFADE_MS = 500;
const WATCHED = ['data-theme', 'data-look'];

const reducedMotion = () => globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;

const attributeChanged = (root: HTMLElement, name: string | null, was: string | null): boolean =>
  name !== null && root.getAttribute(name) !== was;

/** Watch <html> for a change of theme or look, and the system's own light and dark, and hold the
 *  transition class on <html> while its colors change; then let hover be quick again. Once, at start. */
export const watchThemeChanges = (root: HTMLElement = document.documentElement): (() => void) => {
  const timer: { current?: ReturnType<typeof setTimeout> } = {};
  const onChange = () => {
    if (reducedMotion()) return;
    root.classList.add('theme-transitioning');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      root.classList.remove('theme-transitioning');
    }, CROSSFADE_MS);
  };
  // The app sets these on every change of settings; only a real change of value dims the room.
  const observer = new MutationObserver((records) => {
    if (
      records.some(({ attributeName, oldValue }) => attributeChanged(root, attributeName, oldValue))
    ) {
      onChange();
    }
  });
  observer.observe(root, { attributes: true, attributeFilter: WATCHED, attributeOldValue: true });
  const system = globalThis.matchMedia('(prefers-color-scheme: dark)');
  system.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    system.removeEventListener('change', onChange);
  };
};
