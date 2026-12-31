// ---------------------------------------------------------------------------
// bossHail.js - how a campaign boss fight opens: the boss jumps in a few seconds after you, hails you, and only then the fight begins.
//
//   1. wait    you have the sky to yourself (the enemy is not there yet)
//   2. jump    the boss streaks in ahead of you, its escort right behind it
//   3. open    a big screen unfolds above your crosshair: the boss's ship, turning slowly, and who is calling
//   4. first   their first message, in their radio voice
//   5. card    the picture freezes into a comic panel, and on the music's beat three things slam in: the boss's NAME, their SHIP, the ship's name
//   6. second  back to the live picture for their second message
//   7. close   the screen folds away, and the fight begins
// From 2 on nobody can hurt anybody (ctx.truce) and your guns are quiet from 3 on. HOLD FIRE skips the rest.
// The screen hangs in ctx.view, fixed to your ship like the head-up display, so it never moves against the cockpit (motion sickness).
// Its pictures are painted once, while the mission loads; after that it only moves, so it costs a Quest next to nothing.
//
//   ctx.bossHail = { active, talking, begin(bosses, done), steps(), control(controls, dt), update(dt), end() }
//     begin    objectives.js, as the mission starts: hides the enemy. done() = the fight begins
//     steps    the slow part (pictures), a little at a time: loading.js, by way of objectives.finishBegin
//     control  main.js, each frame: takes your trigger while they talk
// Words: story.js (boss_<sector>). Numbers: CONFIG.run.bossHail. Events: 'bossJump' { boss }, 'bossSlam' { step }, 'bossHail' { on }.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildShipModel } from '../enemies/buildShip.js';
import { createShipPictures } from './shipPicture.js';
import { STORY, storyLines, lineVoice, factionColour } from './story.js';
import { LOOK } from './storyPage.js';
import { INK, LETTERS, SPEECH, rays, dots, burst, inked, wrapSpeech, caption } from '../ui/comic.js';

const Y = new THREE.Vector3(0, 1, 0), DEG = Math.PI / 180, W = 1280, H = 720;
const AT_ONCE = /[?&]once\b/.test(location.search) && !/[?&]hail\b/.test(location.search);   // ?once: straight into the fight, as the test scripts expect (&hail: with the hail after all)
const clamp01 = (x) => Math.max(0, Math.min(1, x));

export function createBossHail(ctx, { scene, clearSpot }) {
  const C = CONFIG.run.bossHail;
  let cur = null;        // the hail under way: { phase, t, bosses, foes, card, lines, done, ... }
  let held = 0, letGo = false;   // how long you have held FIRE; letGo = quiet until the trigger is released

  const flat = (o) => new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, fog: false, depthWrite: false, ...o });
  const canvas = (w, h, paint) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; paint(cv.getContext('2d'));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; cur.textures.push(tex); return tex;
  };

  // ---------------- the screen ----------------
  // One unit = the width of the screen; everything on it is a flat picture, except the ship, which is the real model, small.
  const wide = 2 * C.distance * Math.tan(C.widthDeg / 2 * DEG), tall = H / W;
  function layer(tex, w, h, x, y, z, order, o) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ map: tex, ...o })); m.position.set(x, y, z); m.renderOrder = order; return m;
  }
  function* steps() {
    if (!cur || cur.screen) return;
    const K = cur.card, L = LOOK[K.faction] || LOOK.collective, col = factionColour(K.faction), boss = cur.bosses[0], [px, py] = [W / 2, 330];
    const s = cur.screen = new THREE.Group(); s.name = 'bossHail'; s.visible = false;
    const live = new THREE.Group(), comic = new THREE.Group(); s.add(live, comic);

    // the live picture: the place behind them, in their colours
    const back = canvas(W, H, (g) => {
      const f = g.createRadialGradient(px, py, 40, px, py, 760); f.addColorStop(0, L.back); f.addColorStop(0.55, '#1a1030'); f.addColorStop(1, '#080512'); g.fillStyle = f; g.fillRect(0, 0, W, H);
      let n = 9; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
      g.fillStyle = '#ffffff'; for (let i = 0; i < 170; i++) { g.globalAlpha = 0.25 + rnd() * 0.7; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3); } g.globalAlpha = 1;
    });
    live.add(layer(back, 1, tall, 0, 0, 0, 1, { transparent: false, depthWrite: true })); yield;
    // scan lines, crawling slowly down it
    const lines = canvas(4, 256, (g) => { for (let y = 0; y < 256; y += 8) { g.fillStyle = 'rgba(0,0,0,0.30)'; g.fillRect(0, y, 4, 3); } const f = g.createLinearGradient(0, 60, 0, 200); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.5, 'rgba(255,255,255,0.10)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 60, 4, 140); });
    lines.wrapT = THREE.RepeatWrapping; cur.scan = lines; live.add(layer(lines, 1, tall, 0, 0, 0.002, 2));
    // who is calling (top), and the two messages (bottom)
    live.add(layer(canvas(W, 90, (g) => {
      g.fillStyle = 'rgba(8,5,18,0.82)'; g.fillRect(0, 0, W, 90); g.fillStyle = col; g.fillRect(0, 84, W, 6);
      g.textBaseline = 'middle'; g.font = `50px ${LETTERS}`; g.fillStyle = col; g.fillText('INCOMING HAIL', 30, 44);
      g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText(K.speaker, W - 30, 44);
    }), 1, 90 / W, 0, tall / 2 - 45 / W, 0.2, 6)); yield;
    cur.said = cur.lines.map((text) => {
      const m = layer(canvas(W, 210, (g) => {
        g.fillStyle = 'rgba(8,5,18,0.86)'; g.fillRect(0, 0, W, 210); g.fillStyle = col; g.fillRect(0, 0, W, 6);
        let size = 50, rows; do rows = wrapSpeech(g, text, W - 270, size); while (rows.length * size * 1.2 > 160 && (size -= 2) > 30);
        g.font = `bold ${size}px ${SPEECH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
        rows.forEach((r, i) => g.fillText(r, W / 2, 98 + (i - (rows.length - 1) / 2) * size * 1.2));
      }), 1, 210 / W, 0, -tall / 2 + 105 / W, 0.21, 6);
      m.visible = false; live.add(m); return m;
    });
    yield;
    // their ship: the real model, fitted into the middle of the picture
    const model = buildShipModel(boss.cls, { color: CONFIG.foeColors[0], faction: boss.faction && boss.faction !== 'collective' ? boss.faction : null, paint: boss.faction });
    model.root.visible = true; model.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model.root), r = box.getSize(new THREE.Vector3()).length() / 2;
    model.root.position.copy(box.getCenter(new THREE.Vector3())).negate();
    model.root.traverse((o) => { if (o.material && o.material.emissive && o.material.color) { o.material.emissive.copy(o.material.color).multiplyScalar(C.shipGlow); } });   // (lit from within a little: the sun may be behind you)
    cur.model = new THREE.Group(); cur.model.add(model.root); cur.model.scale.setScalar(C.shipSize / 2 / r); const deep = new THREE.Group(); deep.scale.z = C.shipFlat; deep.position.set(0, 0.045, C.shipSize / 2 * C.shipFlat + 0.01); deep.add(cur.model); live.add(deep); yield;   // (flattened, like a relief: it stays behind the words)

    // the comic panel: a burst in the faction's colours
    cur.panel = layer(canvas(W, H, (g) => {
      g.fillStyle = L.back; g.fillRect(0, 0, W, H); rays(g, px, py + 20, L.ray);
      dots(g, 0, 0, W, H, 18, L.dot, (x, y) => (Math.hypot(x - px, y - py) - 330) / 400);
      burst(g, px + 14, py + 40, 270, 420, 15, INK, 11); burst(g, px, py + 24, 260, 405, 15, '#fffbe8', 11);
      g.strokeStyle = INK; g.lineWidth = 26; g.strokeRect(0, 0, W, H);
    }), 1, tall, 0, 0, 0.02, 10); comic.add(cur.panel); yield;
    // the three things that slam in, each a little nearer to you than the last
    const name = layer(canvas(1100, 260, (g) => { g.translate(550, 130); g.rotate(-0.045); g.textAlign = 'center'; inked(g, K.speaker, 0, 0, 190, ...L.name, 1000); }), 1100 / W, 260 / W, -0.02, 0.2, 0.1, 13);
    const pic = createShipPictures(ctx, 960, 600).get(boss.cls, boss.faction || null);
    const ship = layer(canvas(960, 600, (g) => { if (!pic) return; g.shadowColor = 'rgba(13,7,22,0.6)'; g.shadowOffsetX = 12; g.shadowOffsetY = 14; g.drawImage(pic, 0, 0); }), 900 / W, 562 / W, 0, 0, 0.06, 12); yield;
    const title = layer(canvas(1100, 260, (g) => {
      g.save(); g.translate(550, 90); g.rotate(-0.03); g.textAlign = 'center'; inked(g, K.hail.ship, 0, 0, 130, '#ffc0a0', '#ff3b2f', 1000); g.restore();
      g.font = `bold 40px ${SPEECH}`; const w = g.measureText(K.hail.tag).width; caption(g, K.hail.tag, 550 - w / 2 - 20, 186, 40);
    }), 1100 / W, 260 / W, 0.02, -0.18, 0.14, 14);
    cur.slams = [name, ship, title]; comic.add(...cur.slams); yield;
    cur.flash = layer(null, 1, tall, 0, 0, 0.2, 20, { color: 0xffffff, opacity: 0 }); s.add(cur.flash);
    // how to skip it: under the screen, filling up while you hold
    const skip = layer(canvas(512, 72, (g) => { g.font = `bold 48px ${SPEECH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = 10; g.lineJoin = 'round'; g.strokeText('HOLD FIRE TO SKIP', 256, 36); g.fillText('HOLD FIRE TO SKIP', 256, 36); }), 0.24, 0.24 * 72 / 512, -0.38, -tall / 2 - 0.032, 0, 6);
    cur.bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.008).translate(0.5, 0, 0), flat({ color: 0xffd34a })); cur.bar.position.set(-0.5, -tall / 2 - 0.054, 0); cur.bar.scale.x = 0.0001;
    s.add(skip, cur.bar);
    // a frame, so that it reads as a screen
    for (const [w, h, x, y] of [[1.02, 0.012, 0, tall / 2 + 0.004], [1.02, 0.012, 0, -tall / 2 - 0.004], [0.012, tall + 0.02, -0.504, 0], [0.012, tall + 0.02, 0.504, 0]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ color: col, transparent: false, depthWrite: true })); m.position.set(x, y, 0.004); m.renderOrder = 1; s.add(m); }

    cur.live = live; cur.comic = comic; comic.visible = false;
    s.scale.setScalar(wide); s.position.set(0, C.distance * Math.sin(C.upDeg * DEG), -C.distance * Math.cos(C.upDeg * DEG)); s.rotation.x = C.upDeg * DEG / 2;
    ctx.view.add(s);
    // the flash each ship arrives in
    const glow = canvas(128, 128, (g) => { const f = g.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.25, 'rgba(170,215,255,0.7)'); f.addColorStop(1, 'rgba(90,140,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); });
    cur.flares = cur.foes.map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); m.visible = false; scene.add(m); return { m, t: 9 }; });
    for (const text of cur.lines) { const v = lineVoice(K, text); ctx.radio.prepare(v.voice, v.text); }
  }

  // ---------------- where they arrive ----------------
  // Chosen as they jump: in front of you, whichever way you have turned since (never steeply up or down), somewhere clear that you can see from
  // your seat (failing that, somewhere clear). The escort keeps its places round the boss. No such place: where the mission had put them.
  function place() {
    const P = ctx.ship.position, b = cur.bosses[0].position.clone(), v = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion();
    const was = b.clone().sub(P).setY(0).normalize(), dir = v.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone(), flat = dir.clone().setY(0);
    if (flat.lengthSq() < 0.05) flat.copy(was); flat.normalize(); dir.y = Math.max(-0.2, Math.min(0.2, dir.y)); dir.copy(flat).setY(dir.y).normalize();
    const aims = [0];   // which ways to look for a place, turned this far from straight ahead: the first that has one
    // At a pulsar or the black hole: over towards it, as far as that keeps them well in your view, so that you see both (you start facing it: spawns.js)
    if (CONFIG.world.faceStar && ctx.spawns.toStar(P, v)) {
      const far = flat.angleTo(v), way = Math.sign(flat.z * v.x - flat.x * v.z) || 1, beside = C.besideDeg * DEG, most = C.starDeg * DEG;   // (a little beside it: right in front of the star they are lost in its glare)
      if (far < most) aims.unshift(way * (far + beside));
      aims.unshift(way * Math.min(far - beside, most));
    }
    for (const seen of [true, false]) if (aims.some((a) => arrive(a, seen))) break;
    // Somewhere about `by` from straight ahead that has room for them all (and that you can see from your seat)? Then they go there.
    function arrive(by, seen) {
      const to = dir.clone().applyAxisAngle(Y, by), way = flat.clone().applyAxisAngle(Y, by), side = new THREE.Vector3(-way.z, 0, way.x);
      const turn = new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(way.x, way.z) - Math.atan2(was.x, was.z));   // (the whole group, to face you from there)
      const spots = cur.foes.map((f) => f.position.clone().sub(b).applyQuaternion(turn));
      for (let k = 0; k < 60; k++) {
        const off = Math.tan(C.offDeg * DEG) * Math.sqrt(k / 60), a = k * 2.4;
        at.copy(to).addScaledVector(side, off * Math.cos(a)).addScaledVector(Y, off * Math.sin(a)).normalize().multiplyScalar(C.arriveAt * (1 - 0.02 * (k % 4))).add(P);
        if (seen && ctx.solids && ctx.solids.segmentHit(P, at) >= 0) continue;
        if (!spots.every((s, i) => clearSpot(v.copy(at).add(s), cur.bosses.includes(cur.foes[i]) ? 150 : 40))) continue;
        cur.foes.forEach((f, i) => { f.position.copy(at).add(spots[i]); f.quaternion.premultiply(turn); });
        return true;
      }
      return false;
    }
    q.setFromAxisAngle(Y, C.crossDeg * DEG * (Math.random() < 0.5 ? -1 : 1));   // (across your view: about their own up)
    for (const f of cur.foes) f.quaternion.multiply(q);
  }

  // ---------------- the running order ----------------
  const go = (phase) => { cur.phase = phase; cur.t = 0; };
  const spoken = (i) => {   // -> how long the message stays
    const v = lineVoice(cur.card, cur.lines[i]), secs = ctx.radio.say(v.voice, v.text);
    if (ctx.rhythm && ctx.rhythm.duck) ctx.rhythm.duck(secs, CONFIG.radio.duck);
    cur.said.forEach((m, k) => { m.visible = k === i; });
    return Math.max(secs, C.readBase + cur.lines[i].split(' ').length * C.readWord) + C.readAfter;
  };
  // The next moment for a slam: a beat of the music at least `least` seconds away
  function nextBeat(least) {
    const c = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null; if (!c || !c.started) return least;
    const at = c.t0 + Math.ceil((c.m + least - c.t0) / c.spb) * c.spb; return at - c.m;
  }
  function slam(i) {
    cur.slams[i].visible = true; cur.slamT[i] = 0; cur.flashT = 0;
    ctx.entities.emit('bossSlam', { step: i });
  }
  function fight() {   // the hail is over, or was skipped
    const c = cur; if (!c) return;
    ctx.radio.stop();
    for (const f of c.foes) f.arriveNow();
    const done = c.done; tidy(); done();
  }
  function tidy() {
    if (!cur) return;
    const c = cur; cur = null; ctx.truce = false; held = 0;
    if (c.talked) { letGo = true; ctx.entities.emit('bossHail', { on: false }); }
    for (const x of c.flares || []) { scene.remove(x.m); x.m.material.dispose(); }
    if (c.screen) {
      ctx.view.remove(c.screen); const all = []; c.screen.traverse((o) => { if (o.geometry) all.push(o); });
      for (const o of all) { o.geometry.dispose(); if (!o.userData.inkOutline) o.material.dispose(); o.removeFromParent(); }   // (off their parents, so that the ink look forgets them)
    }
    for (const t of c.textures) t.dispose();
  }

  const api = {
    get active() { return !!cur; },
    get talking() { return !!cur && cur.talked; },
    get phase() { return cur ? cur.phase : null; },   // (for the tests)
    // false = no hail (switched off, or nobody to give it): the fight starts as it always did
    begin(bosses, done) {
      tidy(); letGo = false;
      const sec = ctx.run && ctx.run.data ? ctx.run.sectorDef : null, id = sec && 'boss_' + sec.id, card = id && STORY[id];
      if (!C.on || AT_ONCE || !bosses.length || !card || !card.hail) return false;
      const foes = [...bosses, ...ctx.ships.filter((s) => s !== ctx.player && s.team !== ctx.player.team && !s.out && !bosses.includes(s))];
      cur = { phase: 'wait', t: 0, bosses, foes, card, lines: storyLines(id, ctx.run.data).slice(0, 2), done, textures: [], slamT: [9, 9, 9], flashT: 9, talked: false };
      for (const f of foes) f.stayAway();
      ctx.truce = true;
      return true;
    },
    steps,
    control(controls, dt) {
      const fire = !!controls.fire;
      controls.slow = cur && cur.phase !== 'wait' ? C.slowTo : null;   // (your ship eases off while they talk, or you would be on top of them by the time the fight begins)
      if (letGo) { if (fire) controls.fire = false; else letGo = false; }
      if (!cur || !cur.talked) return;
      held = fire ? held + dt : 0; controls.fire = false;
      if (cur.bar) cur.bar.scale.x = Math.max(0.0001, 0.24 * clamp01(held / C.skipHold));
      if (held >= C.skipHold && cur.phase !== 'close') { ctx.radio.stop(); go('close'); }
    },
    update(dt) {
      if (!cur) return;
      if (!ctx.match.active || ctx.match.over) { tidy(); return; }
      if (ctx.player.dead) { fight(); return; }
      if (!cur.screen) for (const step of steps()) void step;   // (not loaded in steps)
      const c = cur;
      if (c.phase === 'wait' && ctx.arrival && ctx.arrival.active) return;   // (you are still coming out of hyperspace yourself)
      c.t += dt; const t = c.t;
      switch (c.phase) {
        case 'wait': if (t >= C.wait) { place(); go('jump'); c.next = 0; } break;
        case 'jump':
          for (; c.next < c.foes.length && t >= (c.next ? C.escortDelay + (c.next - 1) * C.escortGap : 0); c.next++) {
            const f = c.foes[c.next]; f.jumpIn(C.jumpTime, C.jumpFrom); c.flares[c.next].t = -C.jumpTime; ctx.entities.emit('bossJump', { boss: c.next === 0, position: f.position });
          }
          if (c.next >= c.foes.length && t >= C.jumpHold) { c.talked = true; c.screen.visible = true; ctx.entities.emit('bossHail', { on: true }); go('open'); }
          break;
        case 'open': if (t >= C.openTime + 0.35) { go('first'); c.until = spoken(0); } break;
        case 'first': if (t >= c.until) { go('card'); c.step = 0; c.wait = nextBeat(0.05); } break;
        case 'card':
          if (t < c.wait) break;
          if (c.step === 0) { c.live.visible = false; c.comic.visible = true; for (const m of c.slams) m.visible = false; }
          if (c.step < 3) { slam(c.step); c.wait = t + (c.step === 2 ? C.cardHold : nextBeat(C.slamGap)); c.step++; }
          else { c.comic.visible = false; c.live.visible = true; c.flashT = 0; go('second'); c.until = spoken(1); }
          break;
        case 'second': if (t >= c.until) go('close'); break;
        case 'close': if (t >= C.openTime) { fight(); return; } break;
      }
      // the screen unfolds from a line, and folds back into one
      const k = c.phase === 'open' ? clamp01(c.t / C.openTime) : c.phase === 'close' ? 1 - clamp01(c.t / C.openTime) : 1;
      c.screen.scale.set(wide * clamp01(k * 2), wide * Math.max(0.01, clamp01(k * 2 - 1)), wide);
      c.scan.offset.y = (c.scan.offset.y + dt * 0.12) % 1;
      c.model.rotation.set(0.32, Math.PI * 0.78 + Math.sin(ctx.elapsed * 0.35) * 0.4, 0);
      // slams: from big to their own size in a moment, with a small bounce
      for (let i = 0; i < 3; i++) { const s = c.slamT[i] += dt, u = clamp01(s / C.slamTime); c.slams[i].scale.setScalar(u < 1 ? 1 + (C.slamFrom - 1) * (1 - u * u) : 1 + 0.05 * Math.exp(-(s - C.slamTime) * 14) * Math.cos((s - C.slamTime) * 40)); c.slams[i].material.opacity = 0.3 + 0.7 * u; }
      c.flashT += dt; c.flash.material.opacity = C.flash * clamp01(1 - c.flashT / 0.16); c.flash.visible = c.flash.material.opacity > 0.01;
      c.flares.forEach((x, i) => { x.t += dt; const u = x.t / C.flareTime, k = 1 + x.t / C.jumpTime; x.m.visible = k > 0 && u < 1; if (x.m.visible) { x.m.position.copy(c.foes[i].position); x.m.scale.setScalar(c.foes[i].radius * C.flareSize * Math.max(1, c.foes[i].position.distanceTo(ctx.ship.position) / C.flareNear) * (u < 0 ? 0.35 : 0.6 + 0.6 * u)); x.m.material.opacity = u < 0 ? 0.8 * k : (1 - u) * (1 - u); } });
    },
    end: tidy,
  };
  ctx.bossHail = api;
  return api;
}
