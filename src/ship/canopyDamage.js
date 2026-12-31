// ---------------------------------------------------------------------------
// canopyDamage.js - the glass around you cracks when your hull is nearly gone, and what you hear goes with it.
//
//   hull under crackBelow   a hit may crack the glass on the side it came from. Cracks also creep on by themselves.
//                           The more damage, the more muffled the music and the sound effects. The beat stays clear.
//                           The first one, and every third after it, is a big one right in front of you.
//   hull under breakBelow   a hit may blow the canopy out: open space, silence, and the beat becomes your heartbeat. You look out through
//                           a jagged hole in front of you; the glass that is left round it is tinted, so the hole stands out.
//   the first time of each  a warning flashes up in your view: CANOPY DAMAGED, CANOPY BROKEN.
//   hull repaired           the glass stays as it is: broken is broken. (Above crackBelow the cracks only stop creeping.) New glass comes with a new life or the next fight.
//
//   ctx.canopy = { level 0..1, open, cracks }     Numbers: CONFIG.canopyDamage. Sound: muffle.js, audio.canopy(), rhythm.canopy().
//
// The cracks are thin strips of triangles on the panes themselves (every cockpit, bridge and turret pod lists its own in
// userData.panes), not a see-through picture over the view: next to nothing to draw on the Quest. One mesh, one draw call,
// and none at all while the glass is whole. A pane is a list of rows of points (left to right, bottom row first);
// its `edges` = which of its sides [bottom, top, left, right] sit in a frame, where splinters can stay behind (all, if it does not say);
// `facets` = there is a strut along every row and column too, so splinters stay round each facet.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180, SEGS = 130, VERTS = SEGS * 8;
const LIGHT = [0.86, 0.97, 1, 0.95], DARK = [0.02, 0.04, 0.09, 0.6];   // a pale line with an inked edge: it shows against black space and a bright planet alike
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function dice(seed) {   // the same seed gives the same crack, so it is still there when you come back to a seat
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// The point at (u, v), both 0..1, of a pane.
function onPane(rows, u, v, out) {
  const y = clamp(v, 0, 1) * (rows.length - 1), j = Math.min(rows.length - 2, Math.floor(y));
  const x = clamp(u, 0, 1) * (rows[0].length - 1), i = Math.min(rows[0].length - 2, Math.floor(x)), fx = x - i, fy = y - j;
  const a = rows[j], b = rows[j + 1];
  return out.set(0, 0, 0).addScaledVector(a[i], (1 - fx) * (1 - fy)).addScaledVector(a[i + 1], fx * (1 - fy)).addScaledVector(b[i], (1 - fx) * fy).addScaledVector(b[i + 1], fx * fy);
}
// Its rough size in metres: [across, up].
function sizeOf(rows) {
  let w = 0, h = 0;
  for (const r of rows) for (let i = 1; i < r.length; i++) w += r[i].distanceTo(r[i - 1]) / rows.length;
  const m = rows[0].length >> 1; for (let j = 1; j < rows.length; j++) h += rows[j][m].distanceTo(rows[j - 1][m]);
  return [w, h];
}

export function createCanopyDamage(ctx, { ship, cockpit }) {
  const C = CONFIG.canopyDamage;
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false });
  const root = new THREE.Group(); root.name = 'canopyDamage'; ship.add(root);
  const mesh = (verts, index) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage));
    if (index) g.setIndex(index);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.renderOrder = 6; m.userData.noInk = true;
    root.add(m); return m;
  };
  // the cracks: for each, first all the dark strips, then the pale ones on top
  const index = [];
  for (let c = 0; c < C.max; c++) for (const half of [0, 4]) for (let s = 0; s < SEGS; s++) { const o = c * VERTS + s * 8 + half; index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
  const lines = mesh(C.max * VERTS, index), reach = new Float32Array(C.max * VERTS);   // reach: how far from the crack's middle each corner is (0..1)
  const RIM = 700, SHEET = 1100, rim = mesh((RIM + SHEET) * 3), FLY = 70, fly = mesh(FLY * 3);                  // what is left in the frame, and the pieces flying off

  const cracks = [];   // { seed, dir (ship space, where the hit came from), front (null, or which way from dead ahead it sits, in radians), grown 0..1, spread 0..1 }
  let level = 0, open = false, hullWas = 1, place = null, flying = 0, pieces = [], hidden = [], redraw = 0;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), side = new THREE.Vector3(), q = new THREE.Quaternion();
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  ctx.canopy = { get level() { return level; }, get open() { return open; }, get cracks() { return cracks.length; } };

  // The glass around you now: { key: the group that holds it, panes }
  function around() {
    if (ctx.seats && ctx.seats.pod) return ctx.seats.pod;
    if (ctx.classes.big()) return ctx.classes.bridgeOf(ctx.shipClass, ctx.shipFaction).root;
    return cockpit.shell;
  }
  const panesOf = (g) => (g && g.userData.panes) || [];
  // Dead ahead: over the nose, or in a turret where you aim as the glass breaks (it stays there; until then, the middle of the front window).
  const face = new THREE.Vector3(0, 0, -1), across = new THREE.Vector3(), upward = new THREE.Vector3();
  function lookAhead(aim) {
    const pod = ctx.seats && ctx.seats.pod;
    face.set(0, 0, -1);
    if (pod && aim) {
      v.set(0, 0, -1).applyQuaternion(ctx.view.quaternion).applyQuaternion(q.copy(pod.quaternion).invert());   // (ctx.view and the pod both ride on the ship)
      if (glassAt(v.clone(), A)) face.copy(v);
    }
  }
  const ahead = (p) => p.dot(face) / p.length();   // the cosine of the angle off it
  // The direction `off` radians away from dead ahead, towards `turn` (0 = right, a quarter turn = up).
  function offAhead(off, turn, out) {
    across.crossVectors(face, Math.abs(face.y) > 0.95 ? upward.set(0, 0, 1) : upward.set(0, 1, 0)).normalize(); upward.crossVectors(across, face);
    return out.copy(face).multiplyScalar(Math.cos(off)).addScaledVector(across, Math.sin(off) * Math.cos(turn)).addScaledVector(upward, Math.sin(off) * Math.sin(turn));
  }
  // The glass you see in direction d (from your eye): the point goes into out; returns { rows, u, v }, or null if there is none.
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), pv = new THREE.Vector3(), qv = new THREE.Vector3();
  function glassAt(d, out) {
    let best = Infinity, found = null;
    const tri = (rows, i, j, a, b, c, far) => {
      e1.subVectors(b, a); e2.subVectors(c, a); pv.crossVectors(d, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-9) return;
      const x = -a.dot(pv) / det; if (x < 0 || x > 1) return;
      qv.crossVectors(a, e1).negate(); const y = d.dot(qv) / det; if (y < 0 || x + y > 1) return;
      const t = e2.dot(qv) / det; if (t <= 0.05 || t >= best) return;
      best = t; found = { rows, u: (far ? i + 1 - x : i + x) / (rows[0].length - 1), v: (far ? j + 1 - y : j + y) / (rows.length - 1) };
    };
    for (const rows of panesOf(place || around())) for (let j = 1; j < rows.length; j++) for (let i = 1; i < rows[j].length; i++) {
      const a = rows[j - 1][i - 1], b = rows[j - 1][i], c = rows[j][i - 1], e = rows[j][i];
      if (a.dot(d) <= 0 && b.dot(d) <= 0 && c.dot(d) <= 0 && e.dot(d) <= 0) continue;   // (behind you)
      tri(rows, i - 1, j - 1, a, b, c, false); tri(rows, i - 1, j - 1, e, c, b, true);
    }
    if (found) out.copy(d).multiplyScalar(best);
    return found;
  }

  // Where on the glass a hit from `dir` lands: the nearest spot that is not dead ahead, not behind you, and not on another crack.
  function spot(dir, taken, pod) {
    let best = null, bs = -99;
    v.copy(dir); if (!pod) { v.z = Math.min(v.z, 0.15); v.y = Math.max(v.y, -0.1); } v.normalize();
    const clear = Math.cos((C.aheadClearDeg + 9) * DEG);
    for (const rows of panesOf(place)) for (let i = 1; i < 12; i++) for (let j = 1; j < 6; j++) {
      const p = onPane(rows, i / 12, j / 6, w), d = p.length(); if (ahead(p) > clear || (!pod && p.y / d < -0.2)) continue;
      let s = p.dot(v) / d;
      for (const t of taken) s -= 1.2 * Math.max(0, p.dot(t) / d / t.length() - 0.82) / 0.18;   // (within ~35 degrees of one already there)
      if (s > bs) { bs = s; best = { rows, u: i / 12, v: j / 6, at: p.clone() }; }
    }
    return best;
  }

  // Draw crack number n into its part of the mesh: jagged rays from the middle, forks, and bits of ring between them.
  function draw(n, taken) {
    const c = cracks[n], front = c.front !== null, pos = lines.geometry.attributes.position.array, o0 = n * VERTS;
    pos.fill(0, o0 * 3, (o0 + VERTS) * 3); reach.fill(2, o0, o0 + VERTS);
    let S = null;
    if (front) for (const off of [C.frontDeg, C.frontDeg * 0.7, C.frontDeg * 1.4]) { const at = new THREE.Vector3(); S = S || glassAt(offAhead(off * DEG, c.front, v), at); if (S && !S.at) S.at = at; }
    S = S || spot(c.dir, taken, ctx.seats && ctx.seats.pod); if (!S) return;
    taken.push(S.at);
    const R = dice(c.seed), dist = S.at.length(), [pw, ph] = sizeOf(S.rows), big = dist * Math.tan((front ? C.frontSizeDeg : C.sizeDeg[0] + (C.sizeDeg[1] - C.sizeDeg[0]) * R()) * DEG);
    const wide = dist * Math.tan(C.lineDeg * (front ? 1.9 : 1) * DEG) / 2, clear = Math.cos((front ? C.frontClearDeg : C.aheadClearDeg) * DEG);
    let used = 0;
    const at = (x, y, out) => onPane(S.rows, S.u + x / pw, S.v + y / ph, out);
    const inside = (x, y) => { const a = S.u + x / pw, b = S.v + y / ph; return a > 0.005 && a < 0.995 && b > 0.01 && b < 0.99 && ahead(at(x, y, A)) < clear; };
    const strip = (x0, y0, x1, y1, w0, w1) => {
      if (used >= SEGS || !inside(x1, y1)) return false;
      at(x0, y0, A); at(x1, y1, B);
      side.crossVectors(w.subVectors(B, A), A).normalize();
      const o = o0 + used * 8, put = (k, p, d, r) => { const i = o + k; pos[i * 3] = p.x + side.x * d; pos[i * 3 + 1] = p.y + side.y * d; pos[i * 3 + 2] = p.z + side.z * d; reach[i] = r; };
      const r0 = Math.hypot(x0, y0) / big, r1 = Math.hypot(x1, y1) / big;
      for (const [k, m] of [[0, 2.3], [4, 1]]) { put(k, A, w0 * m, r0); put(k + 1, A, -w0 * m, r0); put(k + 2, B, w1 * m, r1); put(k + 3, B, -w1 * m, r1); }
      used++; return true;
    };
    // a jagged line from (x, y) in direction a; returns the points it went through
    const line = (x, y, a, len, w0, forks) => {
      const steps = Math.max(2, Math.round(len / big * 6)), pts = [[x, y]]; let h = a;
      for (let k = 0; k < steps; k++) {
        h = a + (R() - 0.5) * 0.9; const l = len / steps * (0.7 + R() * 0.6), nx = x + Math.cos(h) * l, ny = y + Math.sin(h) * l;
        if (!strip(x, y, nx, ny, w0 * (1 - k / steps * 0.75), w0 * (1 - (k + 1) / steps * 0.75))) break;
        x = nx; y = ny; pts.push([x, y]);
        if (forks && k > 0 && k < steps - 1 && R() < 0.3) line(x, y, h + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5), len * (0.25 + R() * 0.25), w0 * 0.6, false);
      }
      return pts;
    };
    const rays = 7 + Math.floor(R() * 3), turn = R() * 6.28, arms = [];
    for (let k = 0; k < rays; k++) arms.push(line(0, 0, turn + (k + (R() - 0.5) * 0.6) / rays * Math.PI * 2, big * (0.3 + R() * 0.7), wide * (0.9 + R() * R() * 1.6), true));
    for (const ring of [1, 2]) for (let k = 0; k < rays; k++) {
      const p = arms[k][ring], s = arms[(k + 1) % rays][ring]; if (!p || !s || R() < ring * 0.33) continue;
      const out = 0.48 + R() * 0.12, mx = (p[0] + s[0]) * out, my = (p[1] + s[1]) * out;
      if (strip(...p, mx, my, wide * 0.7, wide * 0.6)) strip(mx, my, ...s, wide * 0.6, wide * 0.7);
    }
  }
  // How much of each crack has grown out so far (its corners' see-through-ness).
  function shade() {
    const col = lines.geometry.attributes.color.array;
    for (let n = 0; n < cracks.length; n++) {
      const c = cracks[n], r = c.grown * (0.55 + 0.45 * c.spread);
      for (let i = n * VERTS, e = i + VERTS; i < e; i++) {
        const K = (i & 7) < 4 ? DARK : LIGHT, a = clamp((r - reach[i]) / 0.12, 0, 1);
        col[i * 4] = K[0]; col[i * 4 + 1] = K[1]; col[i * 4 + 2] = K[2]; col[i * 4 + 3] = K[3] * a;
      }
    }
    lines.geometry.attributes.color.needsUpdate = true;
    lines.geometry.setDrawRange(0, cracks.length * SEGS * 12);
  }

  // The canopy is gone. In front of you: a jagged hole, and round it the glass that still hangs in the frame, in tinted pieces with the
  // breaks between them. Returns how many triangles it wrote.
  function drawHole(n, pos, col) {
    const R = dice(cracks.seed || 5), H = C.hole, N = 32, rings = 4, mid = new THREE.Vector3(), rays = [];
    offAhead(H.upDeg * DEG, Math.PI / 2, mid); const right = new THREE.Vector3().copy(across), up = new THREE.Vector3().crossVectors(right, mid).normalize();
    const look = (deg, turn, out) => out.copy(mid).multiplyScalar(Math.cos(deg * DEG)).addScaledVector(right, Math.sin(deg * DEG) * Math.cos(turn)).addScaledVector(up, Math.sin(deg * DEG) * Math.sin(turn));
    const corner = (p, rgb, a) => { if (n >= (RIM + SHEET) * 3) return; p.toArray(pos, n * 3); col[n * 4] = rgb[0]; col[n * 4 + 1] = rgb[1]; col[n * 4 + 2] = rgb[2]; col[n * 4 + 3] = a; n++; };
    let tone = 0.5, reachIn = 0;
    for (let k = 0; k < N; k++) {   // out from the middle: from the edge of the hole to the frame (or as far as the glass is drawn)
      // (big pieces and small ones: now and then a long point reaches in, and most breaks start in a notch)
      const turn = (k + (R() - 0.5) * 0.85) / N * Math.PI * 2, point = reachIn <= 0 && R() < 0.6, tip = point ? R() * R() * 0.6 : 0.6 + R() * 0.4, from = H.fromDeg + (H.toDeg - H.fromDeg) * tip, split = !point && R() < 0.55;
      reachIn = point ? 1 + Math.floor(R() * 2) : reachIn - 1;
      if (split || !k) tone = (tone + 0.3 + R() * 0.4) % 1;
      const ray = { turn, split, tone, p: [], a: [] };
      let last = from;
      for (let r = 0; r <= rings; r++) {
        let deg = from + (H.edgeDeg - from) * r / rings; const p = new THREE.Vector3(); let hit = glassAt(look(deg, turn, v), p);
        if (!hit) { if (!r) break; let lo = last, hi = deg; for (let s = 0; s < 4; s++) { const m = (lo + hi) / 2; if (glassAt(look(m, turn, v), p)) lo = m; else hi = m; } deg = lo; glassAt(look(deg, turn, v), p); hit = false; }
        ray.p.push(p); ray.a.push(clamp((H.edgeDeg - deg) / 10, 0, 1)); last = deg;
        if (!hit) break;
      }
      rays.push(ray);
    }
    const edge = [];
    rays.forEach((a, k) => {
      const b = rays[(k + 1) % N], m = Math.min(a.p.length, b.p.length), A1 = H.tint[0] + (H.tint[1] - H.tint[0]) * a.tone, C1 = H.color.map((x) => x * (0.75 + 0.35 * a.tone));
      for (let r = 1; r < Math.max(a.p.length, b.p.length) && m; r++) {
        const i0 = Math.min(r - 1, a.p.length - 1), i1 = Math.min(r, a.p.length - 1), j0 = Math.min(r - 1, b.p.length - 1), j1 = Math.min(r, b.p.length - 1);
        if (i0 !== i1) { corner(a.p[i0], C1, A1 * a.a[i0]); corner(a.p[i1], C1, A1 * a.a[i1]); corner(b.p[j0], C1, A1 * b.a[j0]); }
        if (j0 !== j1) { corner(b.p[j0], C1, A1 * b.a[j0]); corner(a.p[i1], C1, A1 * a.a[i1]); corner(b.p[j1], C1, A1 * b.a[j1]); }
      }
      if (m) edge.push([a.p[0], b.p[0], 1, 1, 1]);
      if (a.split) for (let r = 1; r < a.p.length; r++) edge.push([a.p[r - 1], a.p[r], a.a[r - 1], a.a[r], 0.55]);
    });
    // the broken edge and the breaks: pale lines with ink beside them, like the cracks
    for (const [K, wide] of [[DARK, 2.3], [LIGHT, 1]]) for (const [p, s, a0, a1, k] of edge) {
      side.crossVectors(w.subVectors(s, p), p).normalize(); const h = Math.tan(H.lineDeg * DEG) / 2 * wide * k, c = [[p, 1, a0], [p, -1, a0], [s, 1, a1], [s, 1, a1], [p, -1, a0], [s, -1, a1]];
      for (const [x, g, al] of c) corner(v.copy(x).addScaledVector(side, g * h * x.length()), K, K[3] * al);
    }
    return n;
  }
  // Everywhere else jagged splinters are left all round each pane.
  function drawRim() {
    const pos = rim.geometry.attributes.position.array, col = rim.geometry.attributes.color.array, R = dice(77);
    let n = 0;
    const facets = (rows) => rows.slice(1).flatMap((up, j) => up.slice(1).map((p, i) => [[rows[j][i], rows[j][i + 1]], [up[i], p]]));
    const panes = panesOf(place).flatMap((rows) => (rows.facets ? facets(rows) : [rows])), round = panes.reduce((s, r) => { const [a, b] = sizeOf(r); return s + 2 * (a + b); }, 0), step = Math.max(0.05, round / RIM * 2.4);
    for (const rows of panes) {
      const [pw, ph] = sizeOf(rows);
      for (const [len, across, f] of [[pw, ph, (s, d) => [s, d]], [pw, ph, (s, d) => [s, 1 - d]], [ph, pw, (s, d) => [d, s]], [ph, pw, (s, d) => [1 - d, s]]].filter((x, k) => !rows.edges || rows.edges[k])) {
        for (let s = 0, was = step * 0.3 / across; s < 1 && n < RIM - 1;) {
          // one broken-off edge after the other, now and then a long splinter; each its own shade, so they read as separate pieces
          const l = step * (0.35 + R() * 1.5) / len, e = Math.min(1, s + l), next = Math.min(0.32, step * (0.15 + R() * 0.7 + (R() < 0.22 ? 1.3 : 0)) / across);
          const [a, b, c, d] = [[s, 0], [e, 0], [e, next], [s, was]].map(([x, y]) => onPane(rows, ...f(x, y), new THREE.Vector3())), pale = 0.1 + R() * 0.25;
          if (Math.max(ahead(a), ahead(b), ahead(c), ahead(d)) < Math.cos((C.hole.edgeDeg - 8) * DEG)) { [a, b, c, a, c, d].forEach((p, k) => { const i = n * 3 + k; p.toArray(pos, i * 3); col.set([0.75, 0.93, 1, p === c || p === d ? pale + 0.35 : pale], i * 4); }); n += 2; }
          s = e; was = R() < 0.4 ? next * 0.3 : next;
        }
      }
    }
    n = drawHole(n * 3, pos, col);
    rim.geometry.setDrawRange(0, n);
    for (const a of Object.values(rim.geometry.attributes)) a.needsUpdate = true;
  }
  function burst() {
    const panes = panesOf(place), R = Math.random; if (!panes.length) return;
    pieces = Array.from({ length: FLY }, () => {
      const p = onPane(panes[Math.floor(R() * panes.length)], R(), R(), new THREE.Vector3()), size = p.length() * (0.03 + R() * 0.07);
      return { p, vel: p.clone().normalize().multiplyScalar(3 + R() * 3).add(v.set(p.x, p.y + 0.5, 0).normalize().multiplyScalar(5 + R() * 4)),   // (out and away from you, then the wind takes them)
        axis: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), spin: 4 + R() * 9,
        shape: [0, 1, 2].map((k) => new THREE.Vector3(Math.cos(k * 2.1 + R()) * size, Math.sin(k * 2.1 + R()) * size, 0)) };
    });
    flying = 1.4;
  }
  function flyOn(dt) {
    flying -= dt; fly.visible = flying > 0; if (!fly.visible) return;
    const pos = fly.geometry.attributes.position.array, col = fly.geometry.attributes.color.array, a = clamp(flying / 0.6, 0, 1) * 0.8, age = 1.4 - flying;
    pieces.forEach((f, n) => {
      f.vel.z += 22 * dt; f.p.addScaledVector(f.vel, dt); q.setFromAxisAngle(f.axis, f.spin * age);
      f.shape.forEach((s, k) => { const i = n * 3 + k; v.copy(s).applyQuaternion(q).add(f.p).toArray(pos, i * 3); col.set([0.8, 0.95, 1, a], i * 4); });
    });
    for (const at of Object.values(fly.geometry.attributes)) at.needsUpdate = true;
  }

  const ride = (pod) => { root.position.copy(pod.position); root.quaternion.copy(pod.quaternion); };
  // Fit everything to the glass around you (a hit, another seat, another ship).
  function refit() {
    for (const m of hidden) m.visible = true;
    hidden = [];
    if (!place) return;
    const pod = ctx.seats && ctx.seats.pod;
    if (pod) ride(pod); else { root.position.set(0, 0, 0); root.quaternion.identity(); }
    if (open) { place.traverse((m) => { if (m.name === 'glass' && m.visible) { m.visible = false; hidden.push(m); } }); drawRim(); return; }
    const taken = [];
    for (let n = 0; n < cracks.length; n++) draw(n, taken);
    lines.geometry.attributes.position.needsUpdate = true; shade();
  }
  function whole() {
    const had = level > 0; level = 0; sign.stop(); open = false; cracks.length = 0; flying = 0; fly.visible = false;
    if (had) refit();
  }
  // Where a hit came from, in the ship's frame.
  function from(e) {
    const p = e.source && e.source.position && e.source !== ctx.player ? e.source.position : e.point;
    if (p) { v.copy(p).sub(ship.position); if (v.lengthSq() > 0.01) return v.normalize().applyQuaternion(q.copy(ship.quaternion).invert()).clone(); }
    return new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, -Math.random() * 0.6).normalize();
  }
  // The warning in your view, over the crosshair.
  const sign = createSign(ctx);
  const playing = () => ctx.game && ctx.game.state === 'playing' && ctx.player && !ctx.player.spectator;

  ctx.entities.on('seatTurned', () => { if (level > 0) refit(); });   // (Quest: your turret seat turns, and its glass with it)
  ctx.entities.on('playerHit', (e) => {
    const d = ctx.player.defenses, h = d.hullFraction, lost = hullWas - h; hullWas = h;
    if (!C.enabled || !e.hullHit || lost <= 0 || h <= 0 || open || !playing()) return;
    const luck = (chance) => Math.random() < 1 - Math.pow(1 - chance, lost / C.perHit);
    if (h < C.breakBelow && luck(C.breakChance)) {
      open = true; level = 1; cracks.length = 0; cracks.seed = Math.floor(Math.random() * 1e9); place = around(); lookAhead(true); refit(); burst();
      sign.show('CANOPY BROKEN', '#ff5a3a');
      ctx.audio.glassBreak(); return;
    }
    if (h >= C.crackBelow || !luck(C.crackChance)) return;
    if (!level) { place = around(); lookAhead(true); sign.show('CANOPY DAMAGED', '#ffb13a'); }
    level = Math.min(1, level + (level ? C.moreCracks : C.firstCrack));
    if (cracks.length < C.max) {
      const dir = from(e); if (ctx.seats && ctx.seats.pod) dir.applyQuaternion(q.copy(ctx.seats.pod.quaternion).invert());
      const third = cracks.length / 3, s = (dir.x < 0 ? -1 : 1), front = third % 1 ? null : third === 1 ? Math.PI - cracks[0].front : third ? Math.PI / 2 : Math.PI / 2 - s * 0.95;   // (up right or up left, then the other side, then above)
      cracks.push({ seed: Math.floor(Math.random() * 1e9), dir, front, grown: 0, spread: 0 });
    } else for (const c of cracks) c.spread = Math.min(1, c.spread + 0.3);
    place = around(); refit();
    ctx.audio.glassCrack();
  });
  ctx.entities.on('playerReturned', whole); ctx.entities.on('playerEjected', whole);
  ctx.entities.on('playerRespawn', whole); ctx.entities.on('playerRepaired', whole);

  return {
    update(dt) {
      const on = playing(), d = ctx.player.defenses;
      hullWas = d.hullFraction;
      if (level > 0 && !on) whole();
      if (level > 0) {
        const p = around(); if (p !== place) { place = p; lookAhead(false); refit(); }
        if (ctx.seats && ctx.seats.pod) ride(ctx.seats.pod);   // (on a PC it swings with the gun)
        if (!open) {   // new cracks shoot out, old ones creep on
          const creep = C.creepSeconds && hullWas < C.crackBelow ? dt / C.creepSeconds : 0;
          let fast = false;
          for (const c of cracks) { if (c.grown < 1) { c.grown = Math.min(1, c.grown + dt / 0.16); fast = true; } c.spread = Math.min(1, c.spread + creep); }
          level = Math.min(1, level + creep);
          if (fast || (redraw -= dt) <= 0) { redraw = 0.25; shade(); }
        }
        if (flying > 0) flyOn(dt);
      }
      sign.update(dt, on && !(ctx.player.critical > 0));   // (EJECT! has the last word)
      lines.visible = level > 0 && !open; rim.visible = open;
      const heard = Math.round(level * 25) / 25;   // (small steps: the sound filters are only touched when it changes)
      const out = ctx.player.adrift ? CONFIG.eject.muffled : heard;   // (outside in your ejector seat you hear the fight through your helmet)
      ctx.audio.canopy(out, open); ctx.rhythm.canopy(out, open);
    },
  };
}

// "CANOPY DAMAGED" / "CANOPY BROKEN": a framed sign above the crosshair that flashes for a few seconds. Not drawn at all otherwise.
function createSign(ctx) {
  const S = CONFIG.canopyDamage.sign, dist = CONFIG.weapons.convergence, c = document.createElement('canvas'); c.width = 768; c.height = 144;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  const wide = 2 * dist * Math.tan(S.widthDeg / 2 * DEG); m.scale.set(wide, wide * 144 / 768, 1); m.name = 'canopySign'; m.renderOrder = 1005; m.visible = false; ctx.view.add(m);
  let t = 0;
  return {
    show(text, color) {
      t = S.seconds;
      g.clearRect(0, 0, 768, 144); g.fillStyle = 'rgba(20,4,10,0.72)'; g.fillRect(6, 6, 756, 132); g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(6, 6, 756, 132);
      g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 66px system-ui, sans-serif'; g.fillText(text, 384, 76, 560);
      for (const x of [58, 710]) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 36, 104); g.lineTo(x - 36, 104); g.closePath(); g.fill(); g.fillStyle = '#14040a'; g.fillRect(x - 4, 62, 8, 22); g.fillRect(x - 4, 89, 8, 8); g.fillStyle = color; }
      tex.needsUpdate = true;
    },
    stop() { t = 0; m.visible = false; },
    update(dt, on) {
      t = Math.max(0, t - dt); m.visible = on && t > 0; if (!m.visible) return;
      const low = ctx.planet && ctx.planet.altitude(ctx.ship.position) < ctx.planet.entryAlt;   // (the ATMOSPHERIC ENTRY sign is there: go above it)
      m.position.set(0, dist * Math.tan((low ? S.upDeg + 9 : S.upDeg) * DEG), -dist);
      m.material.opacity = Math.min(1, t / 0.3) * ((S.seconds - t) * S.flashHz % 1 < 0.6 ? 1 : 0.35);
    },
  };
}
