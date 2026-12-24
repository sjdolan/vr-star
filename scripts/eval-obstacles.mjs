// Obstacle-flying evaluation: crashes per AI-minute, crash damage, cover use. Headless Rhythm mode.
// Needs vite dev on :5199 and PW_PATH.   node scripts/eval-obstacles.mjs [secs] [seeds]   env CFG='{"dotted.path":v}' MAPS=orbit,ice,neutron CLASSES=talon,kestrel,corvette,lance
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 240, SEEDS = +process.argv[3] || 3;
const maps = (process.env.MAPS || 'orbit,ice,neutron').split(','), classes = (process.env.CLASSES || 'talon,kestrel,corvette,lance').split(',');
const CFG = JSON.parse(process.env.CFG || '{}');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
const rows = {};
const add = (key, r, secs, nAI) => { const R = rows[key] || (rows[key] = { min: 0, crashes: 0, dmg: 0, shipCr: 0, covers: 0, reached: 0, hidden: 0, aiDeaths: 0, crashDeaths: 0, kinds: {}, states: {} });
  const s = r.stats; R.min += secs * nAI / 60; R.crashes += s.crashes || 0; R.dmg += s.crashDamage || 0; R.shipCr += s.shipCrashes || 0; R.covers += s.covers || 0; R.reached += s.coverReached || 0; R.hidden += s.hidden || 0; R.crashDeaths += r.crashDeaths;
  for (const [k, v] of Object.entries(s)) { if (k.startsWith('hit_')) R.kinds[k.slice(4)] = (R.kinds[k.slice(4)] || 0) + v; if (k.startsWith('crash_') && /attack|evade|cover|thread|flee|leave|recharge|flip|extend|ambush|hide/.test(k)) R.states[k.slice(6)] = (R.states[k.slice(6)] || 0) + v; } };
for (const id of maps) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id); await p.reload(); await p.waitForTimeout(3000);
  for (let i = 0; i < SEEDS; i++) {
    const seed = 1 + i * 7919;
    add('talon-ffa', await p.evaluate(runMatch, { secs: SECS, scen: 'ffa', seed, cfg: CFG }), SECS, 3);
    add('talon-aivai', await p.evaluate(runMatch, { secs: SECS, scen: 'aivai', seed, cfg: CFG }), SECS, 2);
    for (const cls of classes.filter((c) => c !== 'talon')) add(cls + '-1v1', await p.evaluate(runMatch, { secs: SECS, scen: '1v1', seed, aiCls: cls, cfg: CFG }), SECS, 1);
  }
}
let T = { min: 0, crashes: 0, dmg: 0, covers: 0, reached: 0 };
for (const [k, R] of Object.entries(rows)) { for (const x of Object.keys(T)) T[x] += R[x];
  console.log(`${k.padEnd(14)} ${R.min.toFixed(0)} ai-min  crashes/min ${(R.crashes / R.min).toFixed(2)}  dmg/min ${(R.dmg / R.min).toFixed(1)}  shipCr ${R.shipCr}  crashDeaths ${R.crashDeaths}  covers ${R.covers} reached ${R.reached} hidden ${Math.round(R.hidden)}s  by ${JSON.stringify(R.kinds)} in ${JSON.stringify(R.states)}`); }
console.log(`ALL crashes/min ${(T.crashes / T.min).toFixed(2)} dmg/min ${(T.dmg / T.min).toFixed(1)} covers ${T.covers} reached ${T.reached}`);
console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close();
