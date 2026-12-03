// Registers the service worker (offline support, installability) and tells it what to cache.
import { toast } from './utils.js';

export function initPWA() {
  if (!('serviceWorker' in navigator)) return;
  const build = document.querySelector('meta[name="sv-build"]')?.content || 'dev';

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const notifyUpdate = () => toast('A new version is ready. Close and reopen the app to update.', 'info', 8000);

    // A new version waits until the old tabs are closed.
    if (reg.waiting && navigator.serviceWorker.controller) notifyUpdate();
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate();
      });
    });

    return navigator.serviceWorker.ready;
  }).then((ready) => {
    // Once the worker is active, cache the files this page has loaded so the app works offline.
    const urls = performance.getEntriesByType('resource')
      .map(e => e.name)
      .filter(u => u.startsWith(location.origin));
    urls.push(new URL('./index.html', location.href).href);
    ready.active?.postMessage({ type: 'cache', build, urls: [...new Set(urls)] });
  }).catch(() => { /* not available here (e.g. plain http on a LAN address) */ });
}
