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

export const MAP_KEYS = Object.keys(MAPS);
