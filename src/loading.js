// ---------------------------------------------------------------------------
// loading.js - what you see between LAUNCH and the mission: your cockpit among the stars (a campaign mission: in hyperspace), and a small sign. You can look around freely.
//
// Building a mission takes a second or more (wrecks and station, ships, ink outlines, and the graphics card's first look at it all).
// In one go that freezes the picture, which is unpleasant in a headset. So it is done in steps (steps.js), a few milliseconds every
// frame, while the game itself stands still:
//   1. your own ship's cockpit   2. the arena   3. the pilots' ships   4. outlines and shaders (built by the graphics card in parallel)
//   5. the launch itself (launchScreen.js / run.js: quick now, everything it asks for is there)   6. one hidden drawing of every new thing
//   7. a short dip to black, and the mission is there.
//
//   ctx.loading.start({ map, lobby, label, music, hyper }, go)   go() = the launch; music = [track, speed], or null without Rhythm mode
//   ctx.loading.update(dt) -> true while it is busy: main.js then only draws (loading.draw())
//   ctx.loading.took       what the last one needed: { ms, frames, worst (ms of work in the slowest frame), work (ms of it in all) }
// Tuning: CONFIG.loading.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { drain } from './steps.js';
import { outsideMaterial } from './ui/menuPanel.js';
import { LETTERS } from './ui/comic.js';

const AT_ONCE = /[?&]once\b/.test(location.search);   // ?once: launch in one go, as the test scripts expect (test-loading.mjs tests the real thing)
const drawable = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
const each = (m, f) => { if (Array.isArray(m)) m.forEach(f); else if (m) f(m); };

export function createLoading(ctx, { scene, camera, ship, rig, body, stars, world, interior, cockpit, fade, onDone, trial }) {
  const L = CONFIG.loading, renderer = ctx.renderer;
  let hyper = false, job = null, map = null, mine = [], t = 0, fill = 0, frames = 0, worst = 0, spent = 0, began = 0, took = null;

  // ---- the sign ----
  const W = 768, H = 160, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const flat = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...o });
  const sign = new THREE.Group(), words = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), flat({ map: tex }));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.018), flat({ color: 0x2a2440 })), bar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.018).translate(0.35, 0, 0), flat({ color: 0xffd34a }));
  back.position.y = -0.13; bar.position.set(-0.35, -0.13, 0.001);
  [words, back, bar].forEach((m, i) => { outsideMaterial(m.material); m.renderOrder = 5000 + i; m.frustumCulled = false; sign.add(m); });
  const dist = CONFIG.launch.space.distance; sign.position.set(0, 0, -dist); sign.scale.setScalar(2 * dist * Math.tan(L.signDeg / 2 * Math.PI / 180)); sign.visible = false; ship.add(sign);
  function write(label) {
    g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = '#0d0716';
    const line = (text, y, px, color) => { do g.font = `${px}px ${LETTERS}`; while (g.measureText(text).width > W - 40 && (px -= 4) > 20); g.lineWidth = px / 5; g.strokeText(text, W / 2, y); g.fillStyle = color; g.fillText(text, W / 2, y); };
    line(label, 56, 72, '#ffffff'); line('GET READY', 126, 34, '#ffd34a');
    tex.needsUpdate = true;
  }

  // ---- drawing while loading: only the stars, your cockpit, your hands and the sign ----
  const all = () => { const list = []; scene.traverse((o) => { if (drawable(o)) list.push(o); }); return list; };
  function shown() {
    const set = new Set();
    for (const r of [ctx.hyper.on ? ctx.hyper.object : stars, rig, body, sign, cockpit.object, ...interior, ...mine]) r.traverse((o) => set.add(o));
    return set;
  }
  // Draw with every drawable outside `keep` left out. (By layer, not by .visible: a hidden sun would mean other shaders.)
  function drawOnly(list, keep) {
    const masks = list.map((o) => o.layers.mask);
    for (const o of list) if (!keep.has(o)) o.layers.mask = 0;
    try { renderer.render(scene, camera); } finally { list.forEach((o, i) => { o.layers.mask = masks[i]; }); }
  }
  // The stars stay where they are, seen from your seat, while the ship is put in its starting place.
  const seat = new THREE.Quaternion(), q = new THREE.Quaternion();
  let batch = null, batchWindow = null;   // things to be drawn for the first time, hidden behind the real picture (or in a turret window)
  function draw() {
    stars.position.copy(ship.position); stars.quaternion.copy(ship.quaternion).multiply(q.copy(seat).invert());
    bar.scale.x = Math.max(0.001, fill);
    const list = all();
    if (batch) {   // (the picture proper wipes it out again in the same frame)
      const seen = [], cull = []; scene.traverse((o) => { if (!o.visible) { seen.push(o); o.visible = true; } });
      for (const o of batch) { cull.push(o.frustumCulled); o.frustumCulled = false; }
      const keep = new Set(batch);
      const was = renderer.getRenderTarget(), xr = renderer.xr.enabled; if (batchWindow) { renderer.xr.enabled = false; renderer.setRenderTarget(batchWindow); }
      ctx.cull.on = false;
      try { drawOnly(list, keep); } finally { ctx.cull.on = true; if (batchWindow) { renderer.setRenderTarget(was); renderer.xr.enabled = xr; } for (const o of seen) o.visible = false; batch.forEach((o, i) => { o.frustumCulled = cull[i]; }); batch = null; }
    }
    drawOnly(list, shown());
  }

  // ---- the graphics card ----
  const onScreen = new WeakSet(), inWindow = new WeakSet();   // geometries, materials and shaders it has drawn before: on the screen, in a bridge's turret window (turretCams.js)
  const isNew = (o, met = onScreen) => { let n = !met.has(o.geometry); each(o.material, (m) => { if (!met.has(m)) n = true; }); return n; };
  // Shaders for everything new under `roots`, lit by the lights in `lit`. The driver builds them on other cores: wait for that without blocking.
  function* shaders(roots, lit, { everything = false, window = null } = {}) {
    if (trial) return;
    const met = window ? inWindow : onScreen;
    const done = new Set();
    for (const root of roots) {
      const list = []; root.traverse((o) => { if (drawable(o) && (everything || isNew(o, met)) && !(window && o.userData.inkOutline)) list.push(o); });
      for (const o of list) {
        let fresh = false; each(o.material, (m) => { const k = m.uuid + !!o.isInstancedMesh; if (!done.has(k)) { done.add(k); fresh = true; } });
        if (!fresh) continue;
        const kids = o.children; o.children = [];   // (this one only)
        const was = renderer.getRenderTarget(); if (window) renderer.setRenderTarget(window);
        try { renderer.compile(o, camera, lit); } finally { o.children = kids; if (window) renderer.setRenderTarget(was); }
        yield;
      }
    }
    const until = performance.now() + L.shaderWait * 1000;
    while (performance.now() < until && renderer.info.programs.some((p) => p.isReady && !p.isReady())) yield 'wait';
  }
  // Every new thing is drawn once, so that its geometry and pictures are on the card and nothing is left for the first real frame.
  function* firstDraw(roots, window = null) {
    if (trial) return;
    const met = window ? inWindow : onScreen;
    const list = []; for (const r of roots) r.traverse((o) => { if (drawable(o) && isNew(o, met) && !(window && o.userData.inkOutline)) list.push(o); });
    let some = [], corners = 0;
    const send = function* () { batch = some; batchWindow = window; some = []; corners = 0; yield 'frame'; };
    for (const o of list) {
      if (!isNew(o, met)) continue;
      const p = o.geometry && o.geometry.attributes.position;
      let n = (p ? p.count : 0) + [].concat(o.material).reduce((sum, m) => { const im = m && m.map && !met.has(m) && m.map.image; return sum + (im && im.width ? im.width * im.height / 16 : 0); }, 0);
      each(o.material, (m) => { const pr = renderer.properties.get(m).currentProgram; if (pr && !met.has(pr)) { met.add(pr); n += L.cornersPerFrame / 2; } });   // (a shader's first use costs time too: two a frame)
      if (some.length && corners + n > L.cornersPerFrame) yield* send();
      if (o.geometry) met.add(o.geometry); each(o.material, (m) => met.add(m));
      some.push(o); corners += n;
    }
    if (some.length) yield* send();
  }

  function* steps({ lobby, music, songs }, go) {
    // your own cockpit first: you sit in it from now on
    const me = lobby.slots[0];
    yield* ctx.classes.build(me.ship, me.faction);
    mine = [ctx.classes.bridgeOf(me.ship), ctx.classes.exteriorOf(me.ship, me.faction), ctx.classes.wreckOf(me.ship, me.faction)].filter(Boolean).map((x) => x.root);
    for (const r of mine) { yield* ctx.ink.scanSteps(r); yield* shaders([r], scene); yield* firstDraw([r]); }
    ctx.classes.show(me.ship, me.faction);
    fill = 0.1; yield 'frame';
    // the arena, and in its light all the shaders: the cockpit's too, if this place has another number of lamps
    if (map !== world.current) {
      yield* world.steps(map, function* (group) {
        fill = 0.4; yield* ctx.ink.scanSteps(group);
        const lit = new THREE.Scene(); lit.fog = scene.fog; lit.background = scene.background; group.traverse((o) => { if (o.isLight) lit.add(o.clone()); });
        fill = 0.5; yield* shaders([scene], lit, { everything: true });
      });
    }
    fill = 0.6; yield 'frame';
    // the ships
    while (ctx.fighters.all.length < lobby.slots.length - 1) { ctx.fighters.ensure(ctx.fighters.all.length + 1); yield; }
    yield* ctx.lobbyShips(lobby);
    fill = 0.7; yield* ctx.ink.scanSteps(scene);
    if (music) yield* ctx.rhythm.prepareSteps(...music);
    if (songs) for (const s of songs.slice(1)) yield* ctx.rhythm.prepareSteps(...s, true);   // (a battle with a song for every phase)
    yield* shaders([scene], scene);
    fill = 0.8; yield 'frame';
    go();
    yield 'frame';
    yield* ctx.objective.finishBegin();
    // what the mission brought along (rings, ore, a station's parts), and one hidden drawing of it all
    yield* ctx.ink.scanSteps(scene); yield* shaders([scene], scene);
    fill = 0.9; yield* firstDraw([scene]);
    if (ctx.classes.big()) { const window = ctx.turretCams.target; yield* shaders([scene], scene, { window }); yield* firstDraw([scene], window); }
    fill = 1;
    fade.go({ alpha: 1, color: hyper ? CONFIG.hyperspace.veil.color : 0x000000, seconds: L.fadeOut });
    for (const end = t + L.fadeOut; t < end;) yield 'frame';
  }

  return {
    get fill() { return fill; },   // (0..1; for the tests)
    get busy() { return !!job; },
    get hyper() { return hyper; },   // you are in hyperspace meanwhile (effects/hyperspace.js)
    get took() { return took; },
    start(what, go) {
      if (job) return;
      if (AT_ONCE) { go(); return; }
      let gone = false; const once = () => { if (!gone) { gone = true; go(); } };
      mine = []; write((what.label || 'LAUNCH').toUpperCase()); sign.visible = true; fill = 0; frames = 0; worst = spent = 0; began = performance.now(); t = 0;
      seat.copy(ship.quaternion);
      ctx.game.state = 'loading'; map = what.map; hyper = !!what.hyper;
      job = { it: steps(what, once), once };
    },
    // Every frame, before anything else happens: true = still loading (nothing else may move).
    update(dt) {
      if (!job) return false;
      t += dt; frames++; fade.update(dt);
      const t0 = performance.now(), end = t0 + (renderer.xr.isPresenting ? L.msPerFrameVR : L.msPerFrame);
      let over = false;
      try {
        do { const r = job.it.next(); if (r.done) { over = true; break; } if (r.value) break; } while (performance.now() < end);   // ('frame', 'wait': enough for this frame)
      } catch (e) { console.error('loading in steps failed, launching at once', e); if (map !== world.current) world.load(map); job.once(); drain(ctx.objective.finishBegin()); over = true; }
      const ms = performance.now() - t0; worst = Math.max(worst, ms); spent += ms;
      if (!over) return true;
      job = null; batch = null; sign.visible = false; stars.quaternion.identity();
      took = { ms: Math.round(performance.now() - began), frames, worst: Math.round(worst), work: Math.round(spent) };
      if (hyper) { const V = CONFIG.hyperspace.veil; fade.set(1, V.color); fade.go({ alpha: 0, color: V.color, seconds: V.out }); } else { fade.set(1); fade.go({ alpha: 0, seconds: L.fadeIn }); }
      onDone();
      return false;
    },
    draw,
  };
}
