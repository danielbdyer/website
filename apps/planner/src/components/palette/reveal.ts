// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.

const FLASH_MS = 1700;
const RETRY_MS = 60;
const ATTEMPTS = 8;

/** Scrolls to the first of `ids` that is on screen, a block or else the nearest block above it, and
 *  flashes it. The view it is in may still be rendering, so it tries again a few times. */
export function revealBlock(ids: readonly string[], attempt = 0): void {
  const element = ids
    .map((id) => document.querySelector<HTMLElement>(`[data-block-id="${id}"]`))
    .find((found) => found !== null);
  if (element) {
    element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    element.classList.add('flash');
    globalThis.setTimeout(() => element.classList.remove('flash'), FLASH_MS);
    return;
  }
  if (attempt < ATTEMPTS) globalThis.setTimeout(() => revealBlock(ids, attempt + 1), RETRY_MS);
}
