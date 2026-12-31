/* RS app shell — caches only this small wrapper; the system itself always loads live.
   Also receives push notifications (encrypted by the RS system) and shows them. */
const VERSION = 'rs-app-v4';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './maskable-192.png',
  './maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
  './favicon-64.png',
  './badge-96.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google pages and fonts go straight to the network

  // Stale-while-revalidate: open instantly from cache, refresh the copy in the background.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const key = req.mode === 'navigate' ? './index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
      const network = fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { e.waitUntil(network); return cached; }
      const res = await network;
      return res || new Response('', { status: 504, statusText: 'offline' });
    })
  );
});

// ---------- push notifications ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { try { d = { b: e.data.text() }; } catch (__) { d = {}; } }
  const title = d.t || '🔔 RS Agency';
  const body = d.b || 'عندك تنبيه جديد بنظام المهام';
  e.waitUntil((async () => {
    if (typeof d.n === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
      try { d.n ? await self.navigator.setAppBadge(d.n) : await self.navigator.clearAppBadge(); } catch (_) {}
    }
    await self.registration.showNotification(title, {
      body, icon: 'icon-192.png', badge: 'badge-96.png', lang: 'ar', dir: 'rtl',
      tag: 'rs-' + (d.k || 'n'), renotify: true, vibrate: [120, 60, 120],
      data: { task: d.task || '' }
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const task = (e.notification.data && e.notification.data.task) || '';
  e.waitUntil((async () => {
    const scope = new URL(self.registration.scope).pathname;
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = all.find((w) => new URL(w.url).pathname.startsWith(scope));
    if (c) {
      try { await c.focus(); } catch (_) {}
      if (task) c.postMessage({ rs: 'openTask', id: task });
      return;
    }
    await self.clients.openWindow('./' + (task ? '?task=' + encodeURIComponent(task) : ''));
  })());
});

// the browser renewed the subscription: keep receiving; the app re-registers it with the RS system next time it opens
self.addEventListener('pushsubscriptionchange', (e) => {
  const opts = e.oldSubscription && e.oldSubscription.options;
  if (opts) e.waitUntil(self.registration.pushManager.subscribe(opts).catch(() => {}));
});
