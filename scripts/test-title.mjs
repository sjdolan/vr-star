// Title screen: skirmish lobby and back, sound calibration from the title and from the pause menu, and the whole tutorial flown by a simple
// pilot on a fast clock (~40 s; it holds its fire in the fight until the trainer has drifted once). Needs vite on :5199 and PW_PATH.
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 480, height: 300 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now;
  window.requestAnimationFrame = (f) => q.push(f); window.cancelAnimationFrame = () => {};
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; navigator.getGamepads = () => [window.__pad];
  window.__step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.renderer.render = () => {}; c.avoid.enabled = false; window.__step(40); });
const press = (...codes) => p.evaluate((codes) => { for (const code of codes) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } const c = window.__vrstar; return { state: c.game.state, cal: c.calibrate.phase, paused: !!c.paused, step: c.objective.tutorial.step }; }, codes);
let s = await press(); ok(s.state === 'title', 'starts on the title screen');
s = await press('ArrowDown', 'Enter'); ok(s.state === 'menu', 'SKIRMISH opens the lobby');
s = await press('Escape'); ok(s.state === 'title', 'Esc goes back to the title');
s = await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); ok(s.cal === 'intro', 'CALIBRATE SOUND opens');
s = await press('ArrowDown', 'ArrowRight', 'ArrowRight'); ok(await p.evaluate(() => window.__vrstar.rhythm.latencyMs) === 10, 'left / right change the setting by hand');
s = await press('Escape'); ok(s.cal === 'closed' && s.state === 'title', 'Esc closes it');
s = await press('ArrowUp', 'Enter'); ok(s.state === 'playing' && s.step === 'listen', 'TUTORIAL starts');
s = await press('Escape', 'ArrowDown', 'Enter'); ok(s.paused && s.cal === 'intro', 'the pause menu opens the calibration too');
s = await press('Escape'); ok(s.paused && s.cal === 'closed', '...and comes back to the pause menu');
s = await press('Escape'); ok(!s.paused, 'Esc resumes');
// fly the lesson: steer at the ring, the rock or the fighter's lead marker; fire on the beat (or mash, when told to)
const seen = await p.evaluate(() => {
  const c = window.__vrstar, pad = window.__pad, V = c.ship.position.constructor, v = new V(), seen = []; let k = -1, held = 0, n = 0, drifted = false, reversed = false, tricked = false, turned = false, back = 0, out = false, hull = 1;
  const set = (i, x) => { pad.buttons[i].value = x; pad.buttons[i].pressed = x > 0.5; }, stick = (x) => (Math.abs(x) < 0.02 ? 0 : Math.sign(x) * (0.15 + 0.85 * Math.min(1, Math.abs(x) * 2.2)));
  for (; n < 240 * 60 && c.game.state === 'playing'; n++) window.__step(1, () => {
    const st = c.objective.tutorial.step, aim = c.objective.aims()[0], t = c.targeting.selected; if (st && seen[seen.length - 1] !== st) seen.push(st);
    if (aim) v.copy(aim.pos); else if (t) v.copy(c.targeting.pip.visible ? c.targeting.pip.position : t.position); else v.set(0, 0, -9).applyQuaternion(c.ship.quaternion).add(c.ship.position);
    if (aim || !t || !c.targeting.pip.visible) c.ship.worldToLocal(v);
    const x = Math.atan2(v.x, -v.z), y = Math.atan2(v.y, Math.hypot(v.x, v.z)), d = v.length();
    pad.axes[2] = stick(x); pad.axes[3] = stick(y); pad.axes[1] = c.controls.throttle > (Math.abs(x) > 0.6 || (!aim && d < 180) ? 0.4 : 0.8) ? 0.5 : -0.5;
    set(6, st === 'boost' ? 1 : 0);
    if (st === 'slide' && aim) {   // nose level, thrusters only
      set(15, v.x > 3 ? 1 : 0); set(14, v.x < -3 ? 1 : 0); set(12, v.y > 3 ? 1 : 0); set(13, v.y < -3 ? 1 : 0); pad.axes[2] = pad.axes[3] = 0;
    } else for (const i of [12, 13, 14, 15]) set(i, 0);
    const F = c.flight.state; if (F.drift) drifted = true; if (F.speed < -10) reversed = true; if (c.fighters.all.some((f) => f.state === 'circle')) tricked = true;
    set(1, st === 'drift' && n % 20 < 4 && F.drift === (c.targets.filter((o) => o.ore).length === 0) ? 1 : 0);   // engine off for the rock behind, on again after
    if (st === 'reverse') { if (F.speed < -10 && ++back > 110) turned = true; pad.axes[1] = turned ? -1 : 1; pad.axes[2] = pad.axes[3] = 0; }
    if (c.player.adrift) out = true; hull = Math.min(hull, c.player.defenses.hullFraction);
    set(4, st === 'eject' && !out ? 1 : 0); set(5, st === 'eject' && !out ? 1 : 0); set(0, c.eject.phase === 'out' && c.eject.want !== 'help' && n % 20 < 4 ? 1 : 0);   // LB + RB, then A on HELP ME
    const ck = c.rhythm.clock(), beat = Math.floor((ck.m - ck.t0) / ck.spb);
    if (st === 'jam') set(7, n % 8 < 4 ? 1 : 0); else if (c.rhythm.started && beat !== k && beat >= 0 && st !== 'listen' && !(st === 'fight' && !tricked)) { k = beat; held = 5; set(7, 1); } else if (--held <= 0) set(7, 0);
  });
  return { seen, drifted, reversed, tricked, out, cls: c.shipClass, secs: Math.round(n / 60), state: c.game.state, hull, done: localStorage.getItem('vrstar.tutorialDone'), rocks: c.targets.filter((t) => t.ore).length };
});
console.log(JSON.stringify(seen));
ok(seen.seen.join() === 'listen,fire,steer,boost,slide,rocks,jam,drift,reverse,fight,eject', 'every step of the lesson comes up in order');
ok(seen.drifted && seen.reversed && seen.tricked, 'it drifted and reversed, and the trainer drifted back');
ok(seen.out, 'it ejected, and a friend fetched it');
ok(seen.state === 'title' && seen.done === '1' && seen.hull === 1 && !seen.rocks, 'it ends unhurt on the title screen, marked as done, with nothing left behind');
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
await b.close(); process.exit(fails ? 1 : 0);
