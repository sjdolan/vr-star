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
//  * Printed dots take the place of the hatching: dark in the shade, pale in the
//    sun, in the object's own paint (inkDots below, CONFIG.ink.dots). The sky, stars and planets are not lit
//    materials, so they never get any.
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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OWN_DEPTH } from '../world/carrierDepth.js';
import { inkTwin } from '../ship/textures.js';
import { drain } from '../steps.js';
import { inkStrips, fixedInkMaterial } from './fixedInk.js';
import { shareCorners, indexOf } from './shareCorners.js';

const STORE = 'vrstar.look';

// ---- printed dots (CONFIG.ink.dots) ------------------------------------------------------
// Dots are painted on: a fixed size on each object (bigger on bigger objects: dotSpacing), so they shrink with it as it flies
// away. Before they get fine enough to shimmer they melt into the even tone they make up, so far things show plain colours.
// Inside the cockpit you sit in they are sized by the distance from the seat instead, so near and far panels look alike;
// each grid turns into the next coarser one without a jump: every second dot shrinks to nothing while the rest grow.
const DOT_VERTEX = `#include <project_vertex>
  {
    vec3 ds = vec3( length( modelMatrix[0].xyz ), length( modelMatrix[1].xyz ), length( modelMatrix[2].xyz ) );
    #ifdef USE_INSTANCING
      ds *= vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ), length( instanceMatrix[2].xyz ) );
    #endif
    vDotPos = transformed * ds;   // metres
    float size = uDotR * max( ds.x, max( ds.y, ds.z ) );
    if ( uDotSeat > 0.5 ) {
      vDotSize = distance( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz, uDotShip[3].xyz );   // from the seat, so leaning changes nothing
      vDotFade = smoothstep( 0.035, 0.08, size / max( length( mvPosition.xyz ), 0.01 ) );       // none on switches and knobs
    } else {
      vDotSize = clamp( uDotSpacing.x * sqrt( size / 9.0 ), uDotSpacing.y, uDotSpacing.z );
      vDotPos /= vDotSize;
      vDotFade = 1.0;
    }
  }`;
const DOT_PARS = `uniform float uDotsOn;
uniform float uDotSize;
uniform vec2 uDotFade;
uniform float uDotSeat;
varying vec3 vDotPos;
varying float vDotFade;
varying float vDotSize;
vec3 inkDots( vec3 col, float nl, float facing );
`;
const DOT_FUNC = `
vec3 inkDots( vec3 col, float nl, float facing ) {
  vec3 an = abs( vInkN );
  bool px = an.x > an.y && an.x > an.z, py = an.y > an.z;
  vec2 p = px ? vDotPos.zy : ( py ? vDotPos.xz : vDotPos.xy );
  p = vec2( p.x + p.y, p.y - p.x ) * 0.7071;
  bool seat = uDotSeat > 0.5;
  // cockpit: which grid (each one is the last, turned 45 degrees and 1.41 times as wide), and how far along to the next
  float lvl = seat ? 2.0 * log2( max( vDotSize, 0.05 ) * uDotSize ) : 0.0, k = floor( lvl ), f = lvl - k, odd = mod( k, 2.0 );
  vec2 q = p / exp2( ( k - odd ) * 0.5 );
  if ( odd > 0.5 ) q = vec2( q.x + q.y, q.y - q.x ) * 0.5;
  vec2 id = floor( q + 0.5 );
  float grow = mod( id.x + id.y, 2.0 ) < 0.5 ? 1.0 + f : 1.0 - f, d = length( q - id );
  float wide = seat ? uDotSize : vDotSize / max( length( vViewPosition ), 0.01 );   // from dot to dot, as an angle to the eye
  float aa = max( 0.0009 / wide, 0.05 ) / max( facing, 0.12 );                    // (a pixel is about 0.0011)
  float even = max( smoothstep( 0.3, 0.6, aa ), 1.0 - smoothstep( uDotFade.x, uDotFade.y, wide ) );   // far off or edge-on: an even tone
  // how much of the surface each ink covers: dark dots in the shade, pale ones in the sun; both run from nose and top to tail and belly
  float along = clamp( dot( vInkPos, vec3( 0.25, -0.75, 0.6 ) ) * uInkHatch / 11.0, -1.0, 1.0 );
  vec2 cover = clamp( vec2( ( 0.8 - nl ) * 0.42 + along * 0.16, ( nl - 0.45 ) * 0.5 - along * 0.16 ), 0.0, 1.0 );
  cover = min( cover, vec2( 0.36, 0.3 ) );
  vec2 rad = sqrt( cover / 3.1416 * grow );
  vec2 ink = mix( ( 1.0 - smoothstep( rad - aa, rad + aa, vec2( d ) ) ) * smoothstep( 0.0, 0.1, rad ), cover, even );
  float l = dot( col, vec3( 0.3, 0.59, 0.11 ) );
  vec3 deep = max( vec3( 0.0 ), mix( vec3( l ), col, 1.45 ) ) * vec3( 0.5, 0.42, 0.62 );   // its own paint, richer and darker
  vec3 pale = mix( col * 1.55, vec3( 1.0, 0.9, 0.78 ) * l * 1.9, 0.4 );                    // ...and lighter
  vec3 res = mix( mix( col, deep, ink.x * 0.75 ), pale, ink.y * 0.8 );
  return mix( col, res, vDotFade * uDotsOn );
}
`;

// cockpit: the object that holds the ship you sit in; its dots have their own strength, CONFIG.ink.dots.cockpit
export function createInkStyle(scene, renderer, cockpit = null) {
  const C = CONFIG.ink;
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch (e) { /* private mode */ }
  let on = saved ? saved === 'ink' : C.enabled;

  const uInk = { value: on ? 1 : 0 };
  const uDotShip = { value: cockpit ? cockpit.matrixWorld : new THREE.Matrix4() };   // (the live matrix: right at the moment of drawing)
  const uDotSize = { value: C.dots.cockpitSize }, uDotFade = { value: new THREE.Vector2(...C.dots.fade) }, uDotSpacing = { value: new THREE.Vector3(...C.dots.spacing) }, uDotPower = { value: C.dots.strength }, uCockpit = { value: C.dots.cockpit };
  const patched = new WeakSet();   // materials already patched
  const lit = new Set();           // patched materials (for texture swaps)
  const outlines = [];             // { mesh, line, r }

  // ---- 1. cel shading + hatching on lit materials -------------------------------------
  // dotRadius: the size of the whole ship this is a part of, so that all its parts get the same dots
  // still: seen from close by, in the hangar: only ink that stays put (no pen lines, dots or ink on what you see edge-on)
  function patchMaterial(mat, radius, dotRadius = radius, still = false) {
    if (patched.has(mat)) { mat.userData.inkDotR.value = Math.max(mat.userData.inkDotR.value, dotRadius); if (radius > mat.userData.inkRadius) { mat.userData.inkRadius = radius; mat.userData.inkHatch.value = hatchScale(radius); } return; }
    patched.add(mat); lit.add(mat);
    mat.userData.inkRadius = radius;
    mat.userData.inkHatch = { value: hatchScale(radius) };
    mat.userData.inkDotR = { value: dotRadius };
    mat.userData.inkDotsOn = uDotPower;   // strength; the cockpit you sit in shares one of its own (uCockpit), 0 = keep the pen hatching
    mat.userData.inkClassicMap = mat.map || null;
    mat.userData.inkMap = mat.map ? inkTwin(mat.map) : null;
    if (on && mat.userData.inkMap) mat.map = mat.userData.inkMap;
    if (still) mat.userData.inkDotsOn = { value: 0 };
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev(sh, r);
      sh.uniforms.uInk = uInk; sh.uniforms.uInkPen = { value: still ? 0 : 1 };
      sh.uniforms.uInkHatch = mat.userData.inkHatch;
      Object.assign(sh.uniforms, { uDotSize, uDotSpacing, uDotFade, uDotR: mat.userData.inkDotR, uDotsOn: mat.userData.inkDotsOn, uDotSeat: { value: mat.userData.inkDotsOn === uCockpit ? 1 : 0 }, uDotShip });
      sh.uniforms.uInkBands = { value: C.bands };
      sh.uniforms.uInkPaint = { value: mat.userData.paintGlow ? 1 : 0 };   // 1 = a ship painted by its corners: its shadow side glows in its own paint, not grey
      sh.vertexShader = 'uniform float uDotR;\nuniform vec3 uDotSpacing;\nvarying vec3 vDotPos;\nvarying float vDotFade;\nvarying float vDotSize;\nuniform float uDotSeat;\nuniform mat4 uDotShip;\nvarying vec3 vInkPos;\nvarying vec3 vInkN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvInkPos = transformed; vInkN = objectNormal;')
        .replace('#include <project_vertex>', DOT_VERTEX);
      if (!THREE.ShaderChunk.lights_lambert_pars_fragment.includes('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );')) console.warn('inkStyle: three.js lambert chunk changed, cel shading off');
      sh.fragmentShader = DOT_PARS + 'uniform float uInk;\nuniform float uInkPen;\nuniform float uInkHatch;\nuniform vec2 uInkBands;\nuniform float uInkPaint;\nvarying vec3 vInkPos;\nvarying vec3 vInkN;\nfloat inkNL = 0.0;\n'
        + sh.fragmentShader
          .replace('void main() {', DOT_FUNC + 'void main() {')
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
               float h = max( l1 * shade, l2 * deep ) * uInkPen;
               if ( uDotsOn > 0.01 ) h *= 1.0 - vDotFade * min( uDotsOn * 1.4, 1.0 );   // dots take the place of the pen lines
               // comic palette: punchier sunlight, lifted cool shadows instead of murky dark
               reflectedLight.directDiffuse *= 1.15;
               reflectedLight.indirectDiffuse *= vec3( 1.55, 1.6, 1.9 );
               reflectedLight.directDiffuse *= 1.0 - h * 0.55;
               reflectedLight.indirectDiffuse *= 1.0 - h * 0.5;
               // thin ink where the surface turns away from the eye (inner contours on curved parts)
               float facing = abs( dot( normal, normalize( vViewPosition ) ) );
               float rim = ( 1.0 - smoothstep( 0.1, 0.2, facing ) ) * uInkPen;
               reflectedLight.directDiffuse *= 1.0 - rim * 0.8;
               reflectedLight.indirectDiffuse *= 1.0 - rim * 0.8;
               totalEmissiveRadiance *= 1.0 - rim * 0.8;
             }
             vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
             if ( uInk > 0.5 && uDotsOn > 0.01 && vDotFade > 0.01 ) outgoingLight = inkDots( outgoingLight, inkNL, abs( dot( normal, normalize( vViewPosition ) ) ) );`);
    };
    mat.customProgramCacheKey = () => 'ink-lambert';
    mat.needsUpdate = true;
  }
  // roughly 22 hatch lines across the object, never finer than 1.2 cm or coarser than 6 m
  function hatchScale(radius) { return 1 / THREE.MathUtils.clamp(radius / 11, 0.012, 6); }

  // ---- 2. inverted-hull outlines --------------------------------------------------------
  const outlineMat = new THREE.MeshBasicMaterial({ color: C.outlineColor, side: THREE.BackSide, fog: false, toneMapped: false });
  const uWidth = { value: C.outlineWidth }, uNear = { value: C.outlineFullUntil }, uMin = { value: C.outlineMinScale }, uPush = { value: C.outlineDepthPush };
  const NORMAL_DEPTH = { value: 0 }, ownMats = new WeakMap();
  const drawOutline = (uOwnNear) => (sh) => {
    Object.assign(sh.uniforms, { uOwnNear, uInkW: uWidth, uInkNear: uNear, uInkMin: uMin, uInkPush: uPush, uInkFar: { value: C.outlineDepthFar } });
    sh.vertexShader = 'uniform float uOwnNear;\nuniform float uInkW;\nuniform float uInkNear;\nuniform float uInkMin;\nuniform float uInkPush;\nuniform float uInkFar;\nattribute vec3 inkNormal;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec3 n = inkNormal;
        #ifdef USE_INSTANCING
          n = mat3( instanceMatrix ) * n;
        #endif
        #ifdef USE_SKINNING
          n = mat3( bindMatrixInverse ) * mat3( skinMatrix ) * mat3( bindMatrix ) * n;
        #endif
        vec3 vn = normalize( normalMatrix * n );
        mvPosition.xyz *= 1.0 + uInkPush + uInkFar * length( mvPosition.xyz );   // tuck the hull slightly behind the real surface; more from afar, where depth is coarse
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
        ${OWN_DEPTH};
      }`);
  };
  outlineMat.onBeforeCompile = drawOutline(NORMAL_DEPTH); outlineMat.customProgramCacheKey = () => 'ink-outline';
  // Things drawn many at a time (InstancedMesh) need another shader: with a material of their own three.js does not have to look the right one up at every change.
  const outlineMany = outlineMat.clone(); outlineMany.onBeforeCompile = outlineMat.onBeforeCompile; outlineMany.customProgramCacheKey = outlineMat.customProgramCacheKey;
  const outlineSkin = outlineMat.clone(); outlineSkin.onBeforeCompile = outlineMat.onBeforeCompile; outlineSkin.customProgramCacheKey = outlineMat.customProgramCacheKey;   // (and one for shapes with bones: ship/pilotBody.js)
  // (a carrier has a depth of its own (world/carrierDepth.js), so its outline is a material of its own)
  function matFor(mesh) {
    const near = mesh.material.userData.ownDepth; if (!near) return outlineMat;
    if (!ownMats.has(near)) { const m = outlineMat.clone(); m.onBeforeCompile = drawOutline(near); m.customProgramCacheKey = outlineMat.customProgramCacheKey; ownMats.set(near, m); }
    return ownMats.get(near);
  }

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
    if (geo.attributes.skinIndex) { g.setAttribute('skinIndex', geo.attributes.skinIndex); g.setAttribute('skinWeight', geo.attributes.skinWeight); }
    // One corner for each spot is enough for a line in one colour: every triangle points at the first corner there. (Not on the carriers: what is
    // shot off them is folded away corner by corner, and they share theirs already.)
    if (geo.userData.cuts) g.setIndex(geo.index);
    else if (geo.index) { const ix = geo.index.array, to = new Uint32Array(ix.length); for (let i = 0; i < ix.length; i++) to[i] = of[ix[i]]; g.setIndex(indexOf(to)); }
    else g.setIndex(indexOf(of));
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
      line = new THREE.InstancedMesh(og, outlineMany, mesh.instanceMatrix.count);
      line.instanceMatrix = mesh.instanceMatrix;
      line.onBeforeRender = () => { line.count = mesh.count; };
      line.frustumCulled = !!mesh.userData.inkCull;   // (inkCull: its parts never move, so it can be skipped when it is out of view)
    } else if (mesh.isSkinnedMesh) {
      line = new THREE.SkinnedMesh(og, outlineSkin); line.bindMode = mesh.bindMode; line.bind(mesh.skeleton, mesh.bindMatrix); line.frustumCulled = mesh.frustumCulled;
    } else {
      line = new THREE.Mesh(og, matFor(mesh));
    }
    line.name = 'inkOutline'; line.userData.inkOutline = true;
    line.renderOrder = mesh.renderOrder;
    line.raycast = () => {};            // never in the way of aiming / clicking
    line.visible = on;
    mesh.add(line);
    outlines.push({ mesh, line, r: geo.boundingSphere.radius, inst: mesh.isInstancedMesh });
  }

  // Lines that stay put on the model (fixedInk.js), for what you see from close by: userData.inkFixed on it or on a group it is in.
  const fixedMat = fixedInkMaterial(C.outlineColor), isFixed = (o) => { for (let u = o; u; u = u.parent) if (u.userData.inkFixed) return true; return false; };
  function* addFixed(mesh) {
    mesh.updateWorldMatrix(true, false);
    const g = yield* inkStrips(mesh.geometry, mesh.matrixWorld.getMaxScaleOnAxis()); if (!g) return;
    const line = new THREE.Mesh(g, fixedMat);
    line.name = 'inkOutline'; line.userData.inkOutline = true; line.raycast = () => {}; line.visible = on;
    mesh.add(line); outlines.push({ mesh, line, r: g.boundingSphere.radius, inst: false });
  }

  // Parts that never move against each other (userData.inkJoin on each: the cockpit you sit in) get one outline together: one drawing instead of one each.
  function* joinOutlines(holder, meshes) {
    const parts = [];
    for (const m of meshes) {
      const g = yield* outlineGeometry(m.geometry), ix = g.index, n = Math.min(ix.count, m.geometry.drawRange.count), k = new THREE.BufferGeometry(); m.updateMatrix();
      k.setAttribute('position', plain(g.attributes.position)); k.setAttribute('inkNormal', g.attributes.inkNormal.clone()); k.setIndex(new THREE.BufferAttribute(new Uint32Array(ix.array.subarray(0, n)), 1));
      k.applyMatrix4(m.matrix); k.attributes.inkNormal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m.matrix)); parts.push(k);
    }
    yield;
    const all = mergeGeometries(parts); all.computeBoundingSphere();
    const line = new THREE.Mesh(all, outlineMat);
    line.name = 'inkOutline'; line.userData.inkOutline = true; line.raycast = () => {}; line.visible = on;
    holder.add(line); outlines.push({ mesh: holder, line, r: all.boundingSphere.radius, inst: false });
  }
  const plain = (a) => { const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } return new THREE.BufferAttribute(f, 3); };

  // ---- scan the scene for anything new ---------------------------------------------------
  function wantsInk(o) {
    if (!o.isMesh || o.userData.inkOutline || o.userData.inkDone || o.userData.noInk) return false;
    const m = o.material;
    return !Array.isArray(m) && m && (m.isMeshLambertMaterial || m.isMeshPhongMaterial);   // Phong (shiny ice) gets outlines only
  }
  const scan = (root = scene) => drain(scanSteps(root));
  function* scanSteps(root) {
    const found = [], joined = new Map();
    root.traverse((o) => { if (wantsInk(o)) found.push(o); });
    for (const o of found) {
      if (o.userData.inkDone) continue;   // (done meanwhile)
      o.userData.inkDone = true;
      const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
      yield* shareCorners(geo);
      if (o.material.isMeshLambertMaterial) {
        let whole, mine = false;
        for (let u = o; u; u = u.parent) { if (u.userData.shipRadius) whole = u.userData.shipRadius; if (u === cockpit) mine = true; }
        patchMaterial(o.material, geo.boundingSphere.radius, whole, isFixed(o));
        if (mine) o.material.userData.inkDotsOn = uCockpit;
      }
      const m = o.material;
      if (!C.outlines || m.transparent || m.opacity < 1 || o.userData.inkNoOutline) continue;   // inkNoOutline: shells you sit inside
      if (isFixed(o)) yield* addFixed(o);
      else if (o.parent && o.userData.inkJoin && !m.userData.ownDepth) { if (!joined.has(o.parent)) joined.set(o.parent, []); joined.get(o.parent).push(o); }
      else yield* addOutline(o);
    }
    for (const [holder, meshes] of joined) if (holder.parent) yield* joinOutlines(holder, meshes);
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
