// The new obstacles (rock tunnels, spires, crystals, mines, beat gates): headless rules check, no browser.
//   node scripts/test-obstacles.mjs
import * as THREE from 'three';
const g2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => g2d }) };
const { CONFIG } = await import('../src/config.js');
const { createSolids } = await import('../src/world/solids.js');
const { createShapes } = await import('../src/world/shapes.js');
const { createGates } = await import('../src/world/gates.js');
const { createMines } = await import('../src/world/mines.js');
let fails = 0; const ok = (name, v) => { console.log((v ? 'ok    ' : 'FAIL  ') + name); if (!v) fails++; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), out = { depth: 0, normal: V(0, 0, 0), damageScale: 1 };
const ship = (name, team, p) => ({ name, team, position: p, radius: 5, active: true, dead: false, cls: 'talon', taken: 0, by: null, hit(d, pt, ex) { this.taken += d; this.by = ex.source || null; } });
const me = ship('me', 'A', V(0, 0, 0)), foe = ship('foe', 'B', V(5000, 0, 0)), pal = ship('pal', 'A', V(5000, 50, 0)), events = [];
const ctx = { solids: createSolids([]), ship: { position: me.position }, player: me, shipClass: 'talon', fighters: { all: [foe, pal] }, elapsed: 0, game: { state: 'playing' }, explosions: { spawn() {} }, entities: { emit: (n, e) => events.push([n, e]) } };
CONFIG.station.kind = 'none';
Object.assign(CONFIG.shapes.tunnels, { count: 6 }); CONFIG.gates.count = 6; CONFIG.mines.fields = 3;
const scene = new THREE.Scene(), pr = ctx.solids.providers;
const shapes = createShapes(scene, ctx); pr.push(shapes.solid);
const gates = createGates(scene, ctx); pr.push(gates.solid);
const mines = createMines(scene, ctx); pr.push(mines.solid);

// --- tunnels: open all the way through for a fighter, solid walls ---
const tunnels = shapes.solid.list.filter((r) => r.kind === 'tunnel');
ok('tunnels were placed', tunnels.length >= 4);
let open = true, walls = true;
for (const r of tunnels) {
  const at = (x, y, z) => V(x, y, z).multiplyScalar(r.scale).applyQuaternion(r.quat).add(r.pos), bend = (z) => 0.55 * (1 - (z / 2.7) ** 2);
  for (let z = -3.4; z <= 3.4; z += 0.05) if (shapes.solid.contact(at(Math.abs(z) < 2.7 ? bend(z) : 0, 0, z), 6, out)) open = false;
  for (let k = 0; k < 60; k++) { const a = Math.random() * 6.28, z = (Math.random() - 0.5) * 4.8; if (shapes.solid.segmentHit(at(bend(z), 0, z), at(bend(z) + Math.cos(a) * 3, Math.sin(a) * 3, z), null) < 0) walls = false; }
}
ok('a fighter fits right through every tunnel', open);
ok('no shot gets through a tunnel wall', walls);
let apart = true;
for (const a of shapes.solid.list) for (const b of shapes.solid.list) if (a !== b) for (let i = 0; i < a.world.length; i += 3) for (let j = 0; j < b.world.length; j += 3) if (a.world[i].clone().add(a.pos).distanceTo(b.world[j].clone().add(b.pos)) < a.radii[i] + b.radii[j] + 20) apart = false;
ok('shapes keep apart from each other', apart);

// --- gates ---
const g = gates.list[0], A = g.pos.clone().addScaledVector(g.normal, 40), B = g.pos.clone().addScaledVector(g.normal, -40);
const beat = (x) => { ctx.elapsed = x * 0.6 + 1e-4; gates.update(0.016, ctx); };
beat(0); ok('gate 0 is live at first', g.live); ok('a live curtain stops lasers', ctx.solids.segmentHit(A, B, null) > 0);
ok('half the gates are open when the others are live', gates.list.filter((x) => x.live).length === Math.ceil(gates.list.length / 2));
me.position.copy(A); beat(1); me.position.copy(B); beat(1.1);
ok('flying through a live curtain hurts, once', me.taken === CONFIG.gates.damage);
beat(CONFIG.gates.onBeats + 1); ok('then it opens', !g.live); ok('lasers pass an open gate', ctx.solids.segmentHit(A, B, null) < 0);
me.taken = 0; me.position.copy(A); beat(CONFIG.gates.onBeats + 1.2); ok('flying through an open gate is free', me.taken === 0);
ctx.solids.focus(g.pos, 100); ok('the AI look-ahead always sees it shut', ctx.solids.segmentHit(A, B, null) > 0); ctx.solids.unfocus();
me.position.set(0, 0, 0); gates.update(0.016, ctx); ok('a respawn hop is not a crossing', me.taken === 0);

// --- mines ---
const step = (secs) => { for (let t = 0; t < secs; t += 1 / 60) mines.update(1 / 60, ctx); };
const M = CONFIG.mines, m0 = mines.list[0];
step(0.1); ok('mines sleep when nobody is near', mines.list.every((m) => m.fuse < 0 && m.gone <= 0));
me.position.copy(m0.pos).add(V(0, M.trigger - 5, 0)); step(0.1); ok('close by, a mine arms', m0.fuse > 0);
me.position.add(V(0, 400, 0)); step(M.fuse + 0.1); ok('it goes off, and misses a ship that kept going', m0.gone > 0 && me.taken === 0);
ok('a spent mine is no obstacle', mines.solid.radii()[0] === 0 && mines.solid.segmentHit(m0.pos.clone().add(V(0, 30, 0)), m0.pos.clone().add(V(0, -30, 0)), null) < 0);
me.position.set(0, 9000, 0); step(M.respawn + 1); ok('it comes back later', m0.gone <= 0 && m0.radius === M.radius);
foe.position.copy(m0.pos).add(V(0, 70, 0)); pal.position.copy(m0.pos).add(V(0, -70, 0));
ok('a bolt that stops on a mine sets it off', mines.shot(m0.pos.clone().add(V(0, M.radius, 0)), me));
ok('it hurts an enemy near it, credited to the shooter', foe.taken > 0 && foe.by === me); ok('and a team mate, with no credit', pal.taken > 0 && pal.by === null);
ok('a bolt elsewhere does nothing', !mines.shot(V(0, 5000, 0), me));
ctx.game.state = 'menu'; mines.update(0.016, ctx); ctx.game.state = 'playing'; mines.update(0.016, ctx); ok('a new match puts every mine back', mines.list.every((m) => m.gone <= 0));
process.exit(fails ? 1 : 0);
