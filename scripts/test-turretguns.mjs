// Headless check of the turret guns: plasma and flak, normal and rhythm mode. Needs vite dev on :5199.
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 600 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript((rh) => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'corvette', team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] })); localStorage.setItem('vrstar.rhythmOn', rh); }, process.env.RH || '0');
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.keyboard.press('Space'); await p.waitForTimeout(3500);
await p.keyboard.press('Digit2'); await p.waitForTimeout(2000);
setTimeout(async () => { for (const k of ['plasma','flak']) { await p.waitForTimeout(k === 'plasma' ? 1800 : 3600); await p.screenshot({ path: `/mnt/project-files/vr-star/m49/gun-${k}.png` }).catch(()=>{}); } }, 0);
const out = await p.evaluate(async () => {
  const c = window.__vrstar, res = {}, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  res.gunner = c.seats.gunner && c.seats.gunner.id; res.cls = c.player.cls; res.rhythm = !!c.rhythm.enabled;
  const foe = c.fighters.all.find(f => !f.out && f.team !== c.player.team);
  const place = () => { const a = c.seats.aimDir.clone(); foe.position.copy(c.ship.position).addScaledVector(a, 120); if (foe.velocity) foe.velocity.set(0, 0, 0); };
  async function run(mode, secs) {
    c.turretGuns.mode = mode; const h0 = foe.hull + foe.shield; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    const t0 = performance.now();
    const key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyF' }));
    let lastK = -1;
    while (performance.now() - t0 < secs * 1000) {
      place(); await sleep(40);
      if (mode === 'flak' && c.rhythm.enabled) {   // press on each beat (just after it lands), release between
        const k = c.rhythm.clock(), x = (k.m - k.t0) / k.spb, bi = Math.floor(x);
        if (bi !== lastK && (x - bi) * k.spb < 0.05) { lastK = bi; key('keyup'); await sleep(20); key('keydown'); } else if ((x - bi) * k.spb > 0.1) key('keyup');
      }
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); await sleep(400);
    return +(h0 - (foe.hull + foe.shield)).toFixed(2);
  }
  res.dmg = { plasma: await run('plasma', 4), flak: await run('flak', 4) };
  return res;
});
console.log(JSON.stringify(out));
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
