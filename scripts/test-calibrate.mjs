// Sound calibration: the sums (tapOffset in src/rhythm/judge.js) with simulated players, then the real screen in a browser with a
// "player" who taps a known time after each click.   node scripts/test-calibrate.mjs [unit]   (the second part needs vite on port 5199)
import { tapOffset } from '../src/rhythm/judge.js';
import { CONFIG } from '../src/config.js';
const C = CONFIG.calibrate;
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); };
const G = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
const play = (delay, sd, n = C.clicks) => Array.from({ length: n }, (_, i) => (C.leadIn + i) * C.interval + delay + G() * sd);
for (const delay of [-0.05, 0, 0.06, 0.2, 0.4]) {
  let worst = 0; for (let k = 0; k < 200; k++) { const r = tapOffset(play(delay, 0.03), C); worst = Math.max(worst, r.ok ? Math.abs(r.ms - delay * 1000) : 999); }
  ok(worst <= 35, `sound ${delay * 1000} ms late, a casual tapper: measured within ${worst.toFixed(0)} ms at worst in 200 tries`);
}
{ const t = play(0.1, 0.02); t[3] += 0.3; t[9] -= 0.25; t.splice(5, 2); const r = tapOffset(t, C); ok(r.ok && Math.abs(r.ms - 100) <= 25, `two wild taps and two missed ones do not spoil it (${r.ms} ms for 100)`); }
ok(tapOffset(play(0, 0.02, 6), C).why === 'few', 'six taps: too few');
{ let refused = 0; for (let k = 0; k < 200; k++) if (!tapOffset(Array.from({ length: 16 }, () => Math.random() * 12), C).ok) refused++; ok(refused > 180, `random mashing refused ${refused}/200 times`); }

if (process.argv[2] !== 'unit') {
  const { chromium } = await import(process.env.PW_PATH || 'playwright');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 320, height: 200 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.calibrate);
  const LATE = 0.12;
  const got = await p.evaluate(async (late) => {
    const c = window.__vrstar, key = (t, code) => window.dispatchEvent(new KeyboardEvent(t, { code })), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    c.renderer.render = () => {};   // (no graphics card here: drawing would slow the frames, and with them the taps)
    localStorage.removeItem('vrstar.rhythmLatency');
    c.calibrate.open(); await wait(300); key('keydown', 'Enter'); await wait(60); key('keyup', 'Enter');
    let tapped = -1, out = 0; const C = c.CONFIG.calibrate, t1 = performance.now();
    while (c.calibrate.phase !== 'result' && c.calibrate.phase !== 'failed' && performance.now() - t1 < 25000) {
      const k = c.calibrate.clock;
      if (k) { out = k.reported; const i = Math.floor((k.now - k.t0 - late) / C.interval); if (i > tapped && i >= C.leadIn) { tapped = i; key('keydown', 'KeyF'); setTimeout(() => key('keyup', 'KeyF'), 90); } }
      await wait(4);
    }
    const phase = c.calibrate.phase; await wait(1300); key('keydown', 'Enter'); await wait(60); key('keyup', 'Enter'); await wait(100);
    return { reported: Math.round(out * 1000), phase, open: c.calibrate.isOpen, ms: c.rhythm.latencyMs, saved: localStorage.getItem('vrstar.rhythmLatency') };
  }, LATE);
  console.log(JSON.stringify(got));
  ok(got.phase === 'result' && !got.open && Math.abs(got.ms - (LATE * 1000 - got.reported)) <= 30 && got.saved === String(got.ms), `in the browser: taps ${LATE * 1000} ms after the clicks, of which the browser itself reports ${got.reported}, come out as ${got.ms} ms, and it is saved`);
  ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
  await b.close();
}
process.exit(bad ? 1 : 0);
