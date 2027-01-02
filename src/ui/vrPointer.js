// ---------------------------------------------------------------------------
// vrPointer.js - a laser from the right Quest controller for the menus (lobby, pause).
//
// While a menu panel is up, a thin beam comes out of the right controller. Where it touches the panel a dot shows,
// the item under it is highlighted, and pulling the right trigger clicks there (like the mouse on a PC).
// When the beam is on a panel the trigger is used for that click only (it does not also count as "A").
// Pointing away from the panel, the trigger works as A (clicks the highlighted thing).
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function createVRPointer({ xrInput, targets }) {
  const MAX = 4;   // metres of beam when it hits nothing
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x7ff6ff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  const line = new THREE.Line(lineGeo, lineMat);
  line.renderOrder = 5100; line.frustumCulled = false; line.visible = false;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  dot.renderOrder = 5101; dot.frustumCulled = false; dot.visible = false;
  let host = null;   // the controller the beam is attached to
  let scene = null;

  const ray = new THREE.Raycaster();
  const origin = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion();
  let rtWas = true;

  function hide() { line.visible = false; dot.visible = false; }

  return {
    // Every frame, after the input is read and before the menus update. Returns true if the beam is on a panel.
    update(controls, inVR) {
      const c = inVR && xrInput.byHand('right');
      const target = targets.find((t) => t.active());
      if (!c || !target) { hide(); rtWas = true; return false; }
      if (host !== c) { if (host) host.remove(line); c.add(line); host = c; }
      let top = c; while (top.parent) top = top.parent; if (scene !== top) { scene = top; scene.add(dot); }   // (the arena, or the hangar)
      c.updateMatrixWorld(true);
      target.panel.updateMatrixWorld(true);
      c.getWorldPosition(origin);
      c.getWorldQuaternion(q);
      dir.set(0, 0, -1).applyQuaternion(q);
      ray.set(origin, dir);
      const hit = ray.intersectObject(target.panel)[0];
      line.visible = true;
      const rt = !!(controls.xr && controls.xr.rt);
      if (!hit || !hit.uv) {
        line.scale.set(1, 1, MAX); dot.visible = false;
        rtWas = rt;
        return false;
      }
      line.scale.set(1, 1, hit.distance);
      dot.visible = true; dot.position.copy(hit.point); dot.scale.setScalar(Math.max(0.004, hit.distance * 0.008));
      const p = { x: hit.uv.x * target.W, y: (1 - hit.uv.y) * target.H };
      target.hover(p);
      if (rt && !rtWas) { target.click(p); xrInput.pulse('right', 0.3, 25); }
      rtWas = rt;
      // the trigger was used for this click: it must not also count as A / fire in the menus
      controls.menuA = !!controls.xr.a;
      controls.fire = false;
      return true;
    },
  };
}
