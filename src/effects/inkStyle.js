// ---------------------------------------------------------------------------
// inkStyle.js - the comic-book "ink" look: cel-shaded light, hatched shadows, hand-drawn
// textures and thick black outlines round every solid object. One switch flips it back to
// the classic look (CONFIG.ink.enabled, the pause menu, or the B key on a PC).
//
// How it works, without touching the model code:
//  * Every lit material (MeshLambertMaterial) gets a small shader patch. With the look on,
//    light falls off in hard steps instead of a smooth gradient, and the shadowed side gets
//    pen-style hatching (drawn in the object's own space, so it sticks to the surface and
//    looks the same in both eyes in VR). With the look off the patch does nothing.
//  * Code-painted textures (textures.js) are swapped for their hand-drawn twins.
//  * Outlines use the cheap "inverted hull" trick: each solid mesh gets a black copy that
//    draws only its back faces, pushed out a couple of pixels along the normals. Where the
//    copy pokes out past the real object you see a black rim. No full-screen pass, so it is
//    cheap on the Quest and works in stereo. Outlines are skipped on things too small on
//    screen to need one, to keep the triangle count down.
// New meshes (ships spawned later, explosions, ...) are picked up by a scan every half second.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { inkTwin } from '../ship/textures.js';
import { drain } from '../steps.js';

const STORE = 'vrstar.look';

export function createInkStyle(scene, renderer) {
  const C = CONFIG.ink;
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch (e) { /* private mode */ }
  let on = saved ? saved === 'ink' : C.enabled;

  const uInk = { value: on ? 1 : 0 };
  const patched = new WeakSet();   // materials already patched
  const lit = new Set();           // patched materials (for texture swaps)
  const outlines = [];             // { mesh, line, r }

  // ---- 1. cel shading + hatching on lit materials -------------------------------------
  function patchMaterial(mat, radius) {
    if (patched.has(mat)) { if (radius > mat.userData.inkRadius) { mat.userData.inkRadius = radius; mat.userData.inkHatch.value = hatchScale(radius); } return; }
    patched.add(mat); lit.add(mat);
    mat.userData.inkRadius = radius;
    mat.userData.inkHatch = { value: hatchScale(radius) };
    mat.userData.inkClassicMap = mat.map || null;
    mat.userData.inkMap = mat.map ? inkTwin(mat.map) : null;
    if (on && mat.userData.inkMap) mat.map = mat.userData.inkMap;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev(sh, r);
      sh.uniforms.uInk = uInk;
      sh.uniforms.uInkHatch = mat.userData.inkHatch;
      sh.uniforms.uInkBands = { value: C.bands };
      sh.uniforms.uInkPaint = { value: mat.userData.paintGlow ? 1 : 0 };   // 1 = a ship painted by its corners: its shadow side glows in its own paint, not grey
      sh.vertexShader = 'varying vec3 vInkPos;\nvarying vec3 vInkN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvInkPos = transformed; vInkN = objectNormal;');
      if (!THREE.ShaderChunk.lights_lambert_pars_fragment.includes('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );')) console.warn('inkStyle: three.js lambert chunk changed, cel shading off');
      sh.fragmentShader = 'uniform float uInk;\nuniform float uInkHatch;\nuniform vec2 uInkBands;\nuniform float uInkPaint;\nvarying vec3 vInkPos;\nvarying vec3 vInkN;\nfloat inkNL = 0.0;\n'
        + sh.fragmentShader
          .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment)
          .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
            `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
             inkNL = max( inkNL, dotNL * min( 1.0, dot( directLight.color, vec3( 0.3, 0.59, 0.11 ) ) ) );
             float inkStep = smoothstep( uInkBands.x - 0.03, uInkBands.x + 0.03, dotNL ) * 0.55 + smoothstep( uInkBands.y - 0.03, uInkBands.y + 0.03, dotNL ) * 0.45;
             dotNL = mix( dotNL, inkStep, uInk );`)
          .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
            `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
               if ( uInkPaint > 0.5 && emissive.r < 0.5 ) totalEmissiveRadiance *= vColor.rgb * 3.0;   // (brighter than that = the white hit flash)
             #endif
             if ( uInk > 0.5 ) {
               // pen hatching, projected onto the plane the surface mostly faces (object space)
               vec3 an = abs( vInkN );
               vec2 hp = an.x > an.y && an.x > an.z ? vInkPos.zy : ( an.y > an.z ? vInkPos.xz : vInkPos.xy );
               hp *= uInkHatch;
               float c1 = hp.x + hp.y, c2 = hp.x - hp.y;
               float w1 = fwidth( c1 ), w2 = fwidth( c2 );
               float l1 = smoothstep( 0.41 - w1, 0.41 + w1, abs( fract( c1 ) - 0.5 ) ) * ( 1.0 - smoothstep( 0.18, 0.4, w1 ) );
               float l2 = smoothstep( 0.41 - w2, 0.41 + w2, abs( fract( c2 ) - 0.5 ) ) * ( 1.0 - smoothstep( 0.18, 0.4, w2 ) );
               float shade = 1.0 - smoothstep( uInkBands.y - 0.05, uInkBands.y + 0.05, inkNL );   // half-lit and dark side
               float deep = 1.0 - smoothstep( uInkBands.x - 0.05, uInkBands.x + 0.05, inkNL );   // dark side only
               float h = max( l1 * shade, l2 * deep );
               // comic palette: punchier sunlight, lifted cool shadows instead of murky dark
               reflectedLight.directDiffuse *= 1.15;
               reflectedLight.indirectDiffuse *= vec3( 1.55, 1.6, 1.9 );
               reflectedLight.directDiffuse *= 1.0 - h * 0.55;
               reflectedLight.indirectDiffuse *= 1.0 - h * 0.5;
               // thin ink where the surface turns away from the eye (inner contours on curved parts)
               float facing = abs( dot( normal, normalize( vViewPosition ) ) );
               float rim = 1.0 - smoothstep( 0.1, 0.2, facing );
               reflectedLight.directDiffuse *= 1.0 - rim * 0.8;
               reflectedLight.indirectDiffuse *= 1.0 - rim * 0.8;
               totalEmissiveRadiance *= 1.0 - rim * 0.8;
             }
             vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;`);
    };
    mat.customProgramCacheKey = () => 'ink-lambert';
    mat.needsUpdate = true;
  }
  // roughly 22 hatch lines across the object, never finer than 1.2 cm or coarser than 6 m
  function hatchScale(radius) { return 1 / THREE.MathUtils.clamp(radius / 11, 0.012, 6); }

  // ---- 2. inverted-hull outlines --------------------------------------------------------
  const outlineMat = new THREE.MeshBasicMaterial({ color: C.outlineColor, side: THREE.BackSide, fog: false, toneMapped: false });
  const uWidth = { value: C.outlineWidth }, uNear = { value: C.outlineFullUntil }, uMin = { value: C.outlineMinScale }, uPush = { value: C.outlineDepthPush };
  outlineMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uInkW: uWidth, uInkNear: uNear, uInkMin: uMin, uInkPush: uPush });
    sh.vertexShader = 'uniform float uInkW;\nuniform float uInkNear;\nuniform float uInkMin;\nuniform float uInkPush;\nattribute vec3 inkNormal;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec3 n = inkNormal;
        #ifdef USE_INSTANCING
          n = mat3( instanceMatrix ) * n;
        #endif
        vec3 vn = normalize( normalMatrix * n );
        mvPosition.xyz *= 1.0 + uInkPush;                         // tuck the hull slightly behind the real surface
        gl_Position = projectionMatrix * mvPosition;
        vec2 cn = ( projectionMatrix * vec4( vn, 0.0 ) ).xy;
        float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
        vec2 d = cn * vec2( aspect, 1.0 );
        float len = length( d );
        if ( len > 1e-5 ) {
          d = d / len * vec2( 1.0 / aspect, 1.0 );
          float k = clamp( uInkNear / max( gl_Position.w, 0.001 ), uInkMin, 1.0 );   // thinner far away
          gl_Position.xy += d * uInkW * k * gl_Position.w;
        }
      }`);
  };
  outlineMat.customProgramCacheKey = () => 'ink-outline';

  // Outline geometry shares the mesh's positions/index and adds smoothed normals, so hard
  // corners (boxes) still get an unbroken rim.
  const outlineGeo = new WeakMap();
  function* outlineGeometry(geo) {
    if (outlineGeo.has(geo)) return outlineGeo.get(geo);
    const pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
    // Corners at the same spot (to the millimetre) share one normal: the sum of theirs. A hash table in typed arrays: a station has 100 000 corners.
    let size = 16; while (size < n * 2) size *= 2;
    const slot = new Int32Array(size).fill(-1), at = new Int32Array(n * 3), of = new Int32Array(n), sum = new Float32Array(n * 3);   // slot -> first corner there
    for (let i = 0; i < n; i++) {
      if (i % 4000 === 3999) yield;
      const x = at[i * 3] = Math.round(pos.getX(i) * 1e3), y = at[i * 3 + 1] = Math.round(pos.getY(i) * 1e3), z = at[i * 3 + 2] = Math.round(pos.getZ(i) * 1e3);
      let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ (h >>> 15)) & (size - 1);
      let f; while ((f = slot[h]) >= 0 && (at[f * 3] !== x || at[f * 3 + 1] !== y || at[f * 3 + 2] !== z)) h = (h + 1) & (size - 1);
      if (f < 0) f = slot[h] = i;
      of[i] = f;
      sum[f * 3] += nrm.getX(i); sum[f * 3 + 1] += nrm.getY(i); sum[f * 3 + 2] += nrm.getZ(i);
    }
    yield;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const f = of[i] * 3, l = Math.hypot(sum[f], sum[f + 1], sum[f + 2]) || 1;
      out[i * 3] = sum[f] / l; out[i * 3 + 1] = sum[f + 1] / l; out[i * 3 + 2] = sum[f + 2] / l;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.setAttribute('normal', nrm);
    g.setAttribute('inkNormal', new THREE.BufferAttribute(out, 3));
    if (geo.index) g.setIndex(geo.index);
    for (const gr of geo.groups) g.addGroup(gr.start, gr.count, 0);
    g.setDrawRange(geo.drawRange.start, geo.drawRange.count);
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    g.boundingSphere = geo.boundingSphere.clone(); g.boundingSphere.radius *= 1.05;
    outlineGeo.set(geo, g);
    return g;
  }

  function* addOutline(mesh) {
    const geo = mesh.geometry;
    if (!geo.attributes.normal || !geo.attributes.position) return;
    const og = yield* outlineGeometry(geo);
    let line;
    if (mesh.isInstancedMesh) {
      line = new THREE.InstancedMesh(og, outlineMat, mesh.instanceMatrix.count);
      line.instanceMatrix = mesh.instanceMatrix;
      line.onBeforeRender = () => { line.count = mesh.count; };
      line.frustumCulled = false;
    } else {
      line = new THREE.Mesh(og, outlineMat);
    }
    line.name = 'inkOutline'; line.userData.inkOutline = true;
    line.renderOrder = mesh.renderOrder;
    line.raycast = () => {};            // never in the way of aiming / clicking
    line.visible = on;
    mesh.add(line);
    outlines.push({ mesh, line, r: geo.boundingSphere.radius, inst: mesh.isInstancedMesh });
  }

  // ---- scan the scene for anything new ---------------------------------------------------
  function wantsInk(o) {
    if (!o.isMesh || o.userData.inkOutline || o.userData.inkDone || o.userData.noInk) return false;
    const m = o.material;
    return !Array.isArray(m) && m && (m.isMeshLambertMaterial || m.isMeshPhongMaterial);   // Phong (shiny ice) gets outlines only
  }
  const scan = (root = scene) => drain(scanSteps(root));
  function* scanSteps(root) {
    const found = [];
    root.traverse((o) => { if (wantsInk(o)) found.push(o); });
    for (const o of found) {
      if (o.userData.inkDone) continue;   // (done meanwhile)
      o.userData.inkDone = true;
      const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (o.material.isMeshLambertMaterial) patchMaterial(o.material, geo.boundingSphere.radius);
      const m = o.material;
      if (C.outlines && !m.transparent && m.opacity >= 1 && !o.userData.inkNoOutline) yield* addOutline(o);   // inkNoOutline: shells you sit inside
    }
  }

  function apply() {
    uInk.value = on ? 1 : 0;
    for (const m of lit) { const t = on ? m.userData.inkMap : m.userData.inkClassicMap; if (t && m.map !== t) m.map = t; }
    for (const e of outlines) e.line.visible = on;
    try { localStorage.setItem(STORE, on ? 'ink' : 'classic'); } catch (e) { /* ignore */ }
  }

  // ---- per frame: hide outlines on things that are only a few pixels big --------------------
  const camPos = new THREE.Vector3(), wp = new THREE.Vector3();
  let scanT = 0, cullT = 0;
  const api = {
    get on() { return on; },
    set(v) { on = !!v; apply(); },
    toggle() { on = !on; apply(); return on; },
    scan: () => scan(),
    scanSteps: (root = scene) => scanSteps(root),   // (the same, a little at a time: loading.js)
    // Ink a model that is not in the scene (a hangar picture). Returns a function that drops its outlines again.
    dress(root) {
      const n = outlines.length;
      scan(root);
      const mine = outlines.slice(n);
      return () => { for (const e of mine) { e.mesh.remove(e.line); const i = outlines.indexOf(e); if (i >= 0) outlines.splice(i, 1); lit.delete(e.mesh.material); } };
    },
    update(dt, camera) {
      scanT += dt;
      if (scanT > 0.5) { scanT = 0; scan(); }
      if (!on) return;
      cullT += dt;
      if (cullT < 0.1) return;
      cullT = 0;
      camera.getWorldPosition(camPos);
      const minSize = C.outlineMinPixels;
      for (let i = outlines.length - 1; i >= 0; i--) {
        const e = outlines[i];
        if (!e.mesh.parent) { e.mesh.remove(e.line); outlines.splice(i, 1); continue; }   // mesh thrown away
        if (e.inst) continue;
        const me = e.mesh.matrixWorld.elements; wp.set(me[12], me[13], me[14]);
        const s2 = Math.max(me[0] * me[0] + me[1] * me[1] + me[2] * me[2], me[4] * me[4] + me[5] * me[5] + me[6] * me[6], me[8] * me[8] + me[9] * me[9] + me[10] * me[10]);   // (largest axis scale, squared: no garbage)
        const r = e.r * Math.sqrt(s2), d = wp.distanceTo(camPos);
        e.line.visible = d < r || (r / d) * 900 > minSize;   // ~900 px per radian on a Quest 3 / PC screen
      }
    },
    // Hide every outline for one extra render (the turret video windows: tiny, so outlines are not worth their draw calls);
    // returns a function that puts them back as they were.
    hideOutlines() {
      const was = [];
      for (const e of outlines) { was.push(e.line.visible); e.line.visible = false; }
      return () => { for (let i = 0; i < was.length && i < outlines.length; i++) outlines[i].line.visible = was[i]; };
    },
    stats() { return { outlines: outlines.length, visible: outlines.filter((e) => e.line.visible && e.mesh.visible).length, materials: lit.size }; },
  };
  scan();
  apply();
  return api;
}
