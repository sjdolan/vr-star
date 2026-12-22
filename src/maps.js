// ---------------------------------------------------------------------------
// maps.js - the arenas you can pick in the lobby (N key, Xbox Start, Quest left stick click, or click).
//
// A map is a set of CONFIG changes for the world (rocks, wrecks, the station, the big body below you,
// the light). Only the world sections listed in WORLD_SECTIONS may change; everything else is untouched.
// world/world.js puts the base values back, lays the chosen map's values on top, and rebuilds the world.
//
//   orbit    PLANET ORBIT   low orbit over a blue-green planet, the cube station with six tunnels (the original arena)
//   ice      ICE GIANT      low orbit over a banded cyan ice giant with rings; ice asteroids; a huge drum station, no tunnels
//   neutron  NEUTRON STAR   just above a neutron star's glowing accretion disk: many wrecks and rocks, no station
// ---------------------------------------------------------------------------

export const WORLD_SECTIONS = ['world', 'planet', 'station', 'asteroids', 'hulks', 'arches', 'debris'];

export const MAPS = {
  orbit: {
    label: 'PLANET ORBIT',
    blurb: 'blue planet, tunnel station',
    config: {},
  },

  ice: {
    label: 'ICE GIANT',
    blurb: 'ringed ice giant, drum station',
    config: {
      world: {
        asteroidCount: 46,
        sunDir: [-0.62, 0.42, -0.66],
        light: { sun: 0xeaf4ff, sunIntensity: 2.4, sky: 0x7fb8d8, ground: 0x10202c, hemi: 0.85, glow: 0xe6f4ff, glowSize: 800 },
      },
      planet: {
        palette: 'ice',
        radius: 160000,
        visualScale: 0.04,
        startAlt: 1300,
        direction: [-0.15, -0.97, 0.2],
        tilt: 0.25, spin: 1.9,
        atmosphereColor: 0x5fd8ff,
        cloudColor: [0.78, 0.92, 0.96],
        warnText: 'ENTERING THE CLOUD TOPS',
        rings: { inner: 1.45, outer: 2.35, lat: 21, azimuth: 35, color: [0.72, 0.88, 1.0] },
      },
      station: { kind: 'cylinder', position: [-520, 360, -1250], radius: 420, keepOut: 120 },
      asteroids: { style: 'ice', color: [0.54, 0.35, 0.62, 0.25], scaleMin: 14, scaleMax: 58 },
      hulks: { count: 14, clusters: 6 },
      arches: { count: 6 },
    },
  },

  neutron: {
    label: 'NEUTRON STAR',
    blurb: 'plasma disk, dense wrecks',
    config: {
      world: {
        asteroidCount: 64,
        sunDir: [0.82, -0.03, -0.57],
        light: { sun: 0xd8e6ff, sunIntensity: 3.0, sky: 0x1c2244, ground: 0xb05420, hemi: 0.8, glow: 0xcfe2ff, glowSize: 900 },
      },
      planet: {
        kind: 'disk',
        startAlt: 1300,
        visualScale: 0.02,
        warnText: 'PLASMA STREAM',
        atmosphereColor: 0xff8a3a,
        disk: { distance: 42000, inner: 9000, outer: 260000, spin: 1 },
      },
      station: { kind: 'none' },
      asteroids: { color: [0.04, 0.22, 0.2, 0.18], scaleMin: 14, scaleMax: 66 },
      hulks: { count: 24, clusters: 11, perClusterMin: 3, perClusterMax: 5, greebles: 70 },
      arches: { count: 9 },
      debris: { plates: 18, beams: 16, chunks: 26 },
    },
  },
};

// --- Campaign-only maps (phase 5b: faction sectors). Not in the lobby's MAP picker (campaign: true). ---
const deep = (a, b) => { const o = JSON.parse(JSON.stringify(a)); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? deep(o[k], v) : v; return o; };
const derive = (from, extra) => ({ ...extra, config: deep(MAPS[from].config, extra.config) });

//   garrison  GARRISON ORBIT   the Authority's sector: Planet Orbit with NO station (it pulls the AI in) and more cover in its place
MAPS.garrison = derive('orbit', {
  label: 'GARRISON ORBIT', blurb: 'Authority blockade over the blue planet', campaign: true,
  config: {
    world: { asteroidCount: 52 },
    station: { kind: 'none' },
    hulks: { count: 24, clusters: 10, perClusterMin: 3, perClusterMax: 5, greebles: 90 },
    arches: { count: 10 },
    debris: { plates: 18, beams: 16, chunks: 26 },
  },
});
//   pulsar_<faction>  every sector boss is fought at a pulsar: the Neutron Star map, its jets sweeping round, tinted for the owner
const PULSAR_TINT = {
  syndicate: { disk: [1.5, 1.1, 0.25], mix: 0.55, jet: [0.62, 1.0, 0.25], sun: 0xf0ffd8, glow: 0xe8ffc0 },   // hazard yellow plasma, green neon jets
  choir:     { disk: [0.9, 0.45, 1.7], mix: 0.85, jet: [0.8, 0.55, 1.0], sun: 0xeee0ff, glow: 0xe4d0ff },    // violet plasma, violet jets (gold trim is on their ships)
  authority: { disk: [1.5, 0.9, 0.35], mix: 0.4, jet: [0.55, 0.7, 1.0], sun: 0xfff0d8, glow: 0xffe8c0 },   // amber plasma, navy-blue jets
};
for (const [fac, T] of Object.entries(PULSAR_TINT)) {
  MAPS['pulsar_' + fac] = derive('neutron', {
    label: 'PULSAR', blurb: `the ${fac} pulsar`, campaign: true,
    config: {
      world: { light: { sun: T.sun, glow: T.glow } },
      planet: { warnText: 'PULSAR PLASMA', disk: { distance: 42000, inner: 9000, outer: 260000, spin: 1, tint: T.disk, tintMix: T.mix, jetTint: T.jet, sweep: { tiltDeg: 24, period: 9 } } },
    },
  });
}
//   core  THE CORE   the black hole at the galaxy's centre: a dark disk with a white-hot rim, and its jet swinging like a metronome
MAPS.core = derive('neutron', {
  label: 'THE CORE', blurb: 'the black hole at the galactic centre', campaign: true,
  config: {
    world: { asteroidCount: 40, light: { sun: 0xd8d0ff, sunIntensity: 2.2, sky: 0x241a40, ground: 0x6a2a60, hemi: 0.75, glow: 0x000000, glowSize: 10 } },
    planet: { warnText: 'EVENT HORIZON', atmosphereColor: 0xc070ff,
      disk: { distance: 52000, inner: 16000, outer: 300000, spin: 1.4, tint: [1.0, 0.7, 1.6], tintMix: 0.6, jetTint: [0.9, 0.75, 1.0], hole: true, metronome: { swingDeg: 38, period: 5.7 } } },
    hulks: { count: 20, clusters: 9 },
    arches: { count: 8 },
  },
});

export const MAP_KEYS = Object.keys(MAPS).filter((k) => !MAPS[k].campaign);   // (the lobby picker: campaign maps stay out)
