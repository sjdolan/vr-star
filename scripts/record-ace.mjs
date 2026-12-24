// Behaviour cloning, part 1: record the Ace pilot's decisions in headless Rhythm-mode fights on every map
// (Ace vs the player bot, Ace vs Hunter, Ace vs Ace). Each sample = the 22 numbers the net sees + Ace's 7 decisions.
// Needs vite dev and PW_PATH.   node scripts/record-ace.mjs [seconds] [seeds] > OUT (default /tmp/ace-samples.json)
//   env: URL (default http://127.0.0.1:5199/)  OUT
import fs from 'node:fs';
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 120, SEEDS = +process.argv[3] || 3, OUT = process.env.OUT || '/tmp/ace-samples.json';
const MAPS = ['orbit', 'ice', 'neutron'];
const SETUPS = [{ scen: '1v1' }, { scen: '1v1', skill: 0.7 }, { scen: 'aivai', pilotB: 'hunter' }, { scen: 'aivai' }, { scen: '2v2' }];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let all = [];
await Promise.all(MAPS.map(async (id, mi) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', (e) => console.error('pageerror', id, String(e).slice(0, 200)));
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3000);
  for (let sd = 0; sd < SEEDS; sd++) for (const st of SETUPS) {
    const r = await p.evaluate(runMatch, { secs: SECS, seed: 1000 + sd * 31 + mi * 7, record: true, ...st });
    all = all.concat(r.samples);
    console.error(id, st.scen, st.pilotB || '', r.samples.length, 'total', all.length);
  }
}));
fs.writeFileSync(OUT, JSON.stringify(all));
console.error('wrote', OUT, all.length);
await b.close();
