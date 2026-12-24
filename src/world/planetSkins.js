// ---------------------------------------------------------------------------
// planetSkins.js - the surfaces of the newer worlds, and how the shader in planet.js shows them.
//   gas   GAS GIANT     amber, cream and rust cloud bands with a great red storm
//   lava  LAVA WORLD    black crust; the texture's alpha is heat, and the shader draws glowing cracks where it is hot
//   city  NEON CITY     a night-side world covered in city; alpha = how built-up, the shader draws streets and windows
//   moon  CRYSTAL MOON  a pale violet airless moon full of craters, with glowing teal rifts (alpha)
// They are painted in planetPaint.js. Each: { clouds, stretch, mode (0 plain, 1 cracks, 2 city, 3 craters + cracks), glowA, glowB, day (how much sunlight it gets) }
// ---------------------------------------------------------------------------
export const SKINS = {
  gas: { clouds: 0.35, stretch: [0.35, 3.5] },
  lava: { clouds: 0, mode: 1, glowA: [0.55, 0.05, 0.0], glowB: [1.0, 0.42, 0.06], day: 0.55 },
  city: { clouds: 0, mode: 2, glowA: [0.05, 0.62, 0.95], glowB: [0.95, 0.12, 0.62], day: 0.35 },
  moon: { clouds: 0, mode: 3, glowA: [0.0, 0.12, 0.16], glowB: [0.12, 0.75, 0.8], day: 1 },
};
