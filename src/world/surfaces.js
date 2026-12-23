// ---------------------------------------------------------------------------
// surfaces.js - the painted surfaces of the planets, as textures. Each is painted once (planetPaint.js, up to seconds of work) and kept.
//   prepaint()          from the start of the game: all of them, one by one, on another core, so they are usually ready long before you get there
//   surfaceSteps(key)   a job (../steps.js) that ends when this one is there, without holding up the picture: loading.js
//   surface(key)        the texture; painted here and now if need be (start-up, test scripts)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { drain } from '../steps.js';
import { PAINT } from './planetPaint.js';
import PaintWorker from './planetPaintWorker.js?worker&inline';

const [W, H] = CONFIG.planet.textureSize, DETAIL = 512;
const sizeOf = (key) => (key === 'detail' ? [DETAIL, DETAIL] : [W, H]);
const known = (key) => (PAINT[key] ? key : 'earth');
const done = {};
let worker = null, broken = false, busy = null, queue = [];

function keep(key, data) {
  if (done[key]) return done[key];
  const detail = key === 'detail', t = done[key] = new THREE.DataTexture(data, ...sizeOf(key), THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; if (detail) t.wrapT = THREE.RepeatWrapping; else t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = detail ? 4 : 8; t.needsUpdate = true; t.userData.shared = true;   // (shared: world.js does not throw it away with the map)
  return t;
}
function next() {
  if (busy || broken) return;
  queue = queue.filter((k) => !done[k]);
  if (!(busy = queue.shift() || null)) { if (worker) worker.terminate(); worker = null; return; }
  try {
    if (!worker) {
      worker = new PaintWorker();
      worker.onmessage = (e) => { keep(e.data.key, e.data.data); busy = null; next(); };
      worker.onerror = (e) => { console.warn('planet painter failed, painting on the main thread', e.message || e); broken = true; busy = null; worker.terminate(); worker = null; };
    }
    const [w, h] = sizeOf(busy); worker.postMessage({ key: busy, w, h });
  } catch (e) { console.warn('no planet painter', e); broken = true; busy = null; }
}
export function prepaint() { queue.push(...Object.keys(PAINT)); next(); }
export const surface = (key) => done[known(key)] || keep(known(key), drain(PAINT[known(key)](...sizeOf(known(key)))));
export function* surfaceSteps(key) {
  key = known(key);
  if (!done[key] && busy !== key) { queue = [key, ...queue.filter((k) => k !== key)]; next(); }   // (next in line)
  while (!done[key] && !broken) yield 'wait';
  if (!done[key]) keep(key, yield* PAINT[key](...sizeOf(key)));
}
