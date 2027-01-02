// ---------------------------------------------------------------------------
// deckModel.js - the flight deck of the Loop Station, the Collective's carrier: the hangar the game starts in (deck/flightDeck.js).
//
//   const D = buildDeck()   { root, ships: [{ cls, root, x, spare }], chairs: { ring, balcony, step }, lamps, update(dt, pulse, launching) }
// With your eyes at (0, 0, 0) you sit on the deck at the end of the runway, looking down the runway (-z) to the open end and the stars. Sizes in metres, CONFIG.deck.room.
// Everything that never moves is four meshes: one painted (lit, in the ink look), the floor, one that shines, and the signs. The small parts are in deckDetail.js, the paint
// in deckTextures.js: both made to be looked at from close by, which the arena's are not. The ships are the game's own models, at the size their
// cockpits have round you (ship/collectiveCockpit.js), each on its stand, with a dark patch under it in place of a shadow.
// Light: one sun and one sky light, as in the arena, so the ships and cockpits need no shaders of their own here.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { projectUV } from '../ship/textures.js';
import { buildShipModel } from '../enemies/buildShip.js';
import { SHIPS } from '../ship/collectiveCockpit.js';
import { plateTexture, floorTexture, signTexture, SIGNS, SIGN_TALL } from './deckTextures.js';
import { crate, tank, trolley, leg, roomDetail, shipDetail } from './deckDetail.js';
import { SUNSET, sunset } from '../enemies/collectiveModels.js';

const PI = Math.PI, HULL = 0x8f82e6, DEEP = 0x5a4db4, DARK = 0x2c2963, FLOOR = 0x6f6a8c, WALL = 0x56619c, CREAM = 0xd8d2f0, CYAN = 0x35e0ff, PINK = 0xff3f8e, AMBER = 0xffc72e;
const TILE = 5, FLOOR_TILE = 6;   // metres from one repeat of the paint to the next
const TONES = { talon: 0x8f82e6, kestrel: 0xc4ccf2, bassdrop: 0x6557c4, corvette: 0x8f82e6 };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const C = (c) => (c.isColor ? c : new THREE.Color(c));

// parts in one geometry, painted by their corners
function paintBox() {
  const list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return {
    add(colour, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, c = new Float32Array(n * 3), cc = C(colour);
      for (let i = 0; i < n; i++) cc.toArray(c, i * 3);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      list.push(g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1))));
    },
    build: () => mergeGeometries(list),
    // in pieces along the hangar, each with the stretch it covers: [z0, z1, geometry]. What runs through all of it is a piece of its own.
    split(length) {
      const of = new Map();
      for (const g of list) { g.computeBoundingBox(); const { min, max } = g.boundingBox, k = max.z - min.z > length ? 'all' : Math.floor((min.z + max.z) / 2 / length); if (!of.has(k)) of.set(k, []); of.get(k).push(g); }
      return [...of].map(([k, gs]) => [k === 'all' ? -Infinity : k * length, k === 'all' ? Infinity : (k + 1) * length, mergeGeometries(gs)]);
    },
  };
}

export function buildDeck() {
  const R = CONFIG.deck.room, { half: X, floor: F, roof: T, back: Z0, mouth: Z1 } = R, H = T - F, L = Z0 - Z1, midZ = (Z0 + Z1) / 2, midY = (F + T) / 2;
  const root = new THREE.Group(); root.name = 'flightDeck';
  const hull = paintBox(), lit = paintBox(), ground = paintBox(), tiny = paintBox(), walls = paintBox(), A = hull.add, N = lit.add;
  // a sign, `w` m wide: a flat picture from the sheet, a centimetre off what it is on
  const posters = [], sign = (name, w, x, y, z, rx = 0, ry = 0) => {
    const g = new THREE.PlaneGeometry(w, w * SIGN_TALL), [u, v, uw, vh] = SIGNS[name], uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * uw, v + uv.getY(i) * vh);
    posters.push(g.translate(0, 0, 0.012).rotateX(rx).rotateY(ry).translate(x, y, z));
  }, kit = { A, a: tiny.add, N, sign };

  // ---- the room: floor, walls, roof, back wall ----
  ground.add(FLOOR, box(2 * X, 2, L), 0, F - 1, midZ);
  A(DARK, box(2 * X + 8, 2, L), 0, T + 1, midZ);
  for (const s of [-1, 1]) walls.add(WALL, box(4, H + 4, L), s * (X + 2), midY, midZ);
  walls.add(WALL, box(2 * X + 8, H + 4, 4), 0, midY, Z0 + 2);
  // ribs: a frame every 24 m, leaning in at the top, with a strip of light inside each
  const ribs = []; for (let z = Z0 - 14; z > Z1 + 10; z -= 24) ribs.push(z);
  ribs.forEach((z, i) => {
    for (const s of [-1, 1]) {
      A(HULL, box(3, H - 8, 4), s * (X - 1.5), midY - 4, z);
      A(HULL, box(3, 15, 4), s * (X - 5.6), T - 5, z, 0, 0, s * PI / 4);
      N(sunset(i / ribs.length), box(0.5, H - 12, 1), s * (X - 3.1), midY - 4, z);
    }
    A(HULL, box(2 * X - 18, 3, 4), 0, T - 1.4, z);
    N(CREAM, box(26, 0.4, 1.4), 0, T - 3.1, z); for (const s of [-1, 1]) N(CREAM, box(10, 0.4, 1.4), s * 27, T - 3.1, z);
  });
  // walls: a walkway with a rail, pipes, and panels between the ribs
  for (const s of [-1, 1]) {
    A(DARK, box(4, 0.5, L - 10), s * (X - 3.5), F + 10.95, midZ); ground.add(0x4b4784, box(3.96, 0.1, L - 10.1), s * (X - 3.5), F + 11.25, midZ); A(AMBER, new THREE.CylinderGeometry(0.06, 0.06, L - 10, 10).rotateX(PI / 2), s * (X - 5.5), F + 12.2, midZ);
    for (let z = Z0 - 5; z > Z1 + 8; z -= 6) A(DARK, box(0.1, 0.9, 0.1), s * (X - 5.5), F + 11.75, z);
    for (const [y, r] of [[T - 11, 0.7], [T - 13, 0.45]]) A(CREAM, new THREE.CylinderGeometry(r, r, L - 8, 16).rotateX(PI / 2), s * (X - 1.2), y, midZ);
    ribs.forEach((z, i) => {
      A(i % 2 ? 0xc9c2de : HULL, box(0.8, 8, 15), s * (X - 0.2), F + 5, z - 12); N(i % 2 ? CYAN : PINK, box(0.3, 0.5, 13), s * (X - 0.7), F + 9.6, z - 12);
      for (let k = -1; k <= 1; k++) N(AMBER, box(0.3, 1.6, 2.4), s * (X - 0.3), F + 15.5, z - 12 + k * 4);   // (lit windows over the walkway)
    });
  }
  // the back wall: a control room behind glass, over a big door
  A(DARK, box(34, 15, 1.5), 0, F + 7.5, Z0 - 0.4); for (let k = 0; k < 5; k++) A(k % 2 ? DEEP : HULL, box(32, 2.5, 1), 0, F + 1.6 + k * 2.8, Z0 - 1.2);
  A(HULL, box(46, 9, 5), 0, F + 22, Z0 - 2); N(CYAN, box(42, 4.5, 0.4), 0, F + 22.4, Z0 - 4.7); for (let k = -4; k <= 4; k++) A(HULL, box(0.5, 5, 0.6), k * 4.7, F + 22.4, Z0 - 4.9);

  // ---- the runway: sunset edges, arrows of light, and the numbers of the stands ----
  const W = R.lane;
  ground.add(0x3a3670, box(2 * W, 0.16, L - 4), 0, F + 0.04, midZ);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) N(SUNSET[k], box(0.45, 0.1, L - 8), s * (W + 0.5 + k * 0.9), F + 0.1, midZ);
  // the edge of the deck, and the frame round the open end
  for (const s of [-1, 1]) { A(HULL, box(7, H + 16, 9), s * (X + 1), midY, Z1 + 2); N(CYAN, box(0.8, H, 0.8), s * (X - 2.9), midY, Z1 - 2.6); for (let k = 0; k < 9; k++) A(k % 2 ? DARK : AMBER, box(0.3, H / 9, 4), s * (X - 2.6), F + (k + 0.5) * H / 9, Z1 + 3); }
  A(HULL, box(2 * X + 16, 7, 9), 0, T + 2.5, Z1 + 2); A(HULL, box(2 * X + 16, 7, 9), 0, F - 3.6, Z1 + 2);
  N(CYAN, box(2 * X - 6, 0.8, 0.8), 0, T - 1.4, Z1 - 2.6); N(PINK, box(2 * X - 6, 0.5, 0.8), 0, F + 0.2, Z1 - 2.2);

  // ---- the ship outside: what you see when you look back on your way out ----
  for (const s of [-1, 1]) {
    A(HULL, box(70, H + 40, L + 30), s * (X + 41), midY - 2, midZ + 18); A(DEEP, box(40, H + 10, L), s * (X + 94), midY - 4, midZ + 34);
    for (let k = 0; k < 3; k++) { N(SUNSET[k], box(66, 1.6, 0.6), s * (X + 41), midY + 14 - k * 4, Z1 + 2.7); N(AMBER, box(1.4, 2.4, 0.6), s * (X + 20 + k * 16), midY - 8, Z1 + 2.7); N(AMBER, box(1.4, 2.4, 0.6), s * (X + 28 + k * 16), midY - 14, Z1 + 2.7); }
    N(CYAN, box(2, H + 30, 0.6), s * (X + 75), midY - 2, Z1 + 2.7);
  }
  A(DEEP, box(2 * X + 150, 24, L + 20), 0, T + 18, midZ + 20); A(DARK, box(2 * X + 130, 26, L + 20), 0, F - 21, midZ + 20);
  A(HULL, box(60, 26, 70), 0, T + 42, Z1 + 90); N(AMBER, box(52, 3, 0.6), 0, T + 46, Z1 + 54.6); N(PINK, box(52, 1, 0.6), 0, T + 40, Z1 + 54.6);
  const loop = new THREE.Shape(); loop.absarc(0, 0, 190, 0, PI * 2); const hole = new THREE.Path(); hole.absarc(0, 0, 160, 0, PI * 2, true); loop.holes.push(hole);
  A(HULL, new THREE.ExtrudeGeometry(loop, { depth: 44, bevelEnabled: false, curveSegments: 40 }), 0, midY, Z0 - 60);
  SUNSET.slice(0, 3).forEach((c, k) => N(c, new THREE.RingGeometry(165 + k * 8, 169 + k * 8, 64), 0, midY, Z0 - 60.5, 0, PI));

  // ---- clutter: crates, fuel tanks, a tug ----
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, z, n] of [[-44, -6, 4], [43, -2, 3], [-43, -78, 6], [-38, -96, 4], [44, -112, 6], [-44, -130, 5], [40, -140, 4]]) {
    for (let i = 0; i < n; i++) { const w = 2 + rnd() * 1.4, col = [CREAM, DEEP, PINK, AMBER][Math.floor(rnd() * 4)]; const q = (rnd() - 0.5) * 2; crate(kit, col, w, x + (i % 3 - 1) * 3.4, F + (i >= 3 ? 2.72 : 0), z + q, rnd() * 0.5, i); }
  }
  for (const [x, z] of [[-45, -52], [45, -88]]) for (const k of [0, 1]) tank(kit, x - Math.sign(x) * k * 4.2, F, z, -Math.sign(x));
  for (const [x, z, t, c] of [[-12.5, -13, 0.4, PINK], [13.6, -14, -0.7, CYAN], [-25.5, -6, 1.9, AMBER], [21, -34, 0.2, PINK]]) trolley(kit, x, F, z, t, c);
  roomDetail(kit, { X, F, T, Z0, Z1, ribs, lane: R.lane });

  // ---- the ships on their stands ----
  const ships = [], shade = [], small = plateTexture().clone(); small.repeat.setScalar(0.5);   // (a fighter's panels are laid out for a picture half as wide)
  const hullMat = new THREE.MeshLambertMaterial({ map: plateTexture(), vertexColors: true, emissive: 0x3a3a3a }); hullMat.userData.paintGlow = true;
  for (const s of CONFIG.deck.ships) {
    const m = buildShipModel(s.cls, { ally: true, color: 0x35e0ff }).root, k = (SHIPS[s.cls] || {}).scale || 1, g = new THREE.Group();
    m.scale.setScalar(k); m.updateMatrixWorld(true); const more = shipDetail(m, rnd, TONES[s.cls] || HULL);
    m.traverse((o) => { if (o.isMesh && o.material.isMeshLambertMaterial) o.material.map = s.cls === 'corvette' ? plateTexture() : small; }); const b = new THREE.Box3().setFromObject(m), w = b.max.x - b.min.x, d = b.max.z - b.min.z, up = F + s.legs - b.min.y;
    m.position.set(0, up, 0); g.add(m); g.position.set(s.x, 0, s.z); g.rotation.y = s.turn * PI / 180; g.name = 'parked:' + s.cls; root.add(g);
    const put = (fn, colour, geo, x, y, z) => { const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y); fn(colour, geo, s.x + v.x, y, s.z + v.z, 0, g.rotation.y); };
    // three legs, up into the belly, and the lines of the stand
    const legs = paintBox(); for (const [colour, geo] of more) legs.add(colour, geo.scale(k, k, k), 0, up, 0);
    for (const [lx, lz] of s.feet) { const h = s.legs + s.reach; leg({ A: legs.add }, lx, F, lz, h, s.leg); }
    const lg = legs.build(); projectUV(lg, TILE); g.add(new THREE.Mesh(lg, hullMat));   // (they go when the ship goes)
    const pw = w / 2 + 1.5, pd = d / 2 + 1.5;
    for (const q of [-1, 1]) { put(N, AMBER, box(w * 0.3, 0.08, 0.3), q * (pw - w * 0.15), F + 0.06, pd); put(N, AMBER, box(w * 0.3, 0.08, 0.3), q * (pw - w * 0.15), F + 0.06, -pd); for (const e of [-1, 1]) put(N, AMBER, box(0.3, 0.08, d * 0.25), q * pw, F + 0.06, e * (pd - d * 0.125)); }
    const sh = new THREE.CircleGeometry(1, 24).rotateX(-PI / 2).scale(w * 0.46, 1, d * 0.46); sh.rotateY(g.rotation.y); sh.translate(s.x, F + 0.03, s.z); shade.push(sh);
    const span = new THREE.Box3().setFromObject(g, true); ships.push({ cls: s.cls, root: g, x: s.x, spare: Math.max(0, X - 1 - Math.max(-span.min.x, span.max.x)) });   // (spare: how far it can move out towards its wall)
  }

  // ---- as meshes ----
  const sized = (b, size) => projectUV(b.build(), size), stretches = hull.split(64);
  const far = new THREE.Mesh(sized(walls, 2 * TILE), hullMat); far.name = 'deckWalls'; root.add(far);
  const bits = new THREE.Mesh(sized(tiny, TILE), hullMat); bits.name = 'deckBits'; bits.userData.inkNoOutline = true;
  const hulls = stretches.map(([from, to, g]) => { const m = new THREE.Mesh(projectUV(g, TILE), hullMat); m.name = 'deckHull'; m.userData.stretch = [from, to]; return m; });
  const fg = sized(ground, FLOOR_TILE); const floorMat = hullMat.clone(); floorMat.map = floorTexture(); floorMat.userData.paintGlow = true;
  const deck = new THREE.Mesh(fg, floorMat); deck.name = 'deckFloor';
  const words = new THREE.Mesh(mergeGeometries(posters), new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, color: 0xd0cce0 })); words.name = 'deckSigns';
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  const lights = new THREE.Mesh(lit.build(), glowMat); lights.name = 'deckLights';
  const shadow = new THREE.Mesh(mergeGeometries(shade), new THREE.MeshBasicMaterial({ color: 0x0d0716, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  root.add(...hulls, bits, deck, shadow, lights, words);

  // the arrows down the middle of the runway: they run towards the open end when you launch
  const pace = [], aw = W * 0.5; for (let z = -24; z > Z1 + 8; z -= 9) for (const s of [-1, 1]) pace.push(box(aw, 0.1, 1).rotateY(s * 0.5).translate(s * aw * 0.42, F + 0.16, z));
  const run = pace.map((g, i) => { const n = g.attributes.position.count, v = new Float32Array(n).fill(Math.floor(i / 2)); g.setAttribute('row', new THREE.BufferAttribute(v, 1)); return g; });
  const arrowMat = new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false }), uRun = { value: 0 }, uOn = { value: 0 };
  arrowMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRun, uOn });
    sh.vertexShader = 'attribute float row;\nvarying float vRow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRow = row;');
    sh.fragmentShader = 'uniform float uRun;\nuniform float uOn;\nvarying float vRow;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat lamp = step( 0.55, fract( ( uRun - vRow ) / 5.0 ) );\ndiffuseColor.rgb *= mix( 0.28, 0.25 + 0.9 * lamp, uOn );');
  };
  const arrows = new THREE.Mesh(mergeGeometries(run), arrowMat); arrows.name = 'deckArrows'; root.add(arrows);

  // ---- outside: stars, and a striped planet low on the right ----
  const n = 1400, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < n; i++) { v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(9000).toArray(sp, i * 3); c.setHSL(0.55 + 0.3 * rnd(), 0.5, 0.55 + 0.4 * rnd()).toArray(sc, i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  root.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, toneMapped: false, fog: false, depthWrite: false })));
  const planet = new THREE.SphereGeometry(1500, 40, 28), pp = planet.attributes.position, pc = new Float32Array(pp.count * 3);
  for (let i = 0; i < pp.count; i++) { const y = pp.getY(i) / 1500, x = pp.getX(i) / 1500, band = Math.floor((y + 1) * 9) % 3; c.copy(sunset((1 - y) / 2)).multiplyScalar((band ? 0.62 : 0.85) * (x < 0.25 ? 1 : 0.35)).toArray(pc, i * 3); }
  planet.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const world = new THREE.Mesh(planet, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false })); world.position.set(2300, 300, -7200); world.rotation.z = 0.35; root.add(world);

  const sun = new THREE.DirectionalLight(0xfff0dd, 2.3); sun.position.set(-0.35, 1, 0.55);
  const lamps = new THREE.Group(); lamps.add(sun, sun.target, new THREE.HemisphereLight(0xbfd0ff, 0x6a4a9a, 1.1));
  lamps.add(new THREE.PointLight(0xffffff, 0, 1));   // (dark: with as many lamps as Planet Orbit has, the map the game loads with, most shaders here are the ones it builds anyway)

  // ---- your chair, and what it stands on: one for every place you can sit (CONFIG.deck.seats). Your eyes are at its (0, 0, 0), 1.2 m over its floor. ----
  const chairs = {};
  for (const under of new Set(CONFIG.deck.seats.map((q) => q.under))) {
    const h = paintBox(), l = paintBox(), B = h.add, M = l.add, g = new THREE.Group(), y = -1.2;
    B(DEEP, box(0.62, 0.14, 0.62), 0, -0.78, 0.12); B(DEEP, box(0.6, 0.85, 0.14), 0, -0.34, 0.5, 0.14); B(HULL, box(0.34, 0.2, 0.12), 0, 0.17, 0.57, 0.14); B(DARK, box(0.24, 0.4, 0.24), 0, -1.02, 0.15);
    B(DARK, new THREE.CylinderGeometry(0.42, 0.5, 0.1, 16), 0, y + 0.17, 0.15);
    if (under === 'ring') M(CYAN, new THREE.RingGeometry(1.5, 1.6, 40).rotateX(-PI / 2), 0, y + 0.14, 0.2);
    else {
      const [w, d, hi] = under === 'balcony' ? [4.4, 3.6, 0.25] : [1.5, 1.7, 0.4], z = under === 'balcony' ? 0.35 : 0.1;
      B(DARK, box(w, hi, d), 0, y - hi / 2, z); M(CYAN, box(w, 0.08, 0.08), 0, y, z - d / 2); for (const s of [-1, 1]) M(CYAN, box(0.08, 0.08, d), s * w / 2, y, z);
      if (under === 'balcony') { const down = F - 4.3; B(HULL, box(1.6, y - 0.2 - down, 1.6), 0, (y - 0.2 + down) / 2, 0.8); B(DEEP, box(3, 0.5, 2.6), 0, -1.7, 0.4); }
    }
    const hm = h.build(); projectUV(hm, TILE); g.add(new THREE.Mesh(hm, hullMat), new THREE.Mesh(l.build(), glowMat)); g.name = 'chair:' + under; g.visible = false; chairs[under] = g;
  }

  return {
    root, ships, chairs, lamps,
    // ink lines are finer than a dot from 75 m on: there they are left out (z: where you are; null = all of them, for the flight out)
    inkNear(z) { for (const m of hulls) for (const l of m.children) { const [a, b] = m.userData.stretch, away = z === null ? 0 : Math.max(a - z, z - b, 0); l.geometry.setDrawRange(0, away < 75 ? Infinity : 0); } },
    update(dt, pulse, launching) { uRun.value += dt * (launching ? 9 : 0); uOn.value += ((launching ? 1 : 0) - uOn.value) * Math.min(1, dt * 3); glowMat.color.setScalar(0.86 + 0.14 * pulse); },
  };
}
