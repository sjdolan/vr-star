// ---------------------------------------------------------------------------
// hyperspace.js - the tunnel you travel through between two campaign missions.
//
//   You enter it through the jump gate at the end of a mission (run/departure.js), it stays round your cockpit behind the results, the sector map and
//   the loading of the next mission (loading.js), and you drop out of it where that mission starts.
//   ctx.hyper = { on, object, travelling(), enter(), update(dt) }   update decides every frame from what the game is doing; only enter() is called by hand.
//   ctx.arrival.active = you are still in it, or just dropping out of it.
//
// It hangs on the ship and never turns against it, so your cockpit and the tunnel's middle stand still (VR comfort): only the streaks move, straight past.
// The tunnel is solid and close, so it simply hides the arena behind it. Two layers: the wall, and thin light streaks inside it. On arrival the
// wall is gone behind a short veil of colour, and the streaks slow down and fade.
// Tuning: CONFIG.hyperspace.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const W = 512, H = 1024;
// Long streaks on a tile that repeats without a seam (across and along).
function streaks(count, back, ink) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); if (back) { g.fillStyle = back; g.fillRect(0, 0, W, H); } g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = Math.random() * W, y = Math.random() * H, len = H * (0.12 + 0.4 * Math.random()), w = 1.5 + 5 * Math.random() ** 2, color = CONFIG.hyperspace.colors[i % CONFIG.hyperspace.colors.length];
    for (const dx of [-W, 0, W]) for (const dy of [-H, 0]) for (const [style, wide] of ink ? [['#0d0716', w + 5], [color, w]] : [[color, w * 0.6]]) {
      g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx, y + dy + len); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function createHyperspace(ctx, { ship, fade, audio }) {
  const C = CONFIG.hyperspace, T = C.tunnel;
  const object = new THREE.Group(); object.name = 'hyperspace'; ship.add(object);
  const flat = (o) => new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false, fog: false, ...o });
  const tube = (r, mats, open) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, T.length, 32, 1, open).rotateX(-Math.PI / 2), mats); m.frustumCulled = false; m.userData.noInk = true; object.add(m); return m; };
  const wallTex = streaks(T.streaks, T.back, true), lightTex = streaks(T.lights, '#000000', false);
  wallTex.repeat.set(2, T.length / T.tile); lightTex.repeat.set(1, T.length / T.tile);
  const cap = flat({ color: T.end });
  const wall = tube(T.radius, [flat({ map: wallTex }), cap, cap], false);
  const lights = tube(T.radius * 0.6, flat({ map: lightTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), true);
  wall.visible = lights.visible = false;
  let on = false, speed = 0, leaving = 0;

  // On your way between two missions of a campaign (from the moment you leave the hangar for the first, until it is over)?
  const met = () => !!(ctx.meeting && ctx.meeting.here);   // (the Fat Cat's place, where a campaign starts: run/arrival.js)
  function travelling() { const d = ctx.run && ctx.run.data; return !!d && !d.trial && !d.over && (met() || d.stats.missions > 0 || !!d.current || d.sectorIdx > 0); }
  function big() { const c = CONFIG.classes.list[ctx.shipClass] || {}; return c.capital ? T.bigScale.capital : ctx.shipClass === 'corvette' || c.base === 'corvette' ? T.bigScale.corvette : 1; }
  const show = (v) => { on = v; wall.visible = v; lights.visible = v; lights.material.opacity = 1; };

  const hyper = {
    object,
    get on() { return on; }, travelling,
    get leaving() { return leaving; },
    enter() { if (on) return; show(true); leaving = 0; speed = T.speed.jump; audio.hyperspace(true); },
    update(dt) {
      const loading = ctx.loading && ctx.loading.busy, state = ctx.game && ctx.game.state;
      const want = C.enabled && (loading ? ctx.loading.hyper : state === 'run' && travelling() && !met() && !(ctx.flightDeck && ctx.flightDeck.docked));
      if (want && !on) {
        if (loading) { hyper.enter(); fade.set(1, C.veil.color); fade.go({ alpha: 0, color: C.veil.color, seconds: C.veil.out }); } else { show(true); leaving = 0; speed = T.speed.menu; }
      } else if (!want && on) {
        show(false);
        if (state === 'playing' || met()) { leaving = C.arrive; lights.visible = true; speed = T.speed.load; audio.hyperspace(false); }
      }
      if (leaving > 0) {
        leaving = state === 'playing' || met() ? Math.max(0, leaving - dt) : 0;
        const k = leaving / C.arrive; speed = T.speed.load * k; lights.material.opacity = k * k; lights.visible = leaving > 0;
      }
      if (!on && !leaving) return;
      if (on) speed += ((loading ? T.speed.load : T.speed.menu) - speed) * (1 - Math.exp(-dt * T.ease));
      object.scale.setScalar(big());
      wallTex.offset.y = (wallTex.offset.y + speed * dt / T.tile) % 1; lightTex.offset.y = (lightTex.offset.y + 1.7 * speed * dt / T.tile) % 1;
    },
  };
  ctx.hyper = hyper;
  ctx.arrival = { get active() { return on || leaving > 0; } };   // still in the tunnel, or dropping out of it: a mission's opening scene waits for this
  return hyper;
}
