// Keeps the website itself for use without a connection. It never keeps anything the server says about a rider.
const CACHE = 'berthswap-shell-1';
const shell = async () => {
  const cache = await caches.open(CACHE), page = await fetch('/', { cache: 'no-cache' });
  if (!page.ok) throw new Error('No page');
  const files = [...(await page.clone().text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll([...files, '/icon.svg', '/app.webmanifest']);
  await cache.put('/', page);
  for (const r of await cache.keys()) { const p = new URL(r.url).pathname; if (p.startsWith('/assets/') && !files.includes(p)) await cache.delete(r); }
};
self.addEventListener('install', (e) => e.waitUntil(shell().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/v1') || ['/control', '/staff', '/replay'].includes(u.pathname)) return;
  if (u.pathname === '/') e.respondWith(fetch(e.request).then((r) => { if (r.ok) e.waitUntil(shell().catch(() => {})); return r; }).catch(async () => (await caches.match('/')) ?? Response.error()));
  else e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)));
});
