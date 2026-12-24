// Weapon effects check (fireworks look): `node scripts/shot-fx.mjs outdir`. Needs vite dev on :5199.
// A: a 4v4 Rhythm-mode Talon battle, shots in both looks.  B: corvette dorsal turret firing plasma, then flak.
const PW = process.env.PW_PATH || 'playwright';
const pw = await import(PW); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errs = [];
async function page(init, arg) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/failed|Error/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.addInitScript(init, arg);
  // slow motion (window.__slow = 0.15): swiftshader draws only a few frames a second, so without it bolts are rarely on screen
  await p.addInitScript(() => { const n = performance.now.bind(performance); let base = 0, t0 = 0, k = 1; window.__setSlow = (x) => { base = performance.now(); t0 = n(); k = x; }; performance.now = () => base + (n() - t0) * k; });
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
  await p.keyboard.press('Space'); await p.waitForTimeout(2000);
  return p;
}
const slot = (ship, team) => ({ on: true, ship, team });
// --- A: Rhythm battle. Park the foes in front of the player so the bolts fly across the view. ---
for (const look of ['classic', 'ink']) {
  const p = await page((lk) => {
    localStorage.setItem('vrstar.look', lk); localStorage.setItem('vrstar.rhythmOn', '1'); localStorage.removeItem('vrstar.map');
    const s = (ship, team) => ({ on: true, ship, team });
    localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [s('talon', 1), s('talon', 1), s('talon', 1), s('kestrel', 1), s('talon', 2), s('talon', 2), s('kestrel', 2), s('talon', 2)] }));
  }, look);
  // bring everyone close: put each AI 250-600 m ahead of the player, spread out, so the fight happens in view
  await p.evaluate(() => {
    const c = window.__vrstar, fw = c.ship.getWorldDirection(new c.ship.position.constructor()).multiplyScalar(-1);
    c.fighters.all.forEach((f, i) => { f.position.copy(c.ship.position).addScaledVector(fw, 140 + 35 * i).add({ x: (i % 4 - 1.5) * 90, y: ((i >> 2) - 0.5) * 80, z: 0 }); });
  });
  await p.evaluate(() => window.__setSlow(0.12));
  for (let k = 0; k < 4; k++) { await p.waitForTimeout(4000); await p.screenshot({ path: `${out}/battle-${look}-${k}.png` }); }
  await p.close();
}
// --- B: corvette turret guns (normal mode so holding fire works) ---
{
  const p = await page(() => {
    localStorage.setItem('vrstar.look', 'classic'); localStorage.setItem('vrstar.rhythmOn', '0'); localStorage.removeItem('vrstar.map');
    localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'corvette', team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] }));
  });
  await p.keyboard.press('Digit2'); await p.waitForTimeout(1500);
  await p.keyboard.down('f'); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/plasma.png` }); await p.keyboard.up('f');
  await p.keyboard.press('x'); await p.waitForTimeout(500);
  await p.keyboard.down('f'); await p.waitForTimeout(1150); await p.screenshot({ path: `${out}/flak.png` });
  await p.waitForTimeout(500); await p.screenshot({ path: `${out}/flak2.png` }); await p.keyboard.up('f');
  await p.close();
}
console.log(errs.join('\n') || 'no errors');
await b.close();
