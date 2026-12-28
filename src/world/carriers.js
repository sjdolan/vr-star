// ---------------------------------------------------------------------------
// carriers.js - puts the two carriers of the carrier battle in the arena, one for each team. What they look like, and the way through
// them: carrierModels.js. The battle itself (stock, big guns, phases): carrierBattle.js.
//
//   ctx.carriers = { list, solid, key }   list = [{ center, quat, invQuat, parts, boundR, samples, mesh, faction, bays, guns, tunnel, setGun }], team 1's first
//   ctx.carriers.moveTo(k)   0 = where the battle starts (C.from), 1 = where they end up side by side (C.at)
//   list[i].setGun(n, on)    big gun n loses its barrels (looks and collision), or gets them back
//   carrierKey()   which two are wanted now: ctx.sides = [faction, faction] (the lobby: the first pilot of each team, launchScreen.js),
//                  or CONFIG.world.carriers.factions. world.js builds the arena again when it no longer matches.
// Where they lie: CONFIG.world.carriers (src/maps.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { boxSolid, hulkShape } from './hulks.js';
import { carrierModel } from './carrierModels.js';

const NO_REPEAT = 1e7;   // the period of the "repeating" field: so long that there is only ever one

export const carrierSides = (ctx) => (CONFIG.world.carriers ? CONFIG.world.carriers.factions : []).map((f, i) => (ctx.sides && ctx.sides[i]) || f);
export const carrierKey = (ctx) => carrierSides(ctx).join();

export function* carrierSteps(scene, ctx) {
  const C = CONFIG.world.carriers, sides = carrierSides(ctx), list = [];
  for (const [i, at] of C.at.entries()) {
    const { root, parts, bays, guns, tunnel } = yield* carrierModel(sides[i], CONFIG.lobby.teamColors[i]); yield;
    const shape = hulkShape({ parts }, 1), quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), C.yawDeg[i] * Math.PI / 180);
    root.position.set(...(C.from || C.at)[i]); root.quaternion.copy(quat); scene.add(root);
    const h = { center: root.position.clone(), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh: root, faction: sides[i], bays, guns, tunnel };
    h.setGun = gunSwitch(h); list.push(h);
    yield;
  }
  const solid = boxSolid(list, NO_REPEAT); solid.dynamic = true;   // (they move: the AI's avoid worker gets their places every frame)
  const from = (C.from || C.at).map((p) => new THREE.Vector3(...p)), to = C.at.map((p) => new THREE.Vector3(...p));
  const moveTo = (k) => list.forEach((h, i) => { h.center.lerpVectors(from[i], to[i], k); h.mesh.position.copy(h.center); });
  return { list, solid, moveTo, key: sides.join() };
}

// The barrels of a big gun are part of the hull's one mesh: folded into the turret when it is shot to pieces.
function gunSwitch(h) {
  const all = h.parts, off = new Set(), kept = new Map();   // kept: position attribute -> its numbers as built
  const inBarrels = (g, x, y, z) => x > g.x + 64 * g.k && x < g.x + 210 * g.k && Math.abs(y - g.y) < 14 * g.k && Math.abs(z - g.z) < 30 * g.k;
  return (n, on) => {
    if (on) off.delete(n); else off.add(n);
    const guns = [...off].map((i) => h.guns[i]);
    h.parts = guns.length ? all.filter((p) => !guns.some((g) => inBarrels(g, p.c.x, p.c.y, p.c.z))) : all;
    h.mesh.traverse((o) => {
      const at = o.geometry && o.geometry.attributes.position; if (!at || at.isInterleavedBufferAttribute) return;
      if (!kept.has(at)) kept.set(at, at.array.slice());
      const was = kept.get(at), a = at.array; a.set(was);
      for (let i = 0; i < a.length; i += 3) for (const g of guns) if (inBarrels(g, a[i], a[i + 1], a[i + 2])) { a[i] = g.x + 60 * g.k; a[i + 1] = g.y; a[i + 2] = g.z; break; }
      at.needsUpdate = true;
    });
  };
}
