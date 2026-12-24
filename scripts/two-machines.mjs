// Two copies of the game in two browser windows, connected for real through a meeting service of our own (for test-duel.mjs and test-coop.mjs).
//   needs vite on :5199, PW_PATH, and PEER_PATH = the folder of the npm package "peer" (npm i peer, anywhere outside the repo)
//   QUEST=1     the guest (B) is an emulated Quest 3, in VR, using its controllers (needs the IWER bundle at /tmp/iw/iwer.js: see test-quest-emu.mjs)
//   SHOTS=dir   also saves pictures of the screens
import { createRequire } from 'module';
import fs from 'fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const { PeerServer } = createRequire(import.meta.url)(process.env.PEER_PATH || 'peer');
const PORT = 9111 + Math.floor(Math.random() * 800); PeerServer({ host: '127.0.0.1', port: PORT, path: '/' });
export const score = { fails: 0 }; export const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) score.fails++; };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const errs = [], quest = !!process.env.QUEST;
async function machine(name) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => errs.push(name + ': ' + e)); p.on('console', (m) => { if (m.type() === 'error' || /failed|differ/i.test(m.text())) errs.push(name + ': ' + m.text()); });
  if (quest && name === 'guest') await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
  await p.goto(`http://127.0.0.1:5199/?broker=127.0.0.1:${PORT}`); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG && window.__vrstar.openDuel);
  // the software renderer is far too slow to play with: draw only when a picture is wanted
  await p.evaluate(() => { const c = window.__vrstar, r = c.renderer.render.bind(c.renderer); c.CONFIG.audio.volume = 0; c.renderer.render = (s, cam) => { if (window.__draw) r(s, cam); }; });
  const m = { b, p, ev: (f, a) => p.evaluate(f, a), frames: () => p.evaluate(() => new Promise((r) => { let n = 3; const f = () => (--n ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); })), key: async (...ks) => { for (const k of ks) { await p.keyboard.down(k); await m.frames(); await p.keyboard.up(k); await m.frames(); } }, until: (f, a, t = 15000) => p.waitForFunction(f, a, { timeout: t }).catch(async (e) => { console.log(name, 'waited too long for', String(f), JSON.stringify(await p.evaluate(() => { const c = window.__vrstar, d = c.duel; return [c.game.state, d.phase, d.note, d.code, c.duelScreen && c.duelScreen.where, c.duelScreen && c.duelScreen.sel, c.loading.fill, d.them]; })), errs.join(' | ')); throw e; }) };
  m.shot = async (n) => { if (!process.env.SHOTS) return; await m.ev(() => { window.__draw = true; }); await wait(2500); await p.screenshot({ path: `${process.env.SHOTS}/two-${n}.png` }); await m.ev(() => { window.__draw = false; }); };
  return m;
}
export const [A, B] = await Promise.all([machine('host'), machine('guest')]);
export const both = (f, a) => Promise.all([A.ev(f, a), B.ev(f, a)]);

// --- finding each other: the PC by its keys, an emulated Quest by its controllers ---
if (quest) {
  await B.ev(() => { const d = window.__iwer; d.controllers.right.quaternion.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); });   // (pointing up, away from the panel)
  await B.p.click('#VRButton', { force: true }); await B.until(() => window.__vrstar.renderer.xr.isPresenting); await B.frames();
  const push = async (x, y) => { await B.ev(([x, y]) => window.__iwer.controllers.right.updateAxes('thumbstick', x, y), [x, y]); await B.frames(); await B.ev(() => window.__iwer.controllers.right.updateAxes('thumbstick', 0, 0)); await B.frames(); };
  const A_ = async () => { await B.ev(() => window.__iwer.controllers.right.updateButtonValue('a-button', 1)); await B.frames(); await B.ev(() => window.__iwer.controllers.right.updateButtonValue('a-button', 0)); await B.frames(); };
  const KEYS = { ArrowRight: () => push(1, 0), ArrowLeft: () => push(-1, 0), ArrowUp: () => push(0, -1), ArrowDown: () => push(0, 1), Enter: A_ };
  const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'join'];
  B.key = async (...ks) => { for (const k of ks) {
    if (KEYS[k]) { await KEYS[k](); continue; }
    const to = PAD.indexOf(k === 'Backspace' ? 'del' : k.slice(5)), at = PAD.indexOf(await B.ev(() => window.__vrstar.duelScreen.sel.id));   // a digit: walk to its button on the number pad, then A
    for (let c = at % 3; c !== to % 3; c += Math.sign(to % 3 - c)) await push(Math.sign(to % 3 - c), 0);
    for (let c = Math.floor(at / 3); c !== Math.floor(to / 3); c += Math.sign(Math.floor(to / 3) - c)) await push(0, Math.sign(Math.floor(to / 3) - c));
    await A_();
  } };
}
// From the title screen to connected: the host by its keys, an emulated Quest by its controllers. early(): what to check on the way.
export async function connect(early = {}) {
  for (const m of [A, B]) { await m.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await m.until(() => window.__vrstar.game.state === 'duel'); }
  await B.key('ArrowRight', 'Enter');
  if (early.wrongCode) await early.wrongCode();
  await A.key('Enter'); await A.until(() => window.__vrstar.duel.code); const code = await A.ev(() => window.__vrstar.duel.code); ok(/^\d{4}$/.test(code), 'the host gets a code: ' + code);
  await A.shot('code');
  await B.key(...code.split('').map((d) => 'Digit' + d), 'Enter');
  await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.phase === 'lobby'))); ok(true, 'the guest joins with it');
}
// n shots from machine m, each pressed right on the beat
export const fire = (m, n) => m.ev(async (n) => {
  const c = window.__vrstar, u = c.rhythm.update, sees = { fire: false }; let left = n, last = -1;
  await new Promise((done) => { c.rhythm.update = (dt, ctx) => { const k = c.rhythm.clock(), x = (k.m - k.t0) / k.spb, near = Math.round(x); sees.fire = Math.abs(x - near) < 0.12 && near !== last; if (sees.fire) { last = near; left--; } const was = ctx.controls.fire; ctx.controls.fire = sees.fire; u(dt, ctx); ctx.controls.fire = was; if (left <= 0 && !sees.fire) { c.rhythm.update = u; done(); } }; });
}, n);
export async function done() {
  ok(!errs.length, 'no page errors ' + [...new Set(errs)].slice(0, 4).join(' | '));
  console.log(score.fails ? `${score.fails} FAILED` : 'all ok');
  await Promise.all([A.b.close(), B.b.close()]); process.exit(score.fails ? 1 : 0);
}
