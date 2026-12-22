/**
 * Loads the geometry kernel in the background once the app stands still, so the first exact calculation does
 * not wait for it. Not with data saving on; under automated browsers only when the test asks for it
 * (forma.warm = 1), so the other tests are not slowed down.
 */
import { kernel } from '../kernel/client';

export function warmKernel(delay = 1500) {
  const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (save || (navigator.webdriver && localStorage.getItem('forma.warm') !== '1')) return;
  window.setTimeout(() => {
    const go = () => void kernel.warm().then(() => document.documentElement.setAttribute('data-kernel', 'ready'));
    if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 });
    else go();
  }, delay);
}
