// ---------------------------------------------------------------------------
// carriers.js - puts the two carriers of the carrier battle in the arena, one for each team. What they look like, and the way through
// them: carrierModels.js. So far they stand still side by side (no shields, guns, stock or phases yet).
//
//   ctx.carriers = { list, solid, key }   list = [{ center, quat, invQuat, parts, boundR, samples, mesh, faction, bays, tunnel }], team 1's first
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
    const { root, parts, bays, tunnel } = yield* carrierModel(sides[i], CONFIG.lobby.teamColors[i]); yield;
    const shape = hulkShape({ parts }, 1), quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), C.yawDeg[i] * Math.PI / 180);
    root.position.set(...at); root.quaternion.copy(quat); scene.add(root);
    list.push({ center: root.position.clone(), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh: root, faction: sides[i], bays, tunnel });
    yield;
  }
  return { list, solid: boxSolid(list, NO_REPEAT), key: sides.join() };
}
