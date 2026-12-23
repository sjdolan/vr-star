// ---------------------------------------------------------------------------
// world.js - builds the arena for the chosen map (src/maps.js) and can swap it for another one in place,
// from the lobby, without reloading the page (a reload would throw you out of VR).
//
//   world.load(id)   put the base CONFIG world values back, lay the map's values on top, throw the old world
//                    away and build the new one: sun + rocks (space.js), wrecks + station (hulks.js), debris,
//                    arches and the big body below you (planet.js: a planet, the ice giant or the neutron disk).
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
import { createHulks } from './hulks.js';
import { createDebris } from './debris.js';
import { createArches } from './arches.js';
import { createShapes } from './shapes.js';
import { createMines } from './mines.js';
import { createGates } from './gates.js';
import { createPlanet } from './planet.js';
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
  let group = null, parts = [], planetSys = null, current = null;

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

  function load(id) {
    if (!MAPS[id]) id = 'orbit';
    dispose();
    applyConfig(id);
    group = new THREE.Group();
    group.name = 'world:' + id;
    scene.add(group);
    const space = createSpace(group), hulks = createHulks(group), debris = createDebris(group), arches = createArches(group);
    ctx.asteroids = space.asteroids;
    ctx.hulks = hulks.solid;
    ctx.arches = arches;
    ctx.station = CONFIG.station.kind === 'tunnels' ? hulks.solid.hulks[0] : null;
    ctx.arenaCentre = CONFIG.station.kind === 'none' ? new THREE.Vector3(...CONFIG.world.arenaCentre) : stationCentre;
    const pr = ctx.solids.providers;
    pr.length = 0; pr.push(space.asteroids, arches, debris.field, hulks.solid);
    // The newer obstacles look for clear spots among everything that is already there, so they go last (mines last of all).
    const shapes = createShapes(group, ctx); if (shapes.solid.list.length) pr.push(shapes.solid);
    const gates = createGates(group, ctx); if (gates.solid.list.length) pr.push(gates.solid);
    const mines = createMines(group, ctx); if (mines.solid.list.length) pr.push(mines.solid);
    ctx.shapes = shapes; ctx.gates = gates; ctx.mines = mines;
    parts = [space, hulks, debris, arches, shapes, gates, mines];
    planetSys = createPlanet(group, ctx);
    current = id;
    ctx.map = id;
  }

  return {
    load,
    get current() { return current; },
    entity: { update(dt, c) { for (const p of parts) p.update(dt, c); } },
    planetEntity: { update(dt, c) { if (planetSys) planetSys.update(dt, c); } },
  };
}
