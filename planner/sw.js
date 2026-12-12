/* 오프라인 캐시 + Windows 위젯 */
const VERSION = 'planner-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'store.js', 'app.js', 'widget.html', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'widgets/matrix.json'];
const DATA_URL = new URL('widgets/data.json', self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'planner-widget').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()).then(updateAllWidgets));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.url.split('?')[0] === DATA_URL) { e.respondWith(widgetData()); return; }
  // 네트워크 우선, 실패하면 캐시
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});

async function widgetData() {
  const c = await caches.open('planner-widget');
  const r = await c.match(DATA_URL);
  if (r) return r;
  const empty = { date: '' };
  ['중요 + 긴급', '중요', '긴급', '둘 다 아님'].forEach((n, i) => { empty['q' + (i + 1)] = { name: n, count: 0, items: [], more: '' }; });
  return new Response(JSON.stringify(empty), { headers: { 'content-type': 'application/json' } });
}

async function updateAllWidgets() {
  if (!self.widgets) return;
  const w = await self.widgets.getByTag('matrix').catch(() => null);
  if (!w) return;
  const template = await (await fetch(w.definition.msAcTemplate)).text();
  const data = await (await widgetData()).text();
  await self.widgets.updateByTag('matrix', { template, data });
}

self.addEventListener('widgetinstall', (e) => e.waitUntil(updateAllWidgets()));
self.addEventListener('widgetresume', (e) => e.waitUntil(updateAllWidgets()));
self.addEventListener('widgetclick', (e) => {
  if (e.action === 'open' || e.action === 'refresh') {
    e.waitUntil(e.action === 'open' ? self.clients.openWindow(self.registration.scope) : updateAllWidgets());
  }
});
self.addEventListener('periodicsync', (e) => { if (e.tag === 'widget-matrix') e.waitUntil(updateAllWidgets()); });
self.addEventListener('message', (e) => { if (e.data?.type === 'widget-refresh') e.waitUntil?.(updateAllWidgets()); });
