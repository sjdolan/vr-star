// How AI pilots get on with the newer obstacles on one map: crashes by kind, mines set off, live gates flown through, time spent near solids.
// Needs vite dev on :5199 and PW_PATH.   node scripts/eval-hazards.mjs <map> [secs] [seeds]
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const map = process.argv[2] || 'moon', SECS = +process.argv[3] || 120, SEEDS = +process.argv[4] || 3;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.addInitScript((m) => localStorage.setItem('vrstar.map', m), map);
const T = {}; let min = 0;
for (let i = 0; i < SEEDS; i++) {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.ink);   // (a new layout each time)
  const r = await p.evaluate(runMatch, { secs: SECS, scen: 'ffa', seed: 5 + i * 7919 });
  min += SECS * 3 / 60;
  for (const [k, v] of Object.entries(r.stats)) if (/^(crashes|crashDamage|hit_.*|mined|gateZaps|fightT|fightNearT|dealt|threads.*)$/.test(k)) T[k] = +((T[k] || 0) + v).toFixed(1);
  T.crashDeaths = (T.crashDeaths || 0) + r.crashDeaths;
}
console.log(map, min, 'ai-min', 'crashes/min', ((T.crashes || 0) / min).toFixed(2), 'near', Math.round(100 * (T.fightNearT || 0) / (T.fightT || 1)) + '%', JSON.stringify(T), errs.slice(0, 3).join('\n') || 'no errors');
await b.close();
