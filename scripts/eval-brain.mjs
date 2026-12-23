// Fly a neural pilot (weights JSON: a brain file, or best.json from the evolution) against the player bot, Ace and Hunter on every map.
//   node scripts/eval-brain.mjs weights.json [seconds=150] [opps=bot1,ace,hunter]     (needs vite dev and PW_PATH; env URL)
import fs from 'node:fs';
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), W = j.weights || j;
const SECS = +process.argv[3] || 150, OPPS = (process.argv[4] || 'bot1,ace,hunter').split(',');
const MAPS = ['orbit', 'ice', 'neutron'];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const tot = {};
await Promise.all(MAPS.map(async (id, mi) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', (e) => console.error('pageerror', id, String(e).slice(0, 200)));
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3000);
  for (const opp of OPPS) {
    const bot = opp.startsWith('bot');
    const r = await p.evaluate(runMatch, { secs: SECS, scen: bot ? '1v1' : 'aivai', seed: 5000 + mi, skill: opp === 'bot07' ? 0.7 : 1, brainA: W, pilotB: bot ? undefined : opp });
    const A = bot ? { kills: r.aiKills, dealt: r.aiDmgToPlayer, taken: r.playerDmgToAi, crashes: r.crashDeaths, onSec: r.aiHasShotSec } : r.ships.find((x) => x.name === 'A');
    const B = bot ? { kills: r.playerKills, onSec: r.playerHasShotSec } : r.ships.find((x) => x.name === 'B');
    const t = tot[opp] = tot[opp] || { netKills: 0, oppKills: 0, netDealt: 0, netTaken: 0, netCrashes: 0, netOn: 0, oppOn: 0, close: 0 };
    t.netKills += A.kills; t.oppKills += B.kills; t.netDealt += A.dealt; t.netTaken += A.taken; t.netCrashes += A.crashes; t.netOn += A.onSec; t.oppOn += B.onSec; t.close += r.tooCloseSec;
  }
}));
for (const [k, v] of Object.entries(tot)) console.log(`vs ${k.padEnd(7)} ${JSON.stringify(v)}`);
await b.close();
