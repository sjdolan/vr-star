// The carrier battle's four songs (src/rhythm: change / follow): each faster than the last, the change on a bar line, the count of beats unbroken, all notes recorded ahead.
//   node scripts/test-phase-music.mjs [preset]      (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) bad++; };
await p.addInitScript(() => { window.__live = {}; window.__on = false; for (const m of ['createOscillator']) { const f = AudioContext.prototype[m]; AudioContext.prototype[m] = function () { if (window.__on) { const k = new Error().stack.split('\n').slice(2, 6).map((x) => x.trim().split(' ')[1]).join('<'); window.__live[k] = (window.__live[k] || 0) + 1; } return f.call(this); }; } });
await p.goto('http://127.0.0.1:5199/?lobby'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.game && window.__vrstar.game.state === 'menu', null, { timeout: 60000 }); await p.mouse.click(100, 100); await p.evaluate(() => __vrstar.audio.start()); await p.waitForTimeout(1500);
await p.evaluate((preset) => { const c = window.__vrstar; c.pickPreset(preset); c.loadMission(); }, process.argv[2] || 'carriers2');
await p.waitForFunction(() => __vrstar.battle.active && __vrstar.rhythm.started, null, { timeout: 100000 }); await p.evaluate(async () => { __vrstar.renderer.setAnimationLoop(null); for (let a = -1, n = 0; n < 4;) { await new Promise((f) => setTimeout(f, 500)); __vrstar.rhythm.update(0.5, __vrstar); const x = __vrstar.rhythm.recordedMB(); n = x === a ? n + 1 : 0; a = x; } });   // (until every note is recorded)
const r = await p.evaluate(async () => {
  const c = __vrstar, R = c.rhythm, out = { songs: [[R.track.name, R.track.bpm]], jumps: [], MB: Math.round(R.recordedMB()) }; window.__on = true;
  c.renderer.setAnimationLoop(null);   // (only the beat runs on: the page is too slow to draw here)
  const songs = c.CONFIG.carrierBattle.songs, bpm0 = R.track.bpm; const beat = () => { const q = R.clock(); return (q.m - q.t0) / q.spb; }; let last = beat(), lastT = performance.now();
  for (let n = 1; n < 4; n++) {
    const from = R.track, spb0 = R.spb; R.change(songs[n][0], songs[n][1] / R.tracks[songs[n][0]].bpm); let at = null; const t0 = performance.now();
    while (performance.now() - t0 < 9000 && (at === null || performance.now() - at.when < 1500)) { const spb = R.spb; await new Promise((f) => setTimeout(f, 15)); R.update(0.015, c); const k = beat(), T = performance.now(); const grew = k - last, want = (T - lastT) / 1000 / spb; if (Math.abs(grew - want) > 0.12) out.jumps.push([+grew.toFixed(2), +want.toFixed(2)]); if (R.track !== from && !at) at = { when: T, k }; last = k; lastT = T; }
    out.songs.push([R.track.name, R.track.bpm, at && +(at.k % 4).toFixed(2), +((at ? at.when - t0 : 0) / 1000).toFixed(1)]);
  }
  out.live = window.__live; return out;
});
console.log(JSON.stringify(r));
check(r.songs.every((s, i) => !i || s[1] > r.songs[i - 1][1]), 'every phase has a faster song: ' + r.songs.map((s) => s.slice(0, 2).join(' ')).join(', '));
check(r.songs.slice(1).every((s) => s[2] !== null && Math.min(s[2], 4 - s[2]) < 0.15), 'the change comes on a bar line'); check(!r.jumps.length, 'the count of beats has no jump'); check(!Object.keys(r.live).length, 'no notes built live');
check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | ')); await b.close(); process.exit(bad ? 1 : 0);
