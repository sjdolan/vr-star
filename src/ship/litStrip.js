// ---------------------------------------------------------------------------
// litStrip.js - the beat-pulsing light strip that rides on a structural beam (same glow material as the
// Talon's canopy struts, so it throbs with the music in Rhythm mode). The strip is a thin box laid on the
// side of the beam that faces the pilot (the origin of the ship's interior space), just proud of the skin.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Collects the beams a cockpit builds, then turns the chunky ones into light strips.
export function createBeamLog() {
  const log = [];
  return {
    add(a, b, t) { log.push([a.isVector3 ? a.clone() : V(...a), b.isVector3 ? b.clone() : V(...b), t]); },
    // minT: thinnest beam that gets a strip; skip(a, b): true for beams that should stay dark (floor frames etc.)
    strips(minT = 0.07, skip = null, eye = V(0, 0, 0), lift = 0.5) {
      const out = [];
      for (const [a, b, t] of log) {
        if (t < minT || (skip && skip(a, b, t))) continue;
        const len = a.distanceTo(b); if (len < 0.15) continue;
        const dir = b.clone().sub(a).normalize(), mid = a.clone().add(b).multiplyScalar(0.5);
        const toEye = eye.clone().sub(mid); toEye.addScaledVector(dir, -toEye.dot(dir));   // the part of "toward the pilot" across the beam
        if (toEye.lengthSq() < 1e-6) continue;
        toEye.normalize();
        const w = Math.min(0.02, t * 0.22);
        const g = new THREE.BoxGeometry(w, w, len * 0.94);
        const up = Math.abs(dir.y) > 0.98 ? V(0, 0, 1) : V(0, 1, 0);
        const m = new THREE.Matrix4().lookAt(b, a, up);
        g.applyMatrix4(m.setPosition(mid.addScaledVector(toEye, t * lift + w * 0.3)));
        out.push(g);
      }
      return out;
    },
  };
}
