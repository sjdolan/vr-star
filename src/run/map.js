// ---------------------------------------------------------------------------
// map.js - builds one sector's branching map (Slay the Spire style), from a seed.
//
//   makeSector(sectorDef, rand) -> { rows: [[node, ...], ...], boss: node }
//   node = { id, row, col, kind: 'patrol' | 'skirmish' | 'elite' | 'boss' | 'trader' | 'repair' | 'contact' | 'distress', next: [ids], done: false }
//   Rows run left to right on screen; each node leads to 2-3 nodes in the next row; the last row is the boss,
//   and the one before it a single trader (CONFIG.run.bossTrader).
//   Every node can be reached from the start and leads on to the boss (no dead ends).
// Also: a tiny seeded random number generator (so a saved run rebuilds the same map).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export function makeRng(seed) {   // mulberry32
  let a = seed >>> 0;
  const rand = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  rand.int = (n) => Math.floor(rand() * n);
  rand.pick = (arr) => arr[rand.int(arr.length)];
  return rand;
}

export function makeSector(def, rand, sectorIndex = 0) {
  const R = CONFIG.run, rowsN = def.rows, width = def.width;
  const rows = [];
  for (let r = 0; r < rowsN; r++) rows.push(Array.from({ length: width }, (_, col) => ({ id: `s${sectorIndex}r${r}c${col}`, row: r, col, kind: null, next: [], done: false })));
  // services: a trader and a repair dock each sit in a different row after the first (and never fill a row: a fight is always possible)
  // (a faction contact may also sit in the first row: helping a faction early gets you its loaners for the sector)
  const open = [];
  for (let r = 1; r < rowsN; r++) open.push(r);
  let firstFree = true;
  for (const kind of CONFIG.run.services || []) {
    const may = kind === 'contact' && firstFree ? [...open, 0] : kind === 'trader' && R.bossTrader ? open.filter((r) => r < rowsN - 1) : open;   // (not right before the boss's own trader)
    if (!may.length) continue;
    const r = may[rand.int(may.length)], row = rows[r];
    if (r === 0) firstFree = false; else open.splice(open.indexOf(r), 1);
    if (row.length < 2) continue;
    rand.pick(row).kind = kind;
  }
  // the last stop: every way to the boss goes through this trader
  if (R.bossTrader) rows.push([{ id: `s${sectorIndex}last`, row: rowsN, col: (width - 1) / 2, kind: 'trader', next: [], done: false }]);
  const boss = { id: `s${sectorIndex}boss`, row: rows.length, col: (width - 1) / 2, kind: 'boss', next: [], done: false };
  rows.push([boss]);
  // edges: every node leads to two nodes of the next row (three, now and then, from the middle), the ones level with it and next to it,
  // so there is always a choice until the last trader; then every node must have a way in
  for (let r = 0; r < rows.length - 1; r++) {
    const here = rows[r], there = rows[r + 1];
    for (const n of here) {
      const near = there.filter((m) => Math.abs(m.col - n.col) <= 1);
      if (there.length === 1) near.splice(0, near.length, there[0]);
      while (near.length > 2 && rand() >= R.threeWays) near.splice(rand.int(near.length), 1);
      n.next = near.map((m) => m.id);
    }
    for (const m of there) {   // nobody left without an entrance
      if (here.some((n) => n.next.includes(m.id))) continue;
      const src = [...here].sort((a, b) => Math.abs(a.col - m.col) - Math.abs(b.col - m.col))[0];
      src.next.push(m.id);
    }
  }
  // missions: no two the same in a row, and none you may already have flown on the way there. If the row's list runs out: the one met least often so far.
  const before = new Map();   // node -> the kinds that can lie on a way to it
  for (let r = 0; r < rowsN; r++) {
    const ki = def.kinds ? def.kinds[Math.min(r, def.kinds.length - 1)] : r;   // (a later sector draws from the harder rows)
    const pool = R.rowKinds[Math.min(ki, R.rowKinds.length - 1)], inRow = new Set();
    for (const n of rows[r]) {
      const met = {};
      if (r) for (const m of rows[r - 1]) if (m.next.includes(n.id)) for (const [k, c] of Object.entries(before.get(m))) met[k] = Math.max(met[k] || 0, c);
      if (!n.kind) {
        const free = pool.filter((k) => !inRow.has(k)), least = Math.min(...free.map((k) => met[k] || 0));
        n.kind = rand.pick(free.filter((k) => (met[k] || 0) === least)); inRow.add(n.kind);
      }
      before.set(n, { ...met, [n.kind]: (met[n.kind] || 0) + 1 });
    }
  }
  return { rows, boss };
}

export const nodeById = (sector, id) => { for (const row of sector.rows) for (const n of row) if (n.id === id) return n; return null; };
