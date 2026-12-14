// Step 2 of "evolve the AI": neuroevolution of the neural-net pilot (src/enemies/brain.js). The genome is every weight of the net;
// the scripted pilot keeps obstacle avoidance, the planet, the station exit and on-beat firing. Starts from a plain "chaser" net.
// Every candidate flies a Rhythm-mode 1v1 against the human-like player bot on each map (one page per map, in parallel).
// Fitness: see FIT below.
// All candidates of one generation meet the same random seeds (fair comparison); survivors are re-flown with new seeds
// every generation and keep a running average, so a lucky run does not stay on top.
// Needs vite dev on :5199 and PW_PATH.   node scripts/evolve-brain.mjs [generations] [population] [seconds]
//   env: OUT=dir (default /tmp/evo-brain)  RESUME=1  SKILLS=1,0.7  CFG=file.json (scripted numbers to fly with, e.g. step 1's best)  HID=16
import fs from 'node:fs';
import { runMatch } from './sim/runMatch.mjs';
import { chaserWeights, flatten, unflatten } from '../src/enemies/brain.js';
const { chromium } = await import(process.env.PW_PATH);
const GENS = +process.argv[2] || 15, POP = +process.argv[3] || 16, SECS = +process.argv[4] || 90;
const OUT = process.env.OUT || '/tmp/evo-brain';
const HID = +(process.env.HID || 16);
const CFG = process.env.CFG ? JSON.parse(fs.readFileSync(process.env.CFG, 'utf8')).cfg : {};
const SKILLS = (process.env.SKILLS || '1,0.7').split(',').map(Number);
const MAPS = ['orbit', 'ice', 'neutron'];
// Fitness of one match (per minute after scaling): dealing damage counts a bit more than avoiding it (so stalemates lose),
// kills and crashes count extra, and sitting in a point-blank knife fight (< 70 m) is penalised (it looks silly and never resolves).
// The net pilot also loses points for hanging back (> 700 m away: running is not fighting) and gains for time with its guns on target.
const FIT = (r) => 2 * r.aiDmgToPlayer - r.playerDmgToAi + 25 * r.aiKills - 40 * r.crashDeaths - 1.0 * r.tooCloseSec - 0.5 * r.farSec + 0.5 * (r.aiHasShotSec - r.playerHasShotSec);
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pages = [];
for (const id of MAPS) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', (e) => console.log('pageerror', id, String(e).slice(0, 200)));
  await p.goto('' + (process.env.URL || 'http://127.0.0.1:5199/') + '');
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3000);
  pages.push(p);
}
const rnd = Math.random, gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(0.5); };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mutate = (g, rate = 0.08, sig = 0.3) => g.map((v) => (rnd() < rate ? v + gauss() * sig : v));
const cross = (a, b2) => a.map((v, i) => (rnd() < 0.5 ? v : b2[i]));
let pop;
if (process.env.RESUME && fs.existsSync(`${OUT}/pop.json`)) pop = JSON.parse(fs.readFileSync(`${OUT}/pop.json`, 'utf8'));
else {
  const g0 = flatten(chaserWeights(HID));
  pop = [{ g: g0, fit: 0, n: 0, tag: 'base' }];
  while (pop.length < POP) pop.push({ g: flatten(chaserWeights(HID, rnd, 0.2)), fit: 0, n: 0 });
}
// One generation's matches: every individual that needs flying, on every map, for each bot skill.
async function evaluate(inds, gen) {
  const jobsByPage = pages.map(() => []);
  inds.forEach((ind, i) => MAPS.forEach((m, mi) => SKILLS.forEach((sk, si) => jobsByPage[mi].push({ ind, i, sk, seed: 1 + gen * 101 + si * 13 + mi * 7 }))));
  for (const ind of inds) ind.acc = { score: 0, runs: 0, aiDmg: 0, plDmg: 0, crash: 0, kills: 0, deaths: 0 };
  await Promise.all(pages.map(async (p, mi) => {
    for (const j of jobsByPage[mi]) {
      let r;
      try { r = await p.evaluate(runMatch, { secs: SECS, scen: '1v1', seed: j.seed, skill: j.sk, cfg: CFG, brainA: unflatten(j.ind.g, undefined, HID) }); }
      catch (e) { console.log('run failed', String(e).slice(0, 200)); continue; }
      const a = j.ind.acc, per = 60 / SECS;
      a.score += (FIT(r)) * per; a.runs++; a.mix = r.mix; a.far = (a.far || 0) + r.farSec; a.close = (a.close || 0) + r.tooCloseSec; a.on = (a.on || 0) + r.aiHasShotSec;
      a.aiDmg += r.aiDmgToPlayer; a.plDmg += r.playerDmgToAi; a.crash += r.crashDeaths; a.kills += r.aiKills; a.deaths += r.playerKills + r.crashDeaths;
    }
  }));
  for (const ind of inds) {
    const s = ind.acc.runs ? ind.acc.score / ind.acc.runs : -1e9;
    ind.fit = (ind.fit * ind.n + s) / (ind.n + 1); ind.n++;   // running average over the generations it has been flown in
    ind.last = { ...ind.acc, score: Math.round(s) };
  }
}
const ELITE = Math.max(2, Math.round(POP / 4));
const clampW = (g) => g.map((v) => Math.max(-6, Math.min(6, v)));
for (let gen = 0; gen < GENS; gen++) {
  const t0 = Date.now();
  await evaluate(pop, gen);
  pop.sort((a, b2) => b2.fit - a.fit);
  const best = pop[0];
  const line = { gen, secs: Math.round((Date.now() - t0) / 1000), best: Math.round(best.fit), bestN: best.n, bestLast: best.last, median: Math.round(pop[pop.length >> 1].fit), baseFit: Math.round((pop.find((x) => x.tag === 'base') || { fit: NaN }).fit) };
  console.log(JSON.stringify(line));
  fs.appendFileSync(`${OUT}/log.jsonl`, JSON.stringify(line) + '\n');
  fs.writeFileSync(`${OUT}/best.json`, JSON.stringify({ fit: best.fit, n: best.n, gen, weights: unflatten(best.g, undefined, HID), top: pop.slice(0, 5).map((x) => ({ fit: Math.round(x.fit), n: x.n, weights: unflatten(x.g, undefined, HID) })) }));
  fs.writeFileSync(`${OUT}/pop.json`, JSON.stringify(pop));
  // next generation: the elites stay (and are flown again), the rest are children of tournament winners
  const next = pop.slice(0, ELITE);
  const pick = () => { const a = pop[Math.floor(rnd() * pop.length)], c2 = pop[Math.floor(rnd() * pop.length)]; return a.fit > c2.fit ? a : c2; };
  while (next.length < POP) next.push({ g: clampW(mutate(rnd() < 0.5 ? cross(pick().g, pick().g) : pick().g)), fit: 0, n: 0 });
  pop = next;
}
await b.close();
