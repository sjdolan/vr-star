// Ship-to-ship bounce check: you fly straight into an AI ship at full throttle; prints what each ship felt.
// `node scripts/test-shipbump.mjs`  Cases: talon->corvette (broadside), talon->talon (head-on), corvette(you)->talon, kestrel->corvette (bow).
// Needs a dev server (npx vite --port 5199, restarted after config edits) and playwright (PW_PATH).
const PW = process.env.PW_PATH || 'playwright';
const pw = await import(PW); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const CASES = [
  { name: 'talon->corvette broadside', me: 'talon', them: 'corvette', yaw: 90, aimY: -5 },
  { name: 'talon->talon head-on', me: 'talon', them: 'talon', yaw: 180, aimY: 0 },
  { name: 'corvette(you)->talon', me: 'corvette', them: 'talon', yaw: 90, aimY: 5 },
  { name: 'kestrel->corvette stern', me: 'kestrel', them: 'corvette', yaw: 0, aimY: -5, fromBehind: false },
];
for (const cs of CASES) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4500);
  const r = await p.evaluate(async (cs) => {
    const c = window.__vrstar;
    const { CONFIG } = await import('/src/config.js');
    CONFIG.shipCollisions.avoid.enabled = false;   // the target must not dodge for this check
    c.renderer.setAnimationLoop(null);
    c.game.state = 'playing'; c.rhythm.begin(true);
    c.classes.apply(cs.me);
    for (const f of c.fighters.all) f.configure(null);
    // a stand-in target that does not fly (so the check is exact): collisions only need these fields
    const THREE = await import('/node_modules/.vite/deps/three.js');
    let tDmg = 0;
    const t = { active: true, dead: false, cls: cs.them, team: 'B', position: new THREE.Vector3(0, -cs.aimY, -160), quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cs.yaw * Math.PI / 180),
      velocity: new THREE.Vector3(), vel: new THREE.Vector3(), nudge: new THREE.Vector3(), speed: 0, grace: 0, stats: {}, hit(d) { tDmg += d; } };
    const realAll = c.fighters.all; c.fighters.all = [t];
    c.ships = [c.player, t];
    c.player.respawn(); c.player.protect = 0; c.player.dead = false; c.player.out = false;
    c.ship.position.set(0, 0, 0); c.ship.quaternion.identity(); c.flight.reset();
    const dt = 1 / 60;
    const ctl = { ...c.controls, throttle: 1, boost: false, pitch: 0, yaw: 0, roll: 0, fire: false, thrustX: 0, thrustY: 0, thrustZ: 0, driftToggle: false };
    for (let i = 0; i < 300; i++) c.flight.update(dt, ctl);   // up to speed
    c.ship.position.set(0, 0, 0); c.ship.quaternion.identity(); c.flight.state.forward.set(0, 0, -1); c.flight.state.vel.set(0, 0, -c.flight.state.speed);
    const out = { events: [], bumps: [] };
    c.entities.on('shipCollision', (e) => out.events.push(Math.round(e.closing)));
    c.entities.on('asteroidBump', (e) => { if (e.ship) out.bumps.push(Math.round(e.impact)); });
    const sh0 = c.player.defenses.shield + c.player.defenses.hull, p0 = t.position.clone();
    let before = null, after = null, hitAt = -1;
    for (let i = 0; i < 240; i++) {
      c.elapsed += dt;
      const vb = c.flight.state.velocity.clone();
      c.flight.update(dt, ctl); c.entities.update(dt, c);
      if (out.events.length && hitAt < 0) { hitAt = i; before = vb; }
      if (hitAt >= 0 && i === hitAt + 20) after = c.flight.state.velocity.clone();
    }
    c.fighters.all = realAll;
    const v = (x) => x ? [Math.round(x.x), Math.round(x.y), Math.round(x.z)] : null;
    return { contacts: out.events.length, closing: out.events[0], yourImpact: out.bumps[0], youBefore: v(before), youAfter20f: v(after),
      themKick: v(t.nudge), themPushedM: +t.position.distanceTo(p0).toFixed(2),
      youDamage: +(sh0 - c.player.defenses.shield - c.player.defenses.hull).toFixed(2), themDamage: +tDmg.toFixed(2), youDead: c.player.dead,
      gap: Math.round(c.ship.position.distanceTo(t.position)) };
  }, cs);
  console.log(cs.name.padEnd(28), JSON.stringify(r), errs.slice(0, 2).join(' '));
  await p.close();
}
await b.close();
