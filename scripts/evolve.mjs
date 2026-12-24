// Step 1 of "evolve the AI": a genetic algorithm over the scripted pilot's tuning numbers (scripts/sim/params.mjs).
// Every candidate flies a Rhythm-mode 1v1 against the human-like player bot on each map (one page per map, in parallel).
// Fitness: see FIT below.
// All candidates of one generation meet the same random seeds (fair comparison); survivors are re-flown with new seeds
// every generation and keep a running average, so a lucky run does not stay on top.
// Needs vite dev on :5199 and PW_PATH.   node scripts/evolve.mjs [generations] [population] [seconds]
//   env: OUT=dir (default /tmp/evo)  RESUME=1 (start from OUT/pop.json)  SKILLS=1,0.7  SEEDS='[{...}]' (hand-made starting points)
import fs from 'node:fs';
import { runMatch } from './sim/runMatch.mjs';
import { PARAMS, decode, encode } from './sim/params.mjs';
const { chromium } = await import(process.env.PW_PATH);
const GENS = +process.argv[2] || 15, POP = +process.argv[3] || 16, SECS = +process.argv[4] || 90;
const OUT = process.env.OUT || '/tmp/evo';
const SKILLS = (process.env.SKILLS || '1,0.7').split(',').map(Number);
const MAPS = ['orbit', 'ice', 'neutron'];
// Fitness of one match (per minute after scaling): dealing damage counts a bit more than avoiding it (so stalemates lose),
// kills and crashes count extra, and sitting in a point-blank knife fight (< 70 m) is penalised (it looks silly and never resolves).
const FIT = (r) => 1.4 * r.aiDmgToPlayer - r.playerDmgToAi + 25 * r.aiKills - 40 * r.crashDeaths - 1.0 * r.tooCloseSec;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pages = [];
for (const id of MAPS) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', (e) => console.log('pageerror', id, String(e).slice(0, 200)));
  await p.goto('' + (process.env.URL || 'http://127.0.0.1:5199/?lobby&once') + '');
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3000);
  pages.push(p);
}
// The numbers the game ships with (as they are while Rhythm mode runs): the first candidate.
const base = await pages[0].evaluate((paths) => {
  const c = window.__vrstar; c.rhythm.begin(true);
  const out = {}; for (const path of paths) { let o = c.CONFIG; for (const k of path.split('.')) o = o[k]; out[path] = o; }
  c.rhythm.stop(); return out;
}, PARAMS.map((x) => x[0]));
const rnd = Math.random, gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(0.5); };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mutate = (g, rate = 0.3, sig = 0.12) => g.map((v) => (rnd() < rate ? clamp01(v + gauss() * sig) : v));
const cross = (a, b2) => a.map((v, i) => (rnd() < 0.5 ? v : b2[i]));
let pop;
if (process.env.RESUME && fs.existsSync(`${OUT}/pop.json`)) pop = JSON.parse(fs.readFileSync(`${OUT}/pop.json`, 'utf8'));
else {
  const g0 = encode(base).map(clamp01);
  pop = [{ g: g0, fit: 0, n: 0, tag: 'base' }];
  // SEEDS='[{"enemy.extendDistance":20}, ...]': hand-made starting points (each on top of the shipped numbers)
  for (const sd of JSON.parse(process.env.SEEDS || '[]')) pop.push({ g: encode({ ...base, ...sd }).map(clamp01), fit: 0, n: 0, tag: 'seed' });
  while (pop.length < POP) pop.push({ g: mutate(pop[Math.floor(rnd() * pop.length)].g, 0.6, 0.25), fit: 0, n: 0 });
}
// One generation's matches: every individual that needs flying, on every map, for each bot skill.
async function evaluate(inds, gen) {
  const jobsByPage = pages.map(() => []);
  inds.forEach((ind, i) => MAPS.forEach((m, mi) => SKILLS.forEach((sk, si) => jobsByPage[mi].push({ ind, i, sk, seed: 1 + gen * 101 + si * 13 + mi * 7 }))));
  for (const ind of inds) ind.acc = { score: 0, runs: 0, aiDmg: 0, plDmg: 0, crash: 0, kills: 0, deaths: 0 };
  await Promise.all(pages.map(async (p, mi) => {
    for (const j of jobsByPage[mi]) {
      let r;
      try { r = await p.evaluate(runMatch, { secs: SECS, scen: '1v1', seed: j.seed, skill: j.sk, cfg: decode(j.ind.g) }); }
      catch (e) { console.log('run failed', String(e).slice(0, 200)); continue; }
      const a = j.ind.acc, per = 60 / SECS;
      a.score += (FIT(r)) * per; a.runs++;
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
for (let gen = 0; gen < GENS; gen++) {
  const t0 = Date.now();
  await evaluate(pop, gen);
  pop.sort((a, b2) => b2.fit - a.fit);
  const best = pop[0];
  const line = { gen, secs: Math.round((Date.now() - t0) / 1000), best: Math.round(best.fit), bestN: best.n, bestLast: best.last, median: Math.round(pop[pop.length >> 1].fit), baseFit: Math.round((pop.find((x) => x.tag === 'base') || { fit: NaN }).fit) };
  console.log(JSON.stringify(line));
  fs.appendFileSync(`${OUT}/log.jsonl`, JSON.stringify(line) + '\n');
  fs.writeFileSync(`${OUT}/best.json`, JSON.stringify({ fit: best.fit, n: best.n, cfg: decode(best.g), top: pop.slice(0, 5).map((x) => ({ fit: Math.round(x.fit), n: x.n, cfg: decode(x.g) })) }, null, 1));
  fs.writeFileSync(`${OUT}/pop.json`, JSON.stringify(pop));
  // next generation: the elites stay (and are flown again), the rest are children of tournament winners
  const next = pop.slice(0, ELITE);
  const pick = () => { const a = pop[Math.floor(rnd() * pop.length)], c2 = pop[Math.floor(rnd() * pop.length)]; return a.fit > c2.fit ? a : c2; };
  while (next.length < POP) next.push({ g: mutate(cross(pick().g, pick().g)), fit: 0, n: 0 });
  pop = next;
}
await b.close();
