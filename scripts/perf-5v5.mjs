// Draw calls and triangles per frame: the 1v1 duel vs the Fleet 5v5 preset (every ship pulled into view in front of you).
// Needs vite on :5199 and PW_PATH.
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(1500);
for (const [key, label] of [['Digit1', 'duel'], ['Digit5', 'fleet5']]) {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(3500);
  await p.keyboard.press(key); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => new Promise((res) => {
    const c = window.__vrstar, V = c.ship.position.constructor;
    const fwd = new V(0, 0, -1).applyQuaternion(c.ship.quaternion), right = new V(1, 0, 0).applyQuaternion(c.ship.quaternion);
    c.fighters.all.filter((f) => f.active).forEach((f, i) => f.position.copy(c.ship.position).addScaledVector(fwd, 400 + 40 * i).addScaledVector(right, (i - 4) * 60));
    requestAnimationFrame(() => requestAnimationFrame(() => { const inf = c.renderer.info.render; res({ calls: inf.calls, tris: inf.triangles, ships: c.ships.length }); }));
  }));
  console.log(label, JSON.stringify(r));
}
console.log(errs.join('\n') || 'no errors'); await b.close();
