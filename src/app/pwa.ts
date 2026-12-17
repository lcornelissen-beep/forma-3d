/**
 * Offline app (PWA): registers the service worker built by vite.config.ts and offers "install as app".
 * Not in dev mode; under automated browsers only when the test asks for it (forma.sw = 1), so the other
 * tests don't download the whole app into a cache first.
 */
import * as store from '../core/store';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installEvent: InstallPrompt | null = null;

export function canInstall(): boolean {
  return !!installEvent;
}

export function isInstalled(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
}

/** Shows the browser's install dialog, or explains where to find it. */
export async function installApp() {
  if (isInstalled()) return store.toast(store.t('pwa.already'));
  if (!installEvent) return store.toast(store.t('pwa.manual'));
  await installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  if (outcome === 'accepted') store.toast(store.t('pwa.installed'));
}

export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (navigator.webdriver && localStorage.getItem('forma.sw') !== '1') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as InstallPrompt;
  });
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // first install: the app is now cached; later: a new version took over (active on next reload)
    store.toast(store.t(hadController ? 'pwa.updated' : 'pwa.ready'));
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      /* offline mode is a bonus: the app works online without it */
    });
  });
}
