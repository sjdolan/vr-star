// How often does an AI pilot get stuck going round and round with the player, and does it break out? Headless, Rhythm mode, 1v1 against
// the test pilot (sim/runMatch.mjs), AI levels 1 to 3 (what the campaign mostly sends). A "stuck loop" = the AI turned 540 degrees close to
// you without once getting its nose on you, measured from outside the pilot's code. Needs vite dev on :5199 (or URL) and PW_PATH.
//   node scripts/eval-loops.mjs [seconds] [seeds]     env: CFG='{"ai.circle.on":false}'  LEVELS=1,2,3  PILOT=hunter  MAPS=orbit,ice  SKILL=1  V=1 (every match)
import { runMatch } from './sim/runMatch.mjs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const SECS = +process.argv[2] || 120, SEEDS = +process.argv[3] || 4, CFG = JSON.parse(process.env.CFG || '{}');
const LEVELS = (process.env.LEVELS || '1,2,3').split(',').map(Number), MAPS = (process.env.MAPS || 'orbit,ice').split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
const rows = new Map(LEVELS.map((l) => [l, []]));
await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
for (const id of MAPS) {
  await p.evaluate((m) => localStorage.setItem('vrstar.map', m), id); await p.reload(); await p.waitForTimeout(3000);
  for (const level of LEVELS) for (let k = 0; k < SEEDS; k++) {
    const r = await p.evaluate(runMatch, { secs: SECS, scen: '1v1', seed: +(process.env.SEED || 11) + k * 7919, skill: +(process.env.SKILL || 1), cfg: CFG, level, pilotA: process.env.PILOT, aiCls: process.env.CLS });
    delete r.samples; rows.get(level).push(r);
    if (process.env.V) console.log(id, level, k, JSON.stringify(r.loops), JSON.stringify({ circle: r.stats.circleDrifts || 0, back: r.stats.backs || 0, flips: r.stats.flips, aborts: r.stats.driftAborts, backAborts: r.stats.backAborts || 0 }), JSON.stringify(r.aiStatePct));
  }
}
const all = [];
const line = (name, rs) => {
  const S = (f) => rs.reduce((a, r) => a + (f(r) || 0), 0), min = S((r) => r.loops.near) / 60;
  console.log(`${name}: close ${min.toFixed(1)} min | per close minute: stuck loops ${(S((r) => r.loops.count) / min).toFixed(2)}, past a full turn and not breaking off ${(S((r) => ['attack', 'evade', 'extend', 'hunt'].reduce((n, k) => n + (r.loops.state[k] || 0), 0)) / min).toFixed(1)} s, drifts ${(S((r) => r.stats.circleDrifts) / min).toFixed(2)}, reverses ${(S((r) => r.stats.backs) / min).toFixed(2)}, flips ${(S((r) => r.stats.flips) / min).toFixed(2)} | longest ${Math.max(...rs.map((r) => r.loops.longest)).toFixed(0)} s | damage AI ${S((r) => r.aiDmgToPlayer)} player ${S((r) => r.playerDmgToAi)} | kills AI ${S((r) => r.aiKills)} player ${S((r) => r.playerKills)} | crashes ${S((r) => r.aiCrashes)}`);
};
for (const [l, rs] of rows) { line(`level ${l}`, rs); all.push(...rs); }
line('all    ', all);
console.log(errs.slice(0, 5).join('\n') || 'no errors');
await b.close();
