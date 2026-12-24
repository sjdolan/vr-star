// ---------------------------------------------------------------------------
// farDepth.js - the last lines of a fragment shader for things that reach far beyond the camera's range (12 km): it writes their TRUE
// depth, and what lies past 6 km is squeezed into the last sliver of the depth range, so near parts still hide far ones.
// The shader needs: uniform mat4 projectionMatrix, uniform float uScale, varying vec3 vVp (the point in view space, at the drawn scale).
// ---------------------------------------------------------------------------
export const FAR_DEPTH = `  float zt = vVp.z / uScale, zc = max(zt, -6000.0);
  float dep = (projectionMatrix[2][2] * zc + projectionMatrix[3][2]) / (-zc) * 0.5 + 0.5;
  if (zt < -6000.0) dep += (1.0 - dep) * (1.0 + 6000.0 / zt);
  gl_FragDepth = clamp(dep, 0.0, 1.0);`;
