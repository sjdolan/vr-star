// Node check of the sector maps (run/map.js), 3000 made-up runs with a random route: node scripts/test-map.mjs
import { CONFIG } from '../src/config.js';
import { makeSector, makeRng } from '../src/run/map.js';
const N = 3000, R = CONFIG.run, svc = new Set([...R.services, 'signal']); let bad = 0; const fail = (m) => { if (bad++ < 10) console.log('FAIL', m); };
let paths = 0, stops = 0, steps = 0, forced = 0, free = 0, stuck = 0, flown = 0, again = 0, againSector = 0; const met = {}, sum = {};
for (let i = 0; i < N; i++) {
  const rand = makeRng(i * 7919 + 1), walk = makeRng(i + 5), all = [];
  R.sectors.forEach((def, si) => {
    const s = makeSector(def, rand, si), by = new Map(s.rows.flat().map((n) => [n.id, n])), seen = new Set(s.rows[0]);
    for (const row of s.rows) for (const n of row) {
      if (!R.missions[n.kind] && !R.nodes[n.kind]) fail(`${n.id} kind ${n.kind}`);
      if (n.kind !== 'boss' && !n.next.length) fail(`${n.id} is a dead end`);
      if (n.row < def.rows - 1) { stops++; paths += n.next.length; }
      if (new Set(n.next).size !== n.next.length) fail(`${n.id} leads twice to the same place`);
      if (seen.has(n)) for (const id of n.next) seen.add(by.get(id));
    }
    if (seen.size !== by.size) fail(`sector ${si}: a node nobody can reach`);
    for (const row of s.rows.slice(0, -2)) { if (row.every((n) => svc.has(n.kind))) fail('a row without a mission'); const ks = row.map((n) => n.kind); if (new Set(ks).size !== ks.length) fail(`two the same side by side: ${ks}`); }
    for (const k of new Set(s.rows.flat().map((n) => n.kind))) if (svc.has(k)) sum[k] = (sum[k] || 0) + 1 / N;
    const here = []; let n = s.rows[0][walk.int(s.rows[0].length)];
    for (;;) {
      if (!svc.has(n.kind) && n.kind !== 'boss') { here.push(n.kind); all.push(n.kind); } else met[n.kind] = (met[n.kind] || 0) + 1 / N;
      if (!n.next.length) break;
      steps++; if (n.next.length === 1) forced++;
      if (n.row < def.rows - 1) { free++; if (n.next.length === 1) stuck++; }   // (the last trader and the boss have one way on by design)
      n = by.get(n.next[walk.int(n.next.length)]);
    }
    againSector += here.length - new Set(here).size;
  });
  flown += all.length; again += all.length - new Set(all).size;
}
console.log(`one way on: ${(100 * forced / steps).toFixed(0)}% of all steps, ${(100 * stuck / free).toFixed(0)}% of those before a sector's last trader`);
console.log(`missions a run ${(flown / N).toFixed(1)} (and the bosses); a kind flown again: ${(again / N).toFixed(2)} a run, ${(againSector / N).toFixed(2)} within a sector`);
console.log('stops a random route makes:', Object.entries(met).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '), '| sectors a run that have one:', Object.entries(sum).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
const share = stuck / free; if (share < 0.3 || share > 0.5) fail(`one way on in ${Math.round(100 * share)}% of the steps: some more paths than there used to be (57%), but not everything connected`);
console.log(`paths out of a stop: ${(paths / stops).toFixed(2)}`);
console.log(bad ? `${bad} FAILED` : 'ok'); process.exit(bad ? 1 : 0);
