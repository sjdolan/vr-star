// Lists every AI crash (state, speed, avoidance urgency, what, where) for ffa matches. env MAPS, SECS, SEEDS, CFG
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
await p.goto('http://127.0.0.1:5199/?lobby&once');
const all = [];
for (const id of (process.env.MAPS || 'orbit,ice,neutron').split(',')) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id); await p.reload(); await p.waitForTimeout(3000);
  for (let i = 0; i < +(process.env.SEEDS || 2); i++) {
    await p.evaluate(() => { window.__vrstar.crashLog = []; });
    await p.evaluate(runMatch, { secs: +(process.env.SECS || 180), scen: process.env.SCEN || 'ffa', seed: 1 + i * 7919, cfg: JSON.parse(process.env.CFG || '{}'), aiCls: process.env.CLS });
    const log = await p.evaluate(() => window.__vrstar.crashLog); for (const l of log) { l.map = id; all.push(l); }
  }
}
for (const l of all) console.log(JSON.stringify(l));
const grp = (k) => { const m = {}; for (const l of all) m[l[k]] = (m[l[k]] || 0) + 1; return JSON.stringify(m); };
console.log('N', all.length, 'state', grp('state'), 'urg>0.05:', all.filter((l) => l.urg > 0.05).length, 'drift:', all.filter((l) => l.drift).length, 'nearStation(<900):', all.filter((l) => l.stn >= 0 && l.stn < 900).length, 'ang>25:', all.filter((l) => l.ang > 25).length, 'dmg', all.reduce((a, l) => a + l.dmg, 0).toFixed(0));
await b.close();
