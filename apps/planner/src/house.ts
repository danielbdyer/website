// Loads the house look (house.css), used when Settings › Appearance › Look is House, and handles what CSS
// alone can't: when the theme or the look changes, every color crossfades together over half a second
// instead of switching at once.

import './house.css';

const CROSSFADE_MS = 500;
const WATCHED = ['data-theme', 'data-look'];

const reducedMotion = () => globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;

const attributeChanged = (root: HTMLElement, name: string | null, was: string | null): boolean =>
  name !== null && root.getAttribute(name) !== was;

/** Watches <html> for a change of theme or look, and the system's light or dark setting, and adds the
 *  transition class to <html> while the colors change, then removes it so hover stays fast. Call once. */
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
  // The app sets these attributes on every settings change; only a change of value starts the crossfade.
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
