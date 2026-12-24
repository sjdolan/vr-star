// Share of fight time (target within 600 m) spent within 70 m of a solid. env CFG, MAPS. node scripts/eval-near.mjs [secs] [seeds]
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 180, SEEDS = +process.argv[3] || 4, CFG = JSON.parse(process.env.CFG || '{}');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
await p.goto('http://127.0.0.1:5199/?lobby&once');
let f = 0, n = 0, c = 0, m = 0, dd = 0;
for (const id of (process.env.MAPS || 'orbit,ice,neutron').split(',')) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id); await p.reload(); await p.waitForTimeout(3000);
  for (let i = 0; i < SEEDS; i++) for (const scen of ['aivai', 'ffa']) {
    const r = await p.evaluate(runMatch, { secs: SECS, scen, seed: 1 + i * 7919, cfg: CFG });
    f += r.stats.fightT || 0; n += r.stats.fightNearT || 0; c += r.stats.crashes || 0; m += (scen === 'aivai' ? 2 : 3) * SECS / 60; dd += r.stats.crashDamage || 0;
  }
}
console.log(`fight time ${Math.round(f)}s, near obstacles ${(100 * n / f).toFixed(1)}%  crashes/min ${(c / m).toFixed(2)} dmg/min ${(dd / m).toFixed(2)}`);
await b.close();
