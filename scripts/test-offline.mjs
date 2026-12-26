// Playing without internet, on the built game: first visit saves it, it opens with the server gone, a new version arrives in the
// background and is played after a reload, and a broken download leaves the old copy alone.
// node scripts/test-offline.mjs [outdir for pictures]   Builds into a temporary folder and serves it itself. PW_PATH if playwright is elsewhere.
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2];
const tmp = mkdtempSync(join(tmpdir(), 'offline-')), site = join(tmp, 'site');
const build = (dir) => execFileSync('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// Version 1 is today's game. Version 2 is the same with another title, so its script has another name.
build(site);
const next = join(tmp, 'next');
const cfg = 'src/config.js', was = readFileSync(cfg, 'utf8');
try { writeFileSync(cfg, was + '\nCONFIG.testVersion = 2;\n'); build(next); } finally { writeFileSync(cfg, was); }

let up = true, asked = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname; asked.push(q.url);
  if (!up) { q.socket.destroy(); return; }
  const f = join(site, path.replace(/^\/vr-star\//, '') || 'index.html');   // (in a sub-folder, as on GitHub Pages)
  if (!path.startsWith('/vr-star/') || !existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[extname(f)], 'Cache-Control': 'max-age=600' }); r.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/vr-star/`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: out ? 2 : 1 });
const errs = [];
await c.addInitScript(() => {   // frames only when asked for (drawing the game without a graphics card is slow)
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
const open = async (address = url) => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(String(e))); await p.goto(address); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG); return p; };
const files = (p) => p.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k, (await (await caches.open(k)).keys()).length]))));
const version = (p) => p.evaluate(() => window.__vrstar.CONFIG.testVersion || 1);
const state = async (p, want) => { let s; for (let i = 0; i < 100; i++) { s = await p.evaluate(() => window.__vrstar.offline.state); if (s === want) break; await p.waitForTimeout(100); } return s; };
const shot = async (p, n) => { if (!out) return; await p.waitForTimeout(1500); const u = await p.evaluate(() => { const v = window.__vrstar; window.__step(4); v.renderer.render(v.scene, v.camera); return v.renderer.domElement.toDataURL('image/png'); }); writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')); };

let p = await open();
let s = await state(p, 'ready'); ok(s === 'ready', `the first visit saves the game (${s})`);
await shot(p, 'offline-ready');
await p.evaluate(() => localStorage.setItem('vrstar.test', 'campaign')); await p.close();

up = false; asked = [];
p = await open(); s = await state(p, 'ready');
ok(s === 'ready' && await version(p) === 1, `with the server gone, the game opens (${s})`);
ok(await p.evaluate(() => localStorage.getItem('vrstar.test')) === 'campaign', 'what was stored is still there');
await p.close();
p = await open(url + 'index.html?lobby'); ok(await p.evaluate(() => window.__vrstar.game.state) !== 'title', 'an address with ?lobby works offline too');
await p.close();

// Version 2 goes online, but its script does not arrive whole
up = true; const v1 = join(tmp, 'v1'); renameSync(site, v1); cpSync(next, site, { recursive: true });
const js = join(site, 'assets', readdirSync(join(site, 'assets'))[0]), whole = readFileSync(js);
writeFileSync(js, whole.subarray(0, whole.length / 2)); asked = [];
p = await open(); for (let i = 0; i < 100 && !asked.some((u) => u.includes('.js?v=')); i++) await p.waitForTimeout(100);
await p.waitForTimeout(1000);
s = await state(p, 'ready'); ok(s === 'ready' && await version(p) === 1 && asked.some((u) => u.includes('.js?v=')), `a damaged new version is refused, the old one stays (${s})`);
await p.close();
writeFileSync(js, whole);
p = await open(); s = await state(p, 'new');
ok(s === 'new' && await version(p) === 1, `a new version is saved in the background while the old one runs (${s})`);
await shot(p, 'offline-new');
up = false; await p.reload(); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG); s = await state(p, 'ready');
ok(s === 'ready' && await version(p) === 2, `a reload plays it, even offline (${s})`);
const kept = await files(p); ok(Object.keys(kept).length === 2 && Object.values(kept).every((n) => n === 2), 'two whole copies are kept: ' + JSON.stringify(kept));
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
await b.close(); server.close(); rmSync(tmp, { recursive: true }); process.exit(fails ? 1 : 0);
