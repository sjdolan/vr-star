// ---------------------------------------------------------------------------
// sw.js - keeps a copy of the game in the browser, so it opens without internet (a "service worker").
//
//   The build (vite.config.js) fills in FILES, { file: its SHA-256 }, and puts this next to index.html. A new build has other
//   hashes, so the browser sees a changed sw.js the next time the game is opened online, and runs 'install' again.
//   install:  downloads every file and checks it. If one is missing or wrong, nothing changes and the old copy stays.
//   activate: the new copy is served from the next time the page is opened. One older copy is kept, for a page that was just opening.
//   The page's side is offline.js. Anything that is not one of the game's own files (two players) goes to the internet as usual.
// ---------------------------------------------------------------------------
const FILES = __FILES__, VERSION = '__VERSION__';
const PREFIX = 'pulsar-superstar-', MINE = PREFIX + VERSION;
const address = (file) => new URL(file === 'index.html' ? './' : file, self.registration.scope).href;

async function download([file, want]) {
  const r = await fetch(new URL(`${file}?v=${VERSION}`, self.registration.scope), { cache: 'no-store' });   // (?v= : not an old copy from a server on the way)
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const bytes = await r.arrayBuffer();
  const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (got !== want) throw new Error(`${file} is not from this build`);
  return [address(file), new Response(bytes, { headers: { 'Content-Type': r.headers.get('Content-Type') } })];
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const all = await Promise.all(Object.entries(FILES).map(download));   // (everything first, so there is never half a copy)
  const cache = await caches.open(MINE);
  await Promise.all(all.map(([url, response]) => cache.put(url, response)));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const others = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== MINE);
  await Promise.all(others.slice(0, -1).map((k) => caches.delete(k)));
  await self.clients.claim();   // (tells an open page, which then asks for our file list)
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const file = url.pathname.slice(scope.pathname.length) || 'index.html';
  if (file !== 'index.html' && !file.startsWith('assets/')) return;
  e.respondWith((async () => {
    const at = address(file), mine = await caches.open(MINE);
    return await mine.match(at) || await caches.match(at) || fetch(e.request);
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'files') e.ports[0].postMessage(Object.keys(FILES)); });
