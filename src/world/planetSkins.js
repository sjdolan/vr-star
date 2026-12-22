// ---------------------------------------------------------------------------
// planetSkins.js - the surfaces of the newer worlds, painted once into a small texture like the first two (planet.js).
//   gas   GAS GIANT     amber, cream and rust cloud bands with a great red storm
//   lava  LAVA WORLD    black crust; the texture's alpha is heat, and the shader draws glowing cracks where it is hot
//   city  NEON CITY     a night-side world covered in city; alpha = how built-up, the shader draws streets and windows
//   moon  CRYSTAL MOON  a pale violet airless moon full of craters, with glowing teal rifts (alpha)
// Each: { paint(w, h), clouds, stretch, mode (0 plain, 1 cracks, 2 city, 3 craters + cracks), glowA, glowB, day (how much sunlight it gets) }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { fbm, vnoise, mix3, clamp01 } from './planet.js';

// Runs at(nx, ny, nz, lon, col) for every texel (a point on the unit ball); it fills col (0..255) and returns alpha 0..1.
function paint(w, h, at) {
  const data = new Uint8Array(w * h * 4), col = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const lat = ((y + 0.5) / h - 0.5) * Math.PI, ny = Math.sin(lat), cr = Math.cos(lat);   // row 0 = the south pole
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, i = (y * w + x) * 4;
      const a = at(cr * Math.cos(lon), ny, cr * Math.sin(lon), lon, col);
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * clamp01(a));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

function gas(w, h) {
  const rust = [142, 66, 38], amber = [206, 132, 70], cream = [240, 214, 168], white = [252, 240, 220], brown = [92, 46, 36], red = [186, 58, 34];
  const storms = [[0.312, 3.04, 0.05, 0.085, red], [0.5, 3.6, 0.04, 0.1, white], [0.66, 5.8, 0.03, 0.08, white], [-0.3, 1.2, 0.05, 0.13, white]];   // sin(lat), lon, half-height, half-width, colour. The first lies just ahead of the start
  return paint(w, h, (nx, ny, nz, lon, col) => {
    const turb = fbm(nx * 4 + 9, ny * 7, nz * 4, 4) - 0.5;
    const b = 0.5 + 0.5 * Math.sin(ny * 26 + turb * 5) * Math.cos(ny * 9 + 0.8 + turb), fine = Math.sin(ny * 120 + turb * 16);
    const k = clamp01(b + 0.1 * fine);
    mix3(col, rust, amber, clamp01(k * 2)); mix3(col, col, cream, clamp01((k - 0.5) * 2.2)); mix3(col, col, brown, clamp01((0.16 - k) * 4) * 0.8);
    mix3(col, col, brown, clamp01((Math.abs(ny) - 0.86) * 5) * 0.5);
    let haze = clamp01((fbm(nx * 2 + 4, ny * 16, nz * 2, 4) - 0.5) * 2.2) * 0.6;
    for (const [sl, so, a1, a2, tone] of storms) {
      const dl = Math.atan2(Math.sin(lon - so), Math.cos(lon - so)), e = ((ny - sl) / a1) ** 2 + (dl / a2) ** 2;
      if (e > 2) continue;
      const swirl = 0.8 + 0.35 * Math.sin(Math.sqrt(e) * 9 - Math.atan2((ny - sl) / a1, dl / a2) * 2 + turb * 8);
      if (e > 1.1) mix3(col, col, cream, clamp01(2 - e) * 0.7); else { mix3(col, col, tone, clamp01((1.3 - e) * 2)); for (let j = 0; j < 3; j++) col[j] = Math.min(255, col[j] * swirl); haze *= 0.3; }
    }
    return haze;
  });
}

function lava(w, h) {
  const crust = [30, 24, 26], ash = [66, 54, 54], rust = [84, 40, 30];
  return paint(w, h, (nx, ny, nz, lon, col) => {
    const n = fbm(nx * 3 + 2, ny * 3, nz * 3, 5), m = fbm(nx * 7 - 3, ny * 7, nz * 7 + 5, 4);
    mix3(col, crust, ash, clamp01((n - 0.42) * 4)); mix3(col, col, rust, clamp01((m - 0.55) * 4) * 0.7);
    const ridge = 1 - Math.abs(2 * fbm(nx * 4 + 30, ny * 4, nz * 4, 4) - 1);   // long rifts, and seas of lava in the low ground
    return clamp01((ridge - 0.86) * 7) * 0.65 + clamp01((0.43 - n) * 9) + 0.1;
  });
}

function city(w, h) {
  const land = [20, 18, 36], park = [14, 30, 34], sea = [6, 8, 26];
  return paint(w, h, (nx, ny, nz, lon, col) => {
    const n = fbm(nx * 2.4 + 8, ny * 2.4, nz * 2.4, 5), m = fbm(nx * 9, ny * 9 + 4, nz * 9, 3);
    const wet = clamp01((0.44 - n) * 22);
    mix3(col, land, park, clamp01((m - 0.55) * 6)); mix3(col, col, sea, wet);
    return (0.45 + 0.75 * clamp01((m - 0.38) * 3)) * (1 - wet);
  });
}

function moon(w, h) {
  const dark = [92, 82, 124], pale = [186, 176, 214], white = [232, 226, 248];
  const cr = [];   // craters: direction, angular radius (many small, a few huge)
  for (let i = 0; i < 230; i++) { const y = 2 * ((i * 0.618034) % 1) - 1, a = i * 2.39996 + 5 * vnoise(i * 3.1, 0.5, 2.5), r = Math.sqrt(1 - y * y); cr.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.018 + 0.16 * Math.pow(vnoise(i * 7.3, 4.5, 1.5), 5) * 3]); }
  return paint(w, h, (nx, ny, nz, lon, col) => {
    const n = fbm(nx * 2.6, ny * 2.6 + 7, nz * 2.6, 5);
    let s = clamp01((n - 0.36) * 3.2);
    for (const [cx, cy, cz, rad] of cr) {
      const dot = nx * cx + ny * cy + nz * cz; if (dot < 1 - rad * rad * 0.9) continue;
      const e = Math.acos(Math.min(1, dot)) / rad;
      if (e < 0.82) s = s * 0.55 + 0.05; else if (e < 1.05) s = Math.min(1.25, s + 0.5 * (1 - Math.abs(e - 0.93) / 0.12)); else if (e < 1.3) s += 0.12 * (1.3 - e);
    }
    mix3(col, dark, pale, clamp01(s)); mix3(col, col, white, clamp01(s - 1) * 2);
    const ridge = 1 - Math.abs(2 * fbm(nx * 2.2 + 50, ny * 2.2, nz * 2.2, 4) - 1);
    return clamp01((ridge - 0.93) * 12) * 0.7;
  });
}

export const SKINS = {
  gas: { paint: gas, clouds: 0.35, stretch: [0.35, 3.5] },
  lava: { paint: lava, clouds: 0, mode: 1, glowA: [0.55, 0.05, 0.0], glowB: [1.0, 0.42, 0.06], day: 0.55 },
  city: { paint: city, clouds: 0, mode: 2, glowA: [0.05, 0.62, 0.95], glowB: [0.95, 0.12, 0.62], day: 0.35 },
  moon: { paint: moon, clouds: 0, mode: 3, glowA: [0.0, 0.12, 0.16], glowB: [0.12, 0.75, 0.8], day: 1 },
};
