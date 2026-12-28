// MY FIT service worker: מעטפת האפליקציה במטמון, ונתוני GET אחרונים זמינים גם בלי רשת. הנתונים עצמם נשמרים במכשיר / בענן ע"י local.js.
const V = 'myfit-v3';
const SHELL = ['/fit/', '/static/fit/fit.css', '/static/fit/fit.js', '/static/fit/local.js', '/static/fit/cloud.js', '/static/fit/foods-db.js', '/static/fit/icon-192.png', '/static/fit/icon-180.png', '/fit/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isApi = u.pathname.startsWith('/api/fit/') && !u.pathname.includes('export') && !u.pathname.includes('whoop');
  if (!isApi && !SHELL.includes(u.pathname) && !u.pathname.startsWith('/static/fit/')) return;
  // רשת קודם (נתונים עדכניים), מטמון כגיבוי כשאין רשת
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request).then((m) => m || (isApi ? new Response(JSON.stringify({ detail: 'אין רשת — מוצגים נתונים אחרונים שנשמרו' }), { status: 503, headers: { 'Content-Type': 'application/json' } }) : caches.match('/fit/')))));
});
