// ---------------------------------------------------------------------------
// shipLod.js - far-away ships drawn as ONE simplified piece instead of 10-30.
//
// A ship model is made of several meshes (one per material: hull, dark, glow, fire, accent, turrets, bridge...), each one
// a separate draw call - and in VR every call is made twice, once per eye, plus one more per ink outline. In a fleet battle
// that was the biggest swing in the frame rate on the Quest. Most ships in a fight are far away, a few dozen pixels big, where
// the parts can't be told apart anyway, so beyond a distance (set by the ship's size, CONFIG.lod) the detailed parts are hidden
// and a merged copy is shown: the lit parts as one mesh (each part's colour baked into the vertices, so the ink style still
// shades and outlines it) and the glowing parts as a second, unlit one. Turrets are frozen in their rest pose in the copy.
//
//   const lod = createShipLod(model, radius)   model = { root, body } from a ship builder (the copy goes into body, so it banks)
//   lod.update(cameraPos)                      a few times a second: picks detail or copy (with a margin, so it does not flicker)
//   lod.far                                    true while the copy is shown
//   lod.syncEmissive(color)                    mirror the hull's hit flash onto the copy
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _c = new THREE.Color(), _p = new THREE.Vector3();
const lum = (c) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;

// Is this object (and every parent up to `stop`) visible?
function shown(o, stop) { for (let x = o; x && x !== stop; x = x.parent) if (!x.visible) return false; return true; }

function bake(geo, matrix, color, painted) {   // painted: the part has its own colour in every corner
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  const own = painted && g.attributes.color;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r * (own ? own.getX(i) : 1); col[i * 3 + 1] = color.g * (own ? own.getY(i) : 1); col[i * 3 + 2] = color.b * (own ? own.getZ(i) : 1); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.morphAttributes = {}; g.clearGroups();
  return g;
}

export function createShipLod(model, radius) {
  const L = CONFIG.lod;
  const body = model.body || model.root;
  model.root.updateMatrixWorld(true);
  _inv.copy(body.matrixWorld).invert();
  const lit = [], glow = []; let paintGlow = false;
  body.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || (o.userData && o.userData.inkOutline) || !shown(o, body)) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat || mat.isShaderMaterial || mat.transparent || !mat.color) return;   // (glass, flames, glows that fade: left out of the far copy)
    _m.multiplyMatrices(_inv, o.matrixWorld);
    const unlit = mat.isMeshBasicMaterial || (mat.emissive && lum(mat.emissive) * (mat.emissiveIntensity ?? 1) > lum(mat.color) * 0.8);
    _c.copy(unlit && !mat.isMeshBasicMaterial ? mat.emissive : mat.color);
    if (!unlit && mat.map) _c.multiplyScalar(L.mapShade);   // (the metal texture darkens the colour on average)
    if (!unlit && mat.userData.paintGlow) paintGlow = true;
    (unlit ? glow : lit).push(bake(o.geometry, _m, _c, mat.vertexColors));
  });
  const far = new THREE.Group(); far.name = 'shipLod'; far.visible = false;
  let litMat = null;
  if (lit.length) {
    litMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x000000 }); litMat.userData.paintGlow = paintGlow;
    const mesh = new THREE.Mesh(mergeGeometries(lit), litMat); mesh.name = 'shipLodLit'; far.add(mesh);
  }
  if (glow.length) {
    const mesh = new THREE.Mesh(mergeGeometries(glow), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
    mesh.name = 'shipLodGlow'; mesh.userData.inkNoOutline = true; far.add(mesh);
  }
  lit.forEach((g) => g.dispose()); glow.forEach((g) => g.dispose());
  // The detailed parts move into their own group, so they can be hidden in one go without touching their own visibility.
  const detail = new THREE.Group(); detail.name = 'shipDetail';
  for (const ch of [...body.children]) detail.add(ch);
  body.add(detail, far); body.userData.shipRadius = radius;   // (the ink style's dots: one size for all the parts)

  const nearD = radius * L.switchFactor, farD = nearD * (1 + L.margin);
  const api = {
    far: false,
    update(camPos) {
      if (!L.enabled) { if (api.far) { api.far = false; far.visible = false; detail.visible = true; } return; }
      model.root.getWorldPosition(_p);
      const d = _p.distanceTo(camPos);
      const want = api.far ? d > nearD : d > farD;
      if (want !== api.far) { api.far = want; far.visible = want; detail.visible = !want; }
    },
    syncEmissive(color) { if (litMat && api.far) litMat.emissive.copy(color); },
    detail, copy: far,
  };
  return api;
}
