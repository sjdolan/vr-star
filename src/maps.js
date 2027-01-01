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
//   gas      GAS GIANT      over amber cloud bands and a great red storm, two moons: OPEN, the lightest on obstacles
//   lava     LAVA WORLD     over glowing cracks, twin suns, a shattered moon: spire groves, holed rocks and tunnels, few wrecks
//   neon     NEON CITY      over a city-covered world at night, a striped retro sun: beat gates, mines and cargo wrecks, hardly any rock
//   moon     CRYSTAL MOON   over a violet moon, a huge ringed planet and a nebula: THICK with rocks, spires, tunnels and glowing crystals
//   ring     RING WORLD     over the inside of a ring round its star, the land arching up and over you; a spaceport tower
//   topo     TOPOPOLIS      INSIDE a tube habitat coiled round its star: land and windows all the way round; a hub ring on the axis
//   dyson    DYSON SPHERE   over a half-built shell of steel hexagons, starlight pouring out of the gaps; a panel frame under construction
// ---------------------------------------------------------------------------

export const WORLD_SECTIONS = ['world', 'planet', 'station', 'asteroids', 'hulks', 'arches', 'debris', 'shapes', 'mines', 'gates'];

// Merge b into a copy of a, section by section (used for a map's values over CONFIG's, and for maps made from other maps).
export const deep = (a, b) => { const o = JSON.parse(JSON.stringify(a)); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? deep(o[k], v) : v; return o; };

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
      hulks: { count: 11, clusters: 5 },
      arches: { count: 6 },
      shapes: { crystals: { count: 8, color: 0x6fe8ff } },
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
      hulks: { count: 21, clusters: 10, perClusterMin: 3, perClusterMax: 5, greebles: 70 },
      arches: { count: 9 },
      debris: { plates: 18, beams: 16, chunks: 26 },
      shapes: { crystals: { count: 5, color: 0xffa040 } },
      gates: { count: 2, color: 0x7fb0ff },
    },
  },

  gas: {
    label: 'GAS GIANT',
    blurb: 'open skies, few obstacles',
    config: {
      world: {
        asteroidCount: 16,
        sunDir: [0.6, 0.45, -0.66],
        light: { sun: 0xfff0d8, sunIntensity: 2.7, sky: 0x9a7a66, ground: 0x4a2a18, hemi: 0.85, glow: 0xffe8c0, glowSize: 1000 },
        sky: [
          { kind: 'moon', dir: [-0.55, 0.3, -0.8], size: 17, color: '#d9d2c4', dark: '#6f6a70' },
          { kind: 'moon', dir: [-0.12, 0.62, -0.75], size: 6, color: '#d88a58', dark: '#6a2c22', seed: 5 },
          { kind: 'moon', dir: [0.85, 0.28, 0.5], size: 9, color: '#9fc4d8', dark: '#3f6074', seed: 9 },
        ],
      },
      planet: {
        palette: 'gas', radius: 170000, visualScale: 0.04, startAlt: 1300,
        direction: [0.05, -0.98, 0.18], tilt: 1.0, spin: 2.2,
        atmosphereColor: 0xc87a40, cloudColor: [0.95, 0.86, 0.72],
        warnText: 'ENTERING THE CLOUD TOPS',
      },
      station: { kind: 'none' },
      asteroids: { color: [0.06, 0.28, 0.3, 0.22], scaleMin: 22, scaleMax: 80 },
      hulks: { count: 4, clusters: 1, perClusterMin: 2, perClusterMax: 3 },
      arches: { count: 3 },
      debris: { plates: 6, beams: 5, chunks: 8 },
      shapes: { tunnels: { count: 1 }, spires: { groves: 0 }, crystals: { count: 2, color: 0xffc860 } },
      mines: { fields: 1 },
      gates: { count: 2, color: 0x30b8ff },
    },
  },

  lava: {
    label: 'LAVA WORLD',
    blurb: 'spires + tunnels, medium',
    config: {
      world: {
        asteroidCount: 40,
        sunDir: [-0.7, 0.32, -0.62],
        light: { sun: 0xffd9b0, sunIntensity: 2.5, sky: 0x5a3440, ground: 0xc04414, hemi: 0.95, glow: 0xffd0a0, glowSize: 1300 },
        sky: [
          { kind: 'sun', dir: [-0.42, 0.42, -0.8], size: 9, color: '#ff7a3a' },
          { kind: 'shattered', dir: [0.62, 0.34, -0.7], size: 34, roll: -18, color: '#a08a86', dark: '#4a3a3e', glow: '#ff8a3a' },
        ],
      },
      planet: {
        palette: 'lava', startAlt: 1250, direction: [0.12, -0.98, -0.15], tilt: -0.5, spin: 1.1,
        atmosphereColor: 0xff5a26, warnText: 'EXTREME HEAT',
      },
      station: { kind: 'none' },
      asteroids: { color: [0.03, 0.2, 0.15, 0.14], scaleMin: 16, scaleMax: 66 },
      hulks: { count: 4, clusters: 2, perClusterMin: 2, perClusterMax: 4 },
      arches: { count: 10 },
      debris: { plates: 6, beams: 6, chunks: 26 },
      shapes: { tunnels: { count: 4 }, spires: { groves: 5, perGrove: 6 }, crystals: { count: 3, color: 0xff5a1a } },
      mines: { fields: 2 },
      gates: { count: 0 },
    },
  },

  neon: {
    label: 'NEON CITY',
    blurb: 'beat gates, mines, wrecks',
    config: {
      world: {
        asteroidCount: 8,
        sunDir: [0.12, 0.1, -0.99],
        light: { sun: 0xffb0d8, sunIntensity: 2.3, sky: 0x5a58c8, ground: 0x46205c, hemi: 1.15, glow: 0x000000, glowSize: 10 },
        sky: [
          { kind: 'retrosun', dir: [0.12, 0.1, -0.99], size: 44, top: '#ffe45a', mid: '#ff7a4a', bottom: '#ff2f9a' },
          { kind: 'moon', dir: [-0.8, 0.5, 0.35], size: 8, color: '#b9b4ff', dark: '#5a4aa0' },
        ],
      },
      planet: {
        palette: 'city', startAlt: 1200, direction: [0.1, -0.99, 0.05], tilt: -0.7, spin: 0.4,
        atmosphereColor: 0xc050ff, warnText: 'CITY AIRSPACE', burnText: 'DEFENCE GRID',
      },
      station: { kind: 'none' },
      asteroids: { color: [0.7, 0.2, 0.22, 0.15] },
      hulks: { count: 10, clusters: 4, perClusterMin: 3, perClusterMax: 4, greebles: 110 },
      arches: { count: 0 },
      debris: { plates: 22, beams: 22, chunks: 6 },
      shapes: { tunnels: { count: 0 }, spires: { groves: 0 }, crystals: { count: 3, color: 0xff4fd8 } },
      mines: { fields: 4, perField: 6 },
      gates: { count: 9, color: 0xff4fd8 },
    },
  },

  moon: {
    label: 'CRYSTAL MOON',
    blurb: 'crystals, a maze of rock',
    config: {
      world: {
        asteroidCount: 70,
        asteroidFieldSize: 2400,   // (this map's rock field repeats sooner, so it is about twice as thick)
        sunDir: [-0.75, 0.4, 0.3],
        light: { sun: 0xf0e8ff, sunIntensity: 2.7, sky: 0x5a5aa8, ground: 0x4a3a6a, hemi: 0.85, glow: 0xe8e0ff, glowSize: 800 },
        sky: [
          { kind: 'nebula', dir: [0.5, 0.5, -0.7], size: 95, roll: 25, colors: ['#5a3aff', '#c03aff', '#2a9aff', '#ff4fa0'] },
          { kind: 'ringed', dir: [-0.25, 0.3, -0.92], size: 46, roll: 20, color: '#6fc4b8', dark: '#1f5a70', ring: '#e8d8b0' },
          { kind: 'moon', dir: [0.62, 0.22, -0.75], size: 5, color: '#e0c8a8', dark: '#7a5a48' },
        ],
      },
      planet: {
        palette: 'moon', radius: 90000, visualScale: 0.06, startAlt: 1200, direction: [0.1, -0.98, -0.16], tilt: -0.4, spin: 2.0,
        glow: false, atmosphereColor: 0x9a80ff, warnText: 'RADIATION BELT', burnText: 'RADIATION DAMAGE',
      },
      station: { kind: 'none' },
      asteroids: { color: [0.73, 0.16, 0.3, 0.22], scaleMin: 14, scaleMax: 62 },
      hulks: { count: 3, clusters: 1, perClusterMin: 2, perClusterMax: 3 },
      arches: { count: 12 },
      debris: { plates: 6, beams: 4, chunks: 26 },
      shapes: { tunnels: { count: 5 }, spires: { groves: 5, perGrove: 6 }, crystals: { count: 16, color: 0x3ad8ff } },
      mines: { fields: 2 },
      gates: { count: 2, color: 0x8a7aff },
    },
  },

  ring: {
    label: 'RING WORLD',
    blurb: 'the land arches overhead',
    config: {
      world: {
        asteroidCount: 20,
        sunDir: [0.05, 0.96, -0.28], sunDistance: 11000,
        light: { sun: 0xfff4e0, sunIntensity: 2.8, sky: 0x9ab8e0, ground: 0x3a5a4a, hemi: 0.95, glow: 0xfff0cc, glowSize: 3200 },
      },
      planet: {
        kind: 'mega', radius: 150000, visualScale: 0.035, startAlt: 1500, warnText: 'ENTERING THE AIR', atmosphereColor: 0x7fb8ff,
        mega: { kind: 'ringworld', width: 36000, wall: 5000, offset: 8500, haze: [0.3, 0.5, 0.78] },   // offset: how far the arena is from the middle of the land, towards the left rim wall
      },
      station: { kind: 'port', position: [-380, 260, -1050], radius: 470, keepOut: 100 },
      asteroids: { color: [0.08, 0.16, 0.34, 0.2], scaleMin: 16, scaleMax: 60 },
      hulks: { count: 8, clusters: 3, perClusterMin: 2, perClusterMax: 4 },
      arches: { count: 5 },
      debris: { plates: 10, beams: 10, chunks: 12 },
      shapes: { tunnels: { count: 2 }, spires: { groves: 1 }, crystals: { count: 4, color: 0x7affc0 } },
      mines: { fields: 2 },
      gates: { count: 4, color: 0x40e0ff },
    },
  },

  topo: {
    label: 'TOPOPOLIS', narrow: true,   // (no room for a long straight route: run/places.js)
    blurb: 'fight inside a tube world',
    config: {
      world: {
        asteroidCount: 6,
        sunDir: [0.3, 0.94, -0.12], sunDistance: 11000,
        light: { sun: 0xfff2d8, sunIntensity: 2.4, sky: 0xa8c4d8, ground: 0x6a8a5a, hemi: 1.25, glow: 0xfff0d0, glowSize: 3400 },
      },
      planet: {
        kind: 'mega', radius: 3600, visualScale: 0.045, startAlt: 2700, entryAlt: 600, damageAlt: 320, warnText: 'TOO CLOSE TO THE WALL', burnText: 'HABITAT DEFENCES', atmosphereColor: 0x9fd0e8,
        mega: { kind: 'topopolis', bend: 42000, pitch: 21000, turns: 5, towardStar: [0.3, 0.94, -0.12], haze: [0.36, 0.55, 0.68] },
      },
      station: { kind: 'hub', position: [-280, 700, -900], radius: 480, keepOut: 100 },
      asteroids: { color: [0.1, 0.12, 0.3, 0.2], scaleMin: 12, scaleMax: 34 },
      hulks: { count: 9, clusters: 3, perClusterMin: 2, perClusterMax: 4 },
      arches: { count: 0 },
      debris: { plates: 14, beams: 14, chunks: 4 },
      shapes: { tunnels: { count: 0 }, spires: { groves: 0 }, crystals: { count: 6, color: 0xffd060 } },
      mines: { fields: 2 },
      gates: { count: 8, color: 0x50ffa0 },
    },
  },

  dyson: {
    label: 'DYSON SPHERE',
    blurb: 'a half-built shell, wrecks',
    config: {
      world: {
        asteroidCount: 26,
        sunDir: [-0.7, 0.35, -0.55],
        light: { sun: 0xbfd0ff, sunIntensity: 1.7, sky: 0x2a3050, ground: 0xff8a30, hemi: 1.5, glow: 0xcfdcff, glowSize: 420 },
        sky: [{ kind: 'shattered', dir: [0.55, 0.36, -0.75], size: 24, roll: 12, color: '#8a90a8', dark: '#3a3c50', glow: '#ff9a3a' }],   // a moon being mined for steel
      },
      planet: {
        kind: 'mega', radius: 200000, visualScale: 0.04, startAlt: 1300, direction: [0.04, -0.99, 0.1], warnText: 'STELLAR RADIATION', burnText: 'HULL MELTING', atmosphereColor: 0xff9a3a,
        mega: { kind: 'dyson', cell: 2300, open: 0.2, openAhead: 0.75, shaft: 1000, shaftRange: 19000, glow: [1.0, 0.42, 0.07], hot: [1.0, 0.8, 0.45] },
      },
      station: { kind: 'frame', position: [-420, 300, -1000], radius: 560, keepOut: 100 },
      asteroids: { color: [0.62, 0.1, 0.26, 0.18], scaleMin: 14, scaleMax: 52 },
      hulks: { count: 10, clusters: 4, perClusterMin: 3, perClusterMax: 4 },
      arches: { count: 3 },
      debris: { plates: 20, beams: 24, chunks: 10 },
      shapes: { tunnels: { count: 1 }, spires: { groves: 0 }, crystals: { count: 4, color: 0xffa030 } },
      mines: { fields: 3 },
      gates: { count: 5, color: 0xffb040 },
    },
  },

  // The carrier battle (world/carrierBattle.js): two carriers, and hardly anything else (the Quest's frame rate).
  carriers: {
    label: 'CARRIERS (TEST)',
    blurb: 'two 2 km carriers, open space',
    config: {
      world: {
        asteroidCount: 8, asteroidFieldSize: 6000,   // (a long period, so nothing repeats inside the battle)
        arenaCentre: [0, 100, -1000],
        carriers: { from: [[700, -160, 1400], [-700, -260, -3400]], gunRange: 0.55, at: [[0, -260, -150], [0, -260, -1850]], yawDeg: [90, -90], size: [1160, 1040, 2700], keepOut: 60, startAbove: 640, tunnelEvery: 40, factions: ['collective', 'authority'] },   // (from -> at: they close in along a straight line, 5 km apart to 1.7; gunRange: how far along it the big guns open fire, 3.2 km; tunnelEvery: seconds between an AI team's runs through the enemy's tunnel, 0 = never; factions: when the lobby doesn't say)
        sunDir: [0.6, 0.45, -0.66],
        light: { sun: 0xfff0d8, sunIntensity: 2.7, sky: 0x9a7a66, ground: 0x4a2a18, hemi: 0.85, glow: 0xffe8c0, glowSize: 1000 },
        sky: [{ kind: 'moon', dir: [-0.55, 0.3, -0.8], size: 17, color: '#d9d2c4', dark: '#6f6a70' }],
      },
      planet: {
        palette: 'gas', radius: 170000, visualScale: 0.04, startAlt: 2150,
        direction: [0.05, -0.98, 0.18], tilt: 1.0, spin: 2.2,
        atmosphereColor: 0xc87a40, cloudColor: [0.95, 0.86, 0.72], warnText: 'ENTERING THE CLOUD TOPS',
      },
      station: { kind: 'none' },
      asteroids: { color: [0.06, 0.28, 0.3, 0.22], scaleMin: 22, scaleMax: 80 },
      hulks: { count: 6, clusters: 0, fieldSize: 6000 },
      arches: { count: 0 },
      debris: { plates: 3, beams: 3, chunks: 4 },
      shapes: { tunnels: { count: 0 }, spires: { groves: 0 }, crystals: { count: 0 } },
      mines: { fields: 0 },
      gates: { count: 0 },
    },
  },
};

// --- Campaign-only maps (phase 5b: faction sectors). Not in the lobby's MAP picker (campaign: true). ---
const derive = (from, extra) => ({ ...extra, config: deep(MAPS[from].config, extra.config) });

//   garrison  GARRISON ORBIT   the Authority's sector: Planet Orbit with NO station (it pulls the AI in) and more cover in its place
MAPS.garrison = derive('orbit', {
  label: 'GARRISON ORBIT', blurb: 'Authority blockade over the blue planet', campaign: true,
  config: {
    world: { asteroidCount: 52 },
    station: { kind: 'none' },
    hulks: { count: 20, clusters: 9, perClusterMin: 3, perClusterMax: 5, greebles: 90 },
    arches: { count: 10 },
    debris: { plates: 18, beams: 16, chunks: 26 },
  },
});
//   colony   FRONTIER COLONY  the first settled world on the way in: the same planet without the garrison, half the wrecks
MAPS.colony = derive('garrison', {
  label: 'FRONTIER COLONY', blurb: 'the first settled world', campaign: true,
  config: { world: { asteroidCount: 34 }, planet: { spin: 2.6 }, hulks: { count: 11, clusters: 4 }, arches: { count: 7 } },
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
      world: { faceStar: true, light: { sun: T.sun, glow: T.glow } },
      planet: { warnText: 'PULSAR PLASMA', disk: { distance: 42000, inner: 9000, outer: 260000, spin: 1, tint: T.disk, tintMix: T.mix, jetTint: T.jet, sweep: { tiltDeg: 24, period: 9 } } },
    },
  });
}
//   core  THE CORE   the black hole at the galaxy's centre: pure black, the far side of its disk bent up over it (lens: how wide, in metres from its middle; 0 = no bending), and its jet swinging like a metronome
MAPS.core = derive('neutron', {
  label: 'THE CORE', blurb: 'the black hole at the galactic centre', campaign: true,
  config: {
    world: { faceStar: true, asteroidCount: 40, visitor: { at: [[1050, 600, 650], [-450, 600, 650]], yawDeg: [0, 0], size: [1500, 1040, 2700], keepOut: 60 }, light: { sun: 0xd8d0ff, sunIntensity: 2.2, sky: 0x241a40, ground: 0x6a2a60, hemi: 0.75, glow: 0x000000, glowSize: 10 } },
    planet: { warnText: 'EVENT HORIZON', atmosphereColor: 0xc070ff,
      disk: { distance: 52000, inner: 16000, outer: 300000, spin: 1.4, tint: [1.0, 0.7, 1.6], tintMix: 0.6, jetTint: [0.9, 0.75, 1.0], hole: true, lens: 30000, metronome: { swingDeg: 38, period: 5.7 } } },
    hulks: { count: 18, clusters: 8 },
    arches: { count: 8 },
  },
});

//   fortress_<faction>  THE FORTRESS   the armoured hull of a giant station, for the reactor run (run/trench.js): nothing else out there, the mission adds the rest
const FORTRESS = {
  authority: { dark: [0.075, 0.1, 0.17], inks: [[0.12, 0.18, 0.4], [1.0, 0.62, 0.14]], sky: 0x5a6fa8, ground: 0x2a2f48, moon: ['#cfd6e6', '#4a5676', '#ffb02a'] },
  choir:     { dark: [0.085, 0.06, 0.13], inks: [[0.3, 0.14, 0.46], [0.9, 0.68, 0.24]], sky: 0x7a5ab0, ground: 0x33224a, moon: ['#d8c4f0', '#4a3a78', '#ffc93a'] },
  syndicate: { dark: [0.1, 0.075, 0.06], inks: [[0.42, 0.2, 0.06], [0.55, 1.0, 0.2]], sky: 0x8a7050, ground: 0x3a2a18, moon: ['#d8b088', '#6a4430', '#9dff3a'] },
};
for (const [fac, T] of Object.entries(FORTRESS)) {
  MAPS['fortress_' + fac] = {
    label: 'THE FORTRESS', blurb: 'the hull of a giant battle station', campaign: true,
    config: {
      world: {
        asteroidCount: 0, sunDir: [0.5, 0.42, -0.76],
        light: { sun: 0xfff2e0, sunIntensity: 2.6, sky: T.sky, ground: T.ground, hemi: 1.05, glow: 0xffe8d0, glowSize: 900 },
        sky: [{ kind: 'ringed', dir: [-0.55, 0.26, -0.8], size: 40, roll: 18, color: T.moon[0], dark: T.moon[1], ring: T.moon[2] }, { kind: 'moon', dir: [0.75, 0.3, 0.6], size: 8, color: '#cfc8d8', dark: '#5a5470' }],
      },
      planet: {
        kind: 'mega', radius: 5900, visualScale: 1, startAlt: 420, entryAlt: 31, damageAlt: 30, damageMin: 2, damageMax: 12, rampSeconds: 5, glow: false,
        warnText: 'SHIELD SURFACE', burnText: 'SHIELD BURN', atmosphereColor: 0xff5a3a,
        mega: { kind: 'fortress', thick: 170, offset: 5600, yard: 900, dark: T.dark, inks: T.inks },
      },
      station: { kind: 'none' }, asteroids: {}, hulks: { count: 0, clusters: 0 }, arches: { count: 0 }, debris: { plates: 0, beams: 0, chunks: 0 },
      shapes: { tunnels: { count: 0 }, spires: { groves: 0 }, crystals: { count: 0 } }, mines: { fields: 0 }, gates: { count: 0 },
    },
  };
}

export const MAP_KEYS = Object.keys(MAPS).filter((k) => !MAPS[k].campaign);   // (the lobby picker: campaign maps stay out)
