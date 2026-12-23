// Bass Drop checks: node scripts/test-bassdrop.mjs  (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'bassdrop', team: 1 }, { on: true, ship: 'corvette', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] })); localStorage.setItem('vrstar.rhythmOn', '1'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.keyboard.press('Space'); await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const c = window.__vrstar, out = {};
  out.cls = c.shipClass; out.spec = !!c.classes.spec().bomb;
  const d = c.player.defenses; out.maxShield = d.maxShield; out.maxHull = d.maxHull;
  const foe = c.fighters.all.find((f) => f.active && f.team !== c.player.team);
  // park the foe 300 m dead ahead, in the bomb's path, frozen
  const V = c.ship.position.constructor, fwd = new V(0, 0, -1).applyQuaternion(c.ship.quaternion);
  const pin = setInterval(() => { foe.position.copy(c.ship.position).addScaledVector(fwd, 300); foe.speed = 0; }, 4);
  const h0 = foe.hull + foe.shield;
  // a bar-line shot: the rhythm module hands lasers.js a shot flagged bar
  c.rhythm.takeShot = () => { c.rhythm.takeShot = () => null; return { damage: 3, mult: 1, grade: 'good', perfect: false, bar: true }; };
  await new Promise((res) => setTimeout(res, 2500));
  clearInterval(pin);
  out.dmgToFoe = +(h0 - (foe.hull + foe.shield)).toFixed(1);
  return out;
});
console.log(JSON.stringify(r)); console.log(errs.slice(0, 4).join('\n') || 'no errors');
const ok = r.cls === 'bassdrop' && r.spec && r.dmgToFoe > 5 && !errs.length;
console.log(ok ? 'PASS' : 'FAIL'); await b.close(); process.exit(ok ? 0 : 1);
