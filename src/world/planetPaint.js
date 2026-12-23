// ---------------------------------------------------------------------------
// planetPaint.js - paints the surfaces of the worlds into plain pixels (RGBA bytes), one row at a time. No three.js in here, so that
// a worker can do it (planetPaintWorker.js): the crystal moon alone takes a PC about 3 seconds.
//   PAINT[key](w, h)   a job (../steps.js) that returns the pixels. earth, ice, gas, lava, city, moon; and 'detail', the fine
//                      cloud structure every world shares. What the colours and the alpha mean: planetSkins.js and the shader in planet.js.
// ---------------------------------------------------------------------------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

// --- tiny 3D value noise (sampled on the sphere so the texture has no seam) ---
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  return lerp(lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
              lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
function fbm(x, y, z, oct) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 5.1, z * f + i * 9.7); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const mix3 = (out, a, b, t) => { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); };

// Tileable 2D value noise (for the detail texture the shader repeats over the surface).
function pnoise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (a, b) => hash3(((a % per) + per) % per, ((b % per) + per) % per, 3.7);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
function* paintDetail(n) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++, yield) for (let x = 0; x < n; x++) {
    let a = 0.5, per = 4, s1 = 0, s2 = 0, nrm = 0;
    for (let o = 0; o < 6; o++) {
      const nv = pnoise(x / n * per, y / n * per, per);
      s1 += a * nv; s2 += a * Math.abs(nv * 2 - 1); nrm += a; a *= 0.55; per *= 2;
    }
    const i = (y * n + x) * 4;
    const st = (v) => Math.round(255 * clamp01((v - 0.5) * 2.6 + 0.5)); // stretch the contrast: raw noise is a narrow band
    d[i] = st(s1 / nrm); d[i + 1] = st(1 - s2 / nrm); d[i + 2] = 0; d[i + 3] = 255;
  }
  return d;
}

// The world's look: deep blue seas, green and rust continents, ice caps. RGB = surface, A = cloud cover
// (the shader adds fine cloud detail from the tiling texture, so it stays crisp from low orbit).
function* paintTexture(w, h) {
  const data = new Uint8Array(w * h * 4);
  const deep = [8, 44, 108], shallow = [22, 100, 140], beach = [200, 182, 128], green = [58, 112, 60], dry = [128, 118, 72], rock = [112, 98, 92], ice = [240, 246, 255];
  const col = [0, 0, 0], tmp = [0, 0, 0];
  for (let y = 0; y < h; y++, yield) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI, cy = Math.sin(lat), cr = Math.cos(lat);
    const row = h - 1 - y; // texture row 0 is the south pole
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, nx = cr * Math.cos(lon), nz = cr * Math.sin(lon), ny = cy;
      const land = fbm(nx * 2.2 + 3, ny * 2.2, nz * 2.2, 5) + 0.12 * (fbm(nx * 9, ny * 9, nz * 9, 3) - 0.5);
      const sea = 0.565;
      if (land < sea) { mix3(col, deep, shallow, clamp01((land - (sea - 0.14)) / 0.14)); }
      else {
        const e = (land - sea) / 0.25;
        const dryness = fbm(nx * 3 + 40, ny * 3, nz * 3, 3);
        mix3(tmp, green, dry, clamp01((dryness - 0.62) * 3 + Math.abs(ny) * 0.2));
        mix3(col, beach, tmp, clamp01(e * 16));
        mix3(col, col, rock, clamp01((e - 0.6) * 2.5));
      }
      const cap = clamp01((Math.abs(ny) - 0.93 - 0.04 * fbm(nx * 6, ny * 6, nz * 6, 3)) * 12);
      if (cap > 0) mix3(col, col, ice, cap);
      const cl = fbm(nx * 2.6 + 11, ny * 6.5, nz * 2.6 - 7, 5);
      const i = (row * w + x) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * clamp01((cl - 0.42) * 3));
    }
  }
  return data;
}

// The ICE GIANT: no land, just cyan and teal cloud bands that wobble and swirl, a few pale storm ovals,
// darker belts, a whiter polar haze. RGB = band colour, A = high haze (the shader turns it into cloud tops).
function* paintIce(w, h) {
  const data = new Uint8Array(w * h * 4);
  const deep = [22, 86, 122], teal = [52, 150, 168], pale = [150, 214, 226], white = [222, 244, 248], dark = [18, 58, 98];
  const col = [0, 0, 0];
  const storms = [[0.35, 1.2, 0.05, 0.12], [-0.22, 4.1, 0.04, 0.09], [0.12, 2.6, 0.025, 0.06]]; // lat (sin), lon, size lat, size lon
  for (let y = 0; y < h; y++, yield) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI, cy = Math.sin(lat), cr = Math.cos(lat);
    const row = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, nx = cr * Math.cos(lon), nz = cr * Math.sin(lon), ny = cy;
      const turb = fbm(nx * 3 + 5, ny * 3, nz * 3, 4) - 0.5;
      const b = cy * 9 + turb * 1.6 + 0.35 * Math.sin(lon * 3 + cy * 20) * (fbm(nx * 6, ny * 6, nz * 6, 3) - 0.3);
      const fine = Math.sin(cy * 70 + turb * 9 + 2 * (fbm(nx * 12, ny * 30, nz * 12, 3) - 0.5));   // thin bands you can see from low orbit
      const band = clamp01(0.5 + 0.5 * Math.sin(b * 2.3) * Math.cos(b * 0.9 + 1.3) + 0.22 * fine);
      mix3(col, deep, teal, clamp01(band * 1.3));
      mix3(col, col, pale, clamp01((band - 0.55) * 2.2));
      mix3(col, col, dark, clamp01((0.18 - band) * 3) * 0.7);
      mix3(col, col, white, clamp01((Math.abs(cy) - 0.82) * 4) * 0.6);
      let haze = clamp01((fbm(nx * 2 + 21, ny * 14, nz * 2 - 3, 5) - 0.5) * 2.4) * 0.6;
      for (const [sl, so, a1, a2] of storms) {
        let dl = lon - so; dl = Math.atan2(Math.sin(dl), Math.cos(dl));
        const e = ((cy - sl) / a1) ** 2 + (dl / a2) ** 2;
        if (e < 1.6) { const k = clamp01(1.6 - e) * (0.7 + 0.3 * vnoise(nx * 40, ny * 40, nz * 40)); mix3(col, col, white, k); haze = Math.max(haze, k * 0.5); }
      }
      const i = (row * w + x) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * haze);
    }
  }
  return data;
}

// Runs at(nx, ny, nz, lon, col) for every texel (a point on the unit ball); it fills col (0..255) and returns alpha 0..1.
function* paint(w, h, at) {
  const data = new Uint8Array(w * h * 4), col = [0, 0, 0];
  for (let y = 0; y < h; y++, yield) {
    const lat = ((y + 0.5) / h - 0.5) * Math.PI, ny = Math.sin(lat), cr = Math.cos(lat);   // row 0 = the south pole
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, i = (y * w + x) * 4;
      const a = at(cr * Math.cos(lon), ny, cr * Math.sin(lon), lon, col);
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * clamp01(a));
    }
  }
  return data;
}

function* gas(w, h) {
  const rust = [142, 66, 38], amber = [206, 132, 70], cream = [240, 214, 168], white = [252, 240, 220], brown = [92, 46, 36], red = [186, 58, 34];
  const storms = [[0.312, 3.04, 0.05, 0.085, red], [0.5, 3.6, 0.04, 0.1, white], [0.66, 5.8, 0.03, 0.08, white], [-0.3, 1.2, 0.05, 0.13, white]];   // sin(lat), lon, half-height, half-width, colour. The first lies just ahead of the start
  return yield* paint(w, h, (nx, ny, nz, lon, col) => {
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

function* lava(w, h) {
  const crust = [30, 24, 26], ash = [66, 54, 54], rust = [84, 40, 30];
  return yield* paint(w, h, (nx, ny, nz, lon, col) => {
    const n = fbm(nx * 3 + 2, ny * 3, nz * 3, 5), m = fbm(nx * 7 - 3, ny * 7, nz * 7 + 5, 4);
    mix3(col, crust, ash, clamp01((n - 0.42) * 4)); mix3(col, col, rust, clamp01((m - 0.55) * 4) * 0.7);
    const ridge = 1 - Math.abs(2 * fbm(nx * 4 + 30, ny * 4, nz * 4, 4) - 1);   // long rifts, and seas of lava in the low ground
    return clamp01((ridge - 0.86) * 7) * 0.65 + clamp01((0.43 - n) * 9) + 0.1;
  });
}

function* city(w, h) {
  const land = [20, 18, 36], park = [14, 30, 34], sea = [6, 8, 26];
  return yield* paint(w, h, (nx, ny, nz, lon, col) => {
    const n = fbm(nx * 2.4 + 8, ny * 2.4, nz * 2.4, 5), m = fbm(nx * 9, ny * 9 + 4, nz * 9, 3);
    const wet = clamp01((0.44 - n) * 22);
    mix3(col, land, park, clamp01((m - 0.55) * 6)); mix3(col, col, sea, wet);
    return (0.45 + 0.75 * clamp01((m - 0.38) * 3)) * (1 - wet);
  });
}

function* moon(w, h) {
  const dark = [92, 82, 124], pale = [186, 176, 214], white = [232, 226, 248];
  const cr = [];   // craters: direction, angular radius (many small, a few huge)
  for (let i = 0; i < 230; i++) { const y = 2 * ((i * 0.618034) % 1) - 1, a = i * 2.39996 + 5 * vnoise(i * 3.1, 0.5, 2.5), r = Math.sqrt(1 - y * y); cr.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.018 + 0.16 * Math.pow(vnoise(i * 7.3, 4.5, 1.5), 5) * 3]); }
  return yield* paint(w, h, (nx, ny, nz, lon, col) => {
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

export const PAINT = { earth: paintTexture, ice: paintIce, gas, lava, city, moon, detail: paintDetail };
