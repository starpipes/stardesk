// Star Desk service worker: lets the app open offline, and shows reminders.
// Change VERSION whenever any app file changes, so devices pick up the update.
const VERSION = '1.8.0';
const CACHE = `stardesk-${VERSION}`;
const RUNTIME = 'stardesk-runtime';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/views.css', 'css/more.css',
  'js/main.js', 'js/config.js', 'js/store.js', 'js/sync.js', 'js/dates.js', 'js/ui.js', 'js/tasks.js',
  'js/components.js', 'js/swipe.js', 'js/actions.js', 'js/sheets.js', 'js/reminders.js',
  'js/money.js', 'js/links.js', 'js/people.js', 'js/files.js', 'js/xlsx.js', 'js/theme.js', 'js/pointsdata.js', 'js/picker.js', 'js/cats.js', 'js/signin.js',
  'js/compliance.js', 'js/documents.js', 'js/leaves.js', 'js/holidays.js',
  'js/places.js', 'js/forms.js', 'js/trips.js', 'js/excel.js', 'js/worklist.js', 'js/gcal.js',
  'js/views/today.js', 'js/views/tasks.js', 'js/views/more.js',
  'js/views/team.js', 'js/views/calendar.js', 'js/views/points.js', 'js/views/facilities.js', 'js/views/loans.js', 'js/views/claims.js',
  'js/views/compliance.js', 'js/views/documents.js',
  'js/views/visit.js', 'js/views/trips.js', 'js/views/placeset.js', 'js/views/sendwork.js', 'js/views/gcal.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/badge-96.png', 'icons/apple-touch-icon.png', 'icons/star.svg', 'icons/logo.png', 'icons/favicon-32.png'
];
const DEV = ['localhost', '127.0.0.1'].includes(self.location.hostname);

self.addEventListener('install', e => {
  // fetch every file fresh from the server, never from the browser's own cache,
  // so an update always installs the new files
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== RUNTIME) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (DEV) { e.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true }))); return; }
    e.respondWith((async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try { return await fetch(req); }
      catch (err) { if (req.mode === 'navigate') return caches.match('index.html'); throw err; }
    })());
    return;
  }
  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$|(^|\.)cdn\.jsdelivr\.net$/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(RUNTIME);
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })());
  }
});

// Reminders sent by the server while the app is closed.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const tag = d.id || 'stardesk';
    // Already on screen (the open app showed it): replace it quietly instead of alerting twice.
    const shown = (await self.registration.getNotifications({ tag })).length > 0;
    await self.registration.showNotification(d.title || 'Star Desk reminder', {
      body: d.body || '', tag, renotify: !shown, silent: shown,
      icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { id: d.id },
      actions: d.id && d.kind !== 'event' ? [{ action: 'done', title: 'Done' }, { action: 'later', title: 'In 1 hour' }] : []
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.id;
  if (!id) return;
  const action = e.action || 'open';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) {
      const w = wins[0];
      await w.focus();
      w.postMessage({ type: 'notif', action, id });
      return;
    }
    await self.clients.openWindow(`./#/act/${action}/${id}`);
  })());
});
