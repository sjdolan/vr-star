// The four upgrades that change how you play (Arpeggiator, Offbeat Repeater, Sidechain, Laser Stabiliser), flown in a real mission on a
// hand-cranked clock, so every press lands exactly where the test wants it. Needs vite dev on :5199 and PW_PATH (module exporting chromium).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {
  let now = 1000, q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG, null, { timeout: 60000 });
await p.evaluate(() => {
  const c = window.__vrstar; c.CONFIG.audio.enabled = false;
  c.renderer.render = () => {};
  window.__step(30);
  // fly a mission with these upgrades; press(beatInBar, bar) -> null or how many beats late to press
  window.__fly = (items, bars, press, target) => {
    c.run.newRun(); c.run.data.items = items; c.run.data.pending = null; c.run.data.story = [];
    c.run.startMission({ id: 't', kind: 'patrol', row: 0 });
    const shots = [], misses = [], hits = []; let foe = null;
    const beatNow = () => { const k = c.rhythm.clock(); return (k.m - k.t0) / k.spb; };
    const on = { fire: (e) => { if (e && e.heavy) shots.push({ beat: beatNow(), grade: e.grade }); }, rhythmMiss: (e) => misses.push({ beat: beatNow(), bar: e.bar }),
      hit: (e) => { if (e.perfect && e.target === foe) hits.push(beatNow()); } };
    for (const [k, f] of Object.entries(on)) c.entities.on(k, f);
    window.__step(60); for (let i = 0; i < 600 && !c.rhythm.started; i++) window.__step(1);
    foe = c.targets.find((t) => t.active && !t.dead && t.team !== c.player.team);
    let down = false, done = -1; const key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyF', key: 'f' }));
    const dazed = [], swing = []; let was = 0, nose = null;
    for (let i = 0; i < 60 * 60 && beatNow() < bars * 4; i++) window.__step(1, () => {
      c.player.defenses.shield = c.player.defenses.maxShield; c.player.defenses.hull = c.player.defenses.maxHull;   // (cannot be shot down during the test)
      const x = beatNow();
      if (foe && target) {   // hold it 160 m in front of the guns, and never let it die
        const at = c.ship.position.clone().set(0, 0, -160).applyQuaternion(c.ship.quaternion).add(c.ship.position), d = foe.defenses;
        foe.position.copy(at); d.shield = d.maxShield; d.hull = d.maxHull;
        if (foe.daze > 0 && !(was > 0)) { dazed.push(x); nose = foe.forward.clone(); }
        if (was > 0 && !(foe.daze > 0)) swing.push(Math.round(nose.angleTo(foe.forward) * 57.3));
        was = foe.daze || 0;
      }
      if (down) { key('keyup'); down = false; return; }
      for (let k = Math.max(0, Math.floor(x) - 1); k <= Math.floor(x) + 1; k++) { const late = press(k % 4, Math.floor(k / 4)); if (late !== null && k > done && x >= k + late) { done = k; key('keydown'); down = true; break; } }
    });
    const tr = { ...c.CONFIG.rhythm.tricks };
    c.openMenu(null); window.__step(20);
    for (const [k, f] of Object.entries(on)) if (c.entities.off) c.entities.off(k, f);
    return { shots: shots.slice(), misses: misses.slice(), hits, dazed, swing, tr, after: { ...c.CONFIG.rhythm.tricks } };
  };
});
const fly = (items, bars, press, target = false) => p.evaluate(([i, n, f, t]) => window.__fly(i, n, eval(f), t), [items, bars, String(press), target]);
const round = (l) => l.map((s) => Math.round(s.beat * 6) / 6).map((x) => +x.toFixed(2));
const every = () => 0.02;
const onBeat = (l) => l.filter((s) => Math.abs(s.beat - Math.round(s.beat)) < 0.12).length;

let r = await fly({}, 3, every);
ok(r.shots.length >= 11 && onBeat(r.shots) === r.shots.length, `no upgrades: one shot a beat (${r.shots.length} shots in 3 bars)`);
r = await fly({ repeater: 1 }, 3, every);
const extra = r.shots.filter((s) => Math.abs(s.beat % 1 - 0.5) < 0.1);
ok(extra.length >= 2 && extra.every((s) => Math.floor(s.beat) % 4 === 3) && r.shots.length === onBeat(r.shots) + extra.length, 'Offbeat Repeater: beat 4 fires again half a beat later, no other beat does: ' + round(r.shots).join(' '));
r = await fly({ arpeggiator: 1 }, 3, every);
ok(r.shots.length - onBeat(r.shots) >= 4 && (r.shots.length - onBeat(r.shots)) % 2 === 0, 'Arpeggiator: two extra shots on every 4th PERFECT: ' + round(r.shots).join(' '));
r = await fly({ arpeggiator: 1 }, 3, (k) => (k === 2 ? 0.17 : 0.02));   // a GOOD in every bar breaks the run
ok(r.shots.length === onBeat(r.shots) + r.shots.filter((s) => s.grade === 'good').length, 'Arpeggiator: never bursts when one shot in four is only GOOD');
const missBar2 = (k, bar) => (bar === 1 ? (k === 0 ? 0.5 : k === 1 ? 0.1 : null) : null);
r = await fly({}, 3, missBar2); const plain = r.shots.length;
r = await fly({ stabiliser: 1 }, 3, (k, bar) => (bar === 1 ? (k === 0 ? 0.5 : k === 1 ? -0.2 : null) : null)); const held = r.shots.length;
r = await fly({}, 3, (k, bar) => (bar === 1 ? (k === 0 ? 0.5 : k === 1 ? -0.2 : null) : null));
ok(plain === 1 && held === 1 && r.shots.length === 0, `Laser Stabiliser: a miss then an early shot still fires (with ${held}, without ${r.shots.length})`);
// Not every shot hits (rocks and wrecks get in the way), so work out from the hits which ones should have knocked it off course.
const expected = (hits, rest) => { let last = -99; return hits.filter((x) => (x - last >= rest - 0.5 ? (last = x, true) : false)).length; };
for (const [mk, rest] of [[1, 4], [2, 2]]) {
  r = await fly({ sidechain: mk }, 6, every, true);
  const want = expected(r.hits, rest), gaps = r.dazed.slice(1).map((x, i) => x - r.dazed[i]);
  ok(want >= 2 && r.dazed.length === want && gaps.every((g) => g > rest - 0.6), `Sidechain Mk ${mk}: ${r.dazed.length} knocks of ${want} expected, ${rest} beats apart or more (${r.hits.length} bolts hit; nose thrown ${r.swing.join(', ')} degrees)`);
}
ok(r.tr.sidechain === 2 && Object.entries(r.after).every(([k, v]) => !['burst', 'repeat', 'sidechain', 'stabiliser'].includes(k) || v === 0), 'the upgrades come off after the mission');
// --- the ones that come with your rank ---
const halves = (l) => l.filter((s) => Math.abs(s.beat % 1 - 0.5) < 0.1).length, syncPress = (k) => (k % 2 ? -0.5 : 0.02);
r = await fly({ syncopation: 1 }, 3, syncPress);
ok(halves(r.shots) >= 5 && r.misses.length === 0, `Syncopation: the half beat after a PERFECT fires (${halves(r.shots)} times): ` + round(r.shots).join(' '));
r = await fly({}, 3, syncPress); ok(halves(r.shots) === 0 && r.misses.length > 0, 'without it that is a miss');
r = await fly({ reverb: 1 }, 3, (k) => (k === 0 ? 0.02 : null));
ok(r.shots.length === 6 && round(r.shots).join() === '0,1,4,5,8,9', 'Reverb: one shot on beat 1 fires again on beat 2: ' + round(r.shots).join(' '));
r = await fly({ reverb: 1 }, 3, every); ok(r.shots.length >= 22, `Reverb: no shot is lost when you also fire on every beat (${r.shots.length} in 3 bars)`);
r = await fly({ encore: 1 }, 3, (k, bar) => { if (bar === 1 && k === 0 && !window.__killed) { window.__killed = true; window.__vrstar.rhythm.noteKill(); } return 0.18; });
const grades = r.shots.map((s) => s.grade[0]).join('');
ok(/^g+p{4}g+$/.test(grades), 'Encore: the 4 shots after a kill are PERFECT: ' + grades);
r = await p.evaluate(() => {
  const c = window.__vrstar, T = c.CONFIG.rhythm, look = () => ({ shield: c.player.defenses.maxShield, perfect: T.perfectMult }), a = look();
  c.items.apply({ glasscannon: 1, crowdsurfing: 1 }); const b = look(); c.flight.state.boostCharge = 0.2;
  c.entities.emit('hit', { perfect: true, heavy: true }); const full = c.flight.state.boostCharge; c.entities.emit('hit', { heavy: true }); const same = c.flight.state.boostCharge;
  c.items.restore(); return { a, b, back: look(), full, same };
});
ok(r.b.shield === r.a.shield / 2 && r.b.perfect === r.a.perfect * 2 && JSON.stringify(r.back) === JSON.stringify(r.a), 'Glass Cannon: half the shields, PERFECT twice as hard, and it comes off');
ok(Math.abs(r.full - 0.25) < 1e-6 && r.same === r.full, 'Crowd Surfing: a PERFECT hit refills boost, others do not');
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
