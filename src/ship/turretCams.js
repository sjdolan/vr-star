// ---------------------------------------------------------------------------
// turretCams.js - two little video windows on the corvette's bridge (upper left = dorsal turret, upper right = ventral)
// showing what each turret is looking at, so the pilot can see what they cover. Each is a second, tiny render of the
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
    // overlay: crosshair, blind-spot label
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 192;
    const g2 = cv.getContext('2d'); g2.strokeStyle = '#7dff6b'; g2.lineWidth = 2; g2.beginPath(); g2.arc(128, 96, 14, 0, 7); g2.moveTo(128, 70); g2.lineTo(128, 82); g2.moveTo(128, 110); g2.lineTo(128, 122); g2.moveTo(102, 96); g2.lineTo(114, 96); g2.moveTo(142, 96); g2.lineTo(154, 96); g2.stroke();
    g2.font = 'bold 20px system-ui, sans-serif'; g2.fillStyle = '#ff9d2e'; g2.fillText(d.label + ' TURRET', 8, 22);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const over = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    over.position.z = 0.006;
    g.add(frame, screen, over);
    root.add(g);
    return { d, target, g };
  });
  root.visible = false;
  let acc = 0, which = 0;
  return {
    root,
    // call once a frame, before the main render
    render(dt) {
      const show = ctx.shipClass === 'corvette' && ctx.turrets && !ctx.seats.gunner && ctx.game.state === 'playing';
      root.visible = show;
      if (!show) return;
      acc += dt;
      if (acc < 1 / C.fps) return;
      acc = 0;
      const p = panels[which]; which = (which + 1) % panels.length;
      const t = ctx.turrets.byId[p.d.id];
      // camera at the turret's eye, looking along its aim (in the ship's frame, then into the world)
      v.set(t.base.x, t.base.y + t.up * CONFIG.turrets.eyeLift[t.up > 0 ? 0 : 1], t.base.z);
      cam.position.copy(ship.localToWorld(v.clone()));
      e.set(t.up * t.el, -t.az, 0, 'YXZ'); q.setFromEuler(e);
      cam.quaternion.copy(ship.quaternion).multiply(q);
      cam.updateMatrixWorld(true);
      const xr = renderer.xr.enabled, prev = renderer.getRenderTarget();
      renderer.xr.enabled = false;
      root.visible = false;                       // (the windows must not show up in each other)
      renderer.setRenderTarget(p.target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      renderer.xr.enabled = xr;
      root.visible = true;
    },
  };
}
