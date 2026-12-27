// Bunker Lightweight PWA Service Worker
// Enables 1-click desktop/mobile installation while always keeping live app data fresh.
const SW_VERSION = 'bunker-sw-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Network-only passthrough so real-time chat, auth, and updates are never stale.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;
  event.respondWith(fetch(req));
});
