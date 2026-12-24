// ---------------------------------------------------------------------------
// turretCams.js - two little video windows on a big ship's bridge showing what its turrets are looking at, so the pilot
// can see what they cover. Corvette: dorsal (left) and ventral (right). Destroyers (4-6 turrets): the two windows
// follow the turrets that are busiest (firing, then holding a target), each labelled with its turret. Each is a second, tiny render of the
// scene from the turret's eye, along its current aim, at a low refresh rate (CONFIG.turrets.cam) to stay cheap.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createTurretCams({ renderer, scene, ship, ctx }) {
  const C = CONFIG.turrets.cam;
  const root = new THREE.Group(); root.name = 'turretCams'; ship.add(root);
  const defs = [{ id: 'dorsal', x: -0.98, label: 'DORSAL' }, { id: 'ventral', x: 0.98, label: 'VENTRAL' }];
  const cam = new THREE.PerspectiveCamera(C.fov, C.width / C.height, 0.3, 4000);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const frameMat = new THREE.MeshBasicMaterial({ color: 0x1a2430 });
  const panels = defs.map((d, i) => {
    const target = new THREE.WebGLRenderTarget(C.width, C.height);
    const g = new THREE.Group();
    g.position.set(d.x, 0.74, -0.98); g.rotation.y = -Math.sign(d.x) * 0.5; g.rotation.x = -0.12;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(C.panelWidth, C.panelWidth * C.height / C.width), new THREE.MeshBasicMaterial({ map: target.texture, toneMapped: false }));
    screen.position.z = 0.004;
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(C.panelWidth + 0.03, C.panelWidth * C.height / C.width + 0.03), frameMat);
    // overlay: crosshair, turret label (redrawn when the window switches turret)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 192;
    const g2 = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const label = (name) => {
      g2.clearRect(0, 0, 256, 192);
      g2.strokeStyle = '#7dff6b'; g2.lineWidth = 2; g2.beginPath(); g2.arc(128, 96, 14, 0, 7); g2.moveTo(128, 70); g2.lineTo(128, 82); g2.moveTo(128, 110); g2.lineTo(128, 122); g2.moveTo(102, 96); g2.lineTo(114, 96); g2.moveTo(142, 96); g2.lineTo(154, 96); g2.stroke();
      g2.font = 'bold 20px system-ui, sans-serif'; g2.fillStyle = '#ff9d2e'; g2.fillText(name + ' TURRET', 8, 22);
      tex.needsUpdate = true;
    };
    label(d.label);
    const over = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    over.position.z = 0.006;
    g.add(frame, screen, over);
    root.add(g);
    return { d, target, g, label, shows: d.id };
  });
  const m4 = new THREE.Matrix4(), zero = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0);
  // which turret each window shows: the corvette's two by name; a destroyer's two busiest
  function pick() {
    const T = ctx.turrets.turrets;
    if (ctx.turrets.byId.dorsal && ctx.turrets.byId.ventral) return ['dorsal', 'ventral'];
    const score = (t) => (t.firing ? 2 : 0) + (t.target ? 1 : 0);
    const sorted = [...T].sort((a, b) => score(b) - score(a) || T.indexOf(a) - T.indexOf(b));
    // keep a window on its turret while that one is still as busy as the others (so it does not flicker)
    const keep = panels.map((p) => T.find((t) => t.id === p.shows && score(t) >= score(sorted[1] || t)));
    const out = keep.map((t) => (t ? t.id : null));
    for (const t of sorted) { if (out.includes(t.id)) continue; const i = out.indexOf(null); if (i < 0) break; out[i] = t.id; }
    return out;
  }
  root.visible = false;
  let acc = 0, which = 0;
  return {
    root, target: panels[0].target,   // (loading.js gets its shaders ready: a picture in a window needs its own)
    // call once a frame, before the main render
    render(dt) {
      const show = ctx.classes && ctx.classes.big() && ctx.turrets && !ctx.seats.gunner && ctx.game.state === 'playing'
        && !(ctx.multiview && renderer.xr.isPresenting);   // (both-eyes trial: one-eye renders in a two-eye frame break its shaders)
      root.visible = show;
      if (!show) return;
      acc += dt;
      if (acc < 1 / C.fps) return;
      acc = 0;
      const ids = pick();
      const p = panels[which]; which = (which + 1) % panels.length;
      const id = ids[panels.indexOf(p)] || p.shows;
      const t = ctx.turrets.byId[id];
      if (!t) return;
      if (p.shows !== id) { p.shows = id; p.label(t.label || id.toUpperCase()); }
      // camera at the turret's eye, looking along its aim (in the ship's frame, then into the world)
      v.copy(t.base).addScaledVector(t.U, CONFIG.turrets.eyeLift[t.up >= 0 ? 0 : 1] * (t.scale || 1));
      cam.position.copy(ship.localToWorld(v.clone()));
      if (t.up === 0) { m4.lookAt(zero, t.aim, upV); q.setFromRotationMatrix(m4); }   // flank turret: upright view
      else { e.set(t.up * t.el, -t.az, 0, 'YXZ'); q.setFromEuler(e); }
      cam.quaternion.copy(ship.quaternion).multiply(q);
      cam.updateMatrixWorld(true);
      const xr = renderer.xr.enabled, prev = renderer.getRenderTarget();
      renderer.xr.enabled = false;
      root.visible = false;                       // (the windows must not show up in each other)
      const restore = ctx.ink && ctx.ink.hideOutlines ? ctx.ink.hideOutlines() : null;   // (no ink outlines in a 256 px window: ~40% fewer draw calls)
      renderer.setRenderTarget(p.target);
      renderer.render(scene, cam);
      if (restore) restore();
      renderer.setRenderTarget(prev);
      renderer.xr.enabled = xr;
      root.visible = true;
    },
  };
}
