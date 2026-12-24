// AI evaluation in Rhythm mode, headless: a human-like player bot (or another AI) against the AI pilots, on every map.
// Reports kills each way, crashes, how long each side had a shot lined up, where the AI's time went.
// Needs vite dev on :5199 and PW_PATH.
//   node scripts/ai-eval.mjs [seconds] [scenario] [maps...]      scenario: 1v1 (default) | 2v2 | ffa | aivai
//   env: SEED=n  SKILL=1 (bot skill; 0.6 = sloppier)  CFG='{"ai.flip.chance":0}'  CFGB='{...}' (aivai: pilot B's numbers)  TRACE=1  RUNS=n (seeds per map)  CLS=corvette|kestrel (1v1 AI ship)  PILOT=hunter (AI personality; aivai: pilot A)  PILOTB=hunter (aivai pilot B)
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 180;
const SCEN = process.argv[3] || '1v1';
const maps = process.argv.slice(4).length ? process.argv.slice(4) : ['orbit', 'ice', 'neutron'];
const SEED = +(process.env.SEED || 1), RUNS = +(process.env.RUNS || 1);
const SKILL = +(process.env.SKILL || 1);
const CFG = JSON.parse(process.env.CFG || '{}'), CFGB = process.env.CFGB ? JSON.parse(process.env.CFGB) : null;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('' + (process.env.URL || 'http://127.0.0.1:5199/?lobby&once') + '');
const all = [];
for (const id of maps) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3000);
  for (let run = 0; run < RUNS; run++) {
    const r = await p.evaluate(runMatch, { secs: SECS, scen: SCEN, seed: SEED + run * 7919, skill: SKILL, cfg: CFG, cfgB: CFGB, trace: !!process.env.TRACE, aiCls: process.env.CLS, level: process.env.LEVEL === undefined ? undefined : +process.env.LEVEL, pilotA: process.env.PILOT, pilotB: process.env.PILOTB });
    if (r.trace.length) console.log(r.trace.join('\n'));
    delete r.trace;
    console.log(JSON.stringify(r));
    all.push(r);
  }
}
const sum = (k) => all.reduce((a, r) => a + (r[k] || 0), 0);
if (SCEN === 'aivai') {
  const A = { kills: 0, dealt: 0, crashes: 0, onSec: 0 }, B = { kills: 0, dealt: 0, crashes: 0, onSec: 0 };
  for (const r of all) for (const s of r.ships) { const T = s.name === 'A' ? A : s.name === 'B' ? B : null; if (T) for (const k of Object.keys(T)) T[k] += s[k]; }
  console.log(`TOTAL aivai ${SECS}s x${all.length}: A ${JSON.stringify(A)}  B ${JSON.stringify(B)}`);
} else console.log(`TOTAL ${SCEN} ${SECS}s x${all.length}: playerKills ${sum('playerKills')} aiKills ${sum('aiKills')} aiCrashDeaths ${sum('crashDeaths')} playerCrashDeaths ${sum('playerCrashDeaths')} aiDmg ${sum('aiDmgToPlayer')} playerDmg ${sum('playerDmgToAi')} aiHasShot ${sum('aiHasShotSec')}s playerHasShot ${sum('playerHasShotSec')}s`);
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await b.close();
