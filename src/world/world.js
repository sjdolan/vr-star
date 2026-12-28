// ---------------------------------------------------------------------------
// world.js - builds the arena for the chosen map (src/maps.js) and can swap it for another one in place,
// from the lobby, without reloading the page (a reload would throw you out of VR).
//
//   world.steps(id)  the same in small steps (steps.js), out of sight until it is finished: loading.js. The old sun keeps shining on
//                    the cockpit until then. beforeSwap(group) = more steps just before the new world takes over.
//   world.load(id)   put the base CONFIG world values back, lay the map's values on top, throw the old world
//                    away and build the new one: sun + rocks (space.js), wrecks + station (hulks.js), debris,
//                    arches and the big body below you (planet.js: a planet, the ice giant or the neutron disk).
//   world.reseed(n)  the next load builds this place anew from seed n, the same on every machine (a duel); null = ordinary dice again.
//   ctx.asteroids / ctx.hulks / ctx.arches / ctx.planet are set again; ctx.solids keeps the same object
//   (its provider list is refilled), so everything that holds on to it keeps working.
//   ctx.station is the TUNNEL station only (the AI's tunnel runs); the drum station is just a big solid wreck.
//   ctx.arenaCentre: where the opposing teams gather at the start (the station, or a fixed point without one).
// Two entities: `entity` (rocks, wrecks, debris, arches: added early, where the old world was) and
// `planetEntity` (the planet's warnings and burn damage: added late, where the planet was).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { MAPS, WORLD_SECTIONS, deep } from '../maps.js';
import { createSpace } from './space.js';
import { hulkSteps } from './hulks.js';
import { drain } from '../steps.js';
import { seedRandom } from './random.js';
import { carrierSteps, carrierKey } from './carriers.js';
import { createDebris } from './debris.js';
import { createArches } from './arches.js';
import { createShapes } from './shapes.js';
import { createMines } from './mines.js';
import { createGates } from './gates.js';
import { createPlanet } from './planet.js';
import { surfaceSteps } from './surfaces.js';
import { createSolids } from './solids.js';
import { stationCentre } from './keepout.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
// Copy values into a CONFIG section in place, its inner groups too (modules keep references to all of them);
// whatever the last map added goes. Groups are copied, never shared with MAPS: the next map's lay() would change them there.
function lay(to, from) { for (const k of Object.keys(to)) if (!(k in from)) delete to[k]; for (const [k, v] of Object.entries(from)) { if (v && typeof v === 'object' && !Array.isArray(v) && to[k] && typeof to[k] === 'object' && !Array.isArray(to[k])) lay(to[k], v); else to[k] = v && typeof v === 'object' ? clone(v) : v; } }

export function createWorld(scene, ctx) {
  const base = {};
  for (const k of WORLD_SECTIONS) base[k] = clone(CONFIG[k]);   // the original values (the "orbit" map)
  ctx.solids = createSolids([]);
  let group = null, parts = [], planetSys = null, current = null, seed = null;

  function applyConfig(id) {
    for (const k of WORLD_SECTIONS) {   // in place: modules keep references to these objects
      const sec = CONFIG[k];
      lay(sec, deep(base[k], (MAPS[id].config || {})[k]));
    }
    stationCentre.set(...CONFIG.station.position);
  }

  function dispose() {
    if (planetSys) planetSys.dispose();
    if (!group) return;
    scene.remove(group);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture && !u.value.userData.shared) u.value.dispose();
        if (m.map && !m.map.userData.shared) m.map.dispose();
        m.dispose();
      }
      if (o.dispose && o.isInstancedMesh) o.dispose();
    });
    group = null;
  }

  const load = (id) => drain(steps(id));
  function* steps(id, beforeSwap = null) {
    if (!MAPS[id]) id = 'orbit';
    const old = new THREE.Group(); if (group) group.traverse((o) => { if (o.isLight) old.add(o.clone()); });
    scene.add(old);
    dispose(); current = null; parts = []; planetSys = null;
    applyConfig(id);
    group = new THREE.Group();
    group.name = 'world:' + id;
    group.visible = false; scene.add(group);
    if (seed !== null) seedRandom(seed);
    const space = createSpace(group), hulks = yield* hulkSteps(group); yield;
    const carriers = CONFIG.world.carriers ? yield* carrierSteps(group, ctx) : null; yield;
    const debris = createDebris(group); yield;
    const arches = createArches(group); yield;
    ctx.asteroids = space.asteroids;
    ctx.hulks = hulks.solid;
    ctx.arches = arches;
    ctx.carriers = carriers;   // null, or { list, solid }
    ctx.station = CONFIG.station.kind === 'tunnels' ? hulks.solid.hulks[0] : null;
    ctx.arenaCentre = CONFIG.station.kind === 'none' ? new THREE.Vector3(...CONFIG.world.arenaCentre) : stationCentre;
    const pr = ctx.solids.providers;
    pr.length = 0; pr.push(space.asteroids, arches, debris.field, hulks.solid);
    if (carriers) pr.push(carriers.solid);
    // The newer obstacles look for clear spots among everything that is already there, so they go last (mines last of all).
    const shapes = createShapes(group, ctx); if (shapes.solid.list.length) pr.push(shapes.solid);
    yield;
    const gates = createGates(group, ctx); if (gates.solid.list.length) pr.push(gates.solid);
    yield;
    const mines = createMines(group, ctx); if (mines.solid.list.length) pr.push(mines.solid);
    yield;
    seedRandom(null);
    ctx.shapes = shapes; ctx.gates = gates; ctx.mines = mines;
    parts = [space, hulks, debris, arches, shapes, gates, mines];
    if (beforeSwap && CONFIG.planet.enabled) { if (!['disk', 'mega'].includes(CONFIG.planet.kind)) yield* surfaceSteps(CONFIG.planet.palette); yield* surfaceSteps('detail'); }
    planetSys = createPlanet(group, ctx);
    if (beforeSwap) { yield; yield* beforeSwap(group); }
    scene.remove(old); group.visible = true;
    current = id;
    ctx.map = id;
  }

  return {
    load, steps,
    get group() { return group; },
    get current() { return ctx.carriers && ctx.carriers.key !== carrierKey(ctx) ? null : current; },   // (null: the teams have changed sides, so other carriers are wanted)
    reseed(n) { seed = n; if (n !== null) current = null; },
    entity: { update(dt, c) { for (const p of parts) p.update(dt, c); } },
    planetEntity: { update(dt, c) { if (planetSys) planetSys.update(dt, c); } },
  };
}
