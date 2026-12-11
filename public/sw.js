/* Vite dev only. The production build overwrites this URL with its offline worker.
 * A worker installed by an earlier preview can control the same local origin.
 * Let the browser update it in place without intercepting Vite files or touching saves/cache. */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
