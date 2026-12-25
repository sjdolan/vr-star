// ---------------------------------------------------------------------------
// shipShapes.js - collision shapes for ship-to-ship crashes, in each ship's own space (x right, y up, -z forward).
//   probes: spheres [x, y, z, r] that are tested against the OTHER ship's solid parts
//   boxes:  boxes   [cx, cy, cz, hx, hy, hz] (centre + half sizes) that make a big ship solid; a ship with no boxes is
//           solid by its probe spheres
// The corvette is a compound: hull, wing/sponson slab, bridge tower, engine block (so a fighter can fly
// under the wings or over the deck, but not through the hull). Fighters are a few spheres.
// The corvette's origin is the pilot's eye, high in the bridge tower: the hull's centre line sits ~5 m below it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const shapes = {
  talon: {
    probes: [[0, 0, -6, 2.4], [0, 0, -1, 3.2], [0, 0, 4, 2.8], [-4.6, 0, 2, 2.2], [4.6, 0, 2, 2.2]],
  },
  kestrel: {
    probes: [[0, 0.2, -3.5, 2.0], [0, 0.2, 1.2, 2.4], [-2.4, 0, 2.5, 1.4], [2.4, 0, 2.5, 1.4]],
  },
  bassdrop: {
    probes: [[0, 0, -7, 2.6], [0, 0, -2, 3.6], [0, 0, 3, 3.6], [-3.6, 0, 3, 2.6], [3.6, 0, 3, 2.6], [-6, 0, 1, 2], [6, 0, 1, 2], [0, -1, -5, 2]],
  },
  // the Syndicate's fighters (syndicateModels.js), lopsided like the ships
  scat: {
    probes: [[0, 0, -5.4, 0.9], [0, 0, -2.6, 1.4], [0, 0, 1.2, 1.5], [1.9, 0.2, 0.4, 1.4], [1.9, 0.2, 3.6, 1.5], [-3.2, -0.3, 1, 1.3], [4.2, 0.3, 2.2, 1]],
  },
  shuffle: {
    probes: [[0, 0, -6.2, 1.3], [0, 0, -2.6, 2], [0, 0, 1.6, 2.2], [-2.2, 0, 4.6, 1.8], [2.4, 0, 4.6, 2], [-5.6, 0, 2.4, 1.8], [5.6, 0, 2.8, 1.8], [-3.6, -0.3, -0.6, 1.4], [3.6, 0, -0.6, 1.6], [-3.8, -0.8, -4.4, 0.7], [3.8, -0.8, -4.4, 0.7]],
  },
  lowdown: {
    probes: [[0, 0, -7.4, 2], [0, 0, -3, 2.9], [0, 0, 2.4, 3], [-2.6, 0, 5.6, 2.2], [2.8, 0, 6, 2.4], [-5, 0, 0, 1.8], [5, 0, 0, 1.8], [-5.4, -0.4, -4, 1.1], [5.4, -0.4, -4, 1.1]],
  },
  // the Authority's fighters (authorityModels.js)
  staccato: {
    probes: [[0, 0, -5, 0.8], [0, 0, -2.6, 1.2], [0, 0, 0.6, 1.4], [0, 0, 3, 1.4], [-2.2, -0.2, 0.6, 1.1], [2.2, -0.2, 0.6, 1.1], [-3, -0.2, 2.6, 1.3], [3, -0.2, 2.6, 1.3]],
  },
  allegro: {
    probes: [[0, 0, -6.6, 1.2], [0, 0, -3, 1.8], [0, 0, 1, 2.2], [-1.6, 0.2, 4, 1.8], [1.6, 0.2, 4, 1.8], [-4.4, -0.2, 0.2, 1.7], [4.4, -0.2, 0.2, 1.7], [-6.4, -0.4, -2, 1.2], [6.4, -0.4, -2, 1.2]],
  },
  sforzando: {
    probes: [[0, 0, -7.4, 1.9], [0, 0, -3, 2.6], [0, 0, 2.4, 2.8], [-3.6, 0, 0, 2], [3.6, 0, 0, 2], [-3.9, 0, 4.4, 2.1], [3.9, 0, 4.4, 2.1], [-6.2, 0, 2.8, 1.7], [6.2, 0, 2.8, 1.7], [-5, -0.6, -4.6, 0.8], [5, -0.6, -4.6, 0.8]],
  },
  corvette: {
    boxes: [
      [0, -5.2, -2.5, 9.5, 4.2, 22.5],   // main hull
      [0, -2.3, -7.5, 14, 1.2, 14],      // wing / sponson slab
      [0, 0.1, 0.8, 5.4, 4.5, 11.8],     // bridge tower
      [0, -5.1, 19.5, 9, 2.2, 2.6],      // engine block
    ],
    probes: [],
  },
};
// The parts of a station (enemies/stationParts.js)
for (const [k, r] of [['stgen', 13], ['stgun', 9], ['stvent', 12], ['stcore', 18]]) shapes[k] = { probes: [[0, 0, 0, r]] };
// The destroyers (destroyerModels.js), designed round their hull centre and then moved so the pilot's eye in the
// bridge is the origin: boxes in design coordinates, shifted by the eye below.
const DESTROYER_BOXES = {
  // the Choir's Lance, the Dies Irae (factionModels.js buildDiesIrae); 'class|faction' = that faction's own hull
  'lance|choir': { eye: [0, 10.1, 2.1], boxes: [
    [0, -1.6, -2, 8, 4.6, 34],     // hull
    [0, -0.6, -45, 3.6, 2.2, 10],  // the long prow
    [0, -0.4, 43, 5.5, 3.6, 12],   // stern + organ pipes
    [0, -0.4, 9, 12.4, 0.7, 23],   // wing decks
    [0, -0.4, 41, 18.5, 0.8, 7],   // stern wings
    [0, 8, 0.5, 5.6, 5.4, 17],     // nave
    [0, 6, 3, 12.2, 5.2, 3.4],     // transepts
    [-7.4, 7.5, -14.5, 1.5, 6, 2.8], [7.4, 7.5, -14.5, 1.5, 6, 2.8],   // west towers
    [0, 20, 5.5, 1.3, 7, 2],       // the great spire
    [0, 6.2, -30, 3, 2.6, 3], [0, 6.2, 28, 3, 2.6, 3],   // deck gun mounts
  ] },
  // the Collective's own (collectiveCapitals.js)
  'lance|collective': { eye: [0, 10.1, 2.1], boxes: [
    [0, 0, 8.5, 8.8, 5.5, 32],     // hull
    [0, 0.2, -30, 7, 4.2, 7], [0, -0.4, -47, 3.2, 1.7, 11],   // the stepped bow
    [0, 0.2, 47, 7.5, 5.4, 6],     // stern and the big engine
    [-8.2, -1.6, 44, 3, 3, 6], [8.2, -1.6, 44, 3, 3, 6],   // side engines
    [0, -0.6, 38, 18, 0.7, 11],    // stern wings
    [-13.8, 4.2, 40, 1.2, 4.5, 6.5], [13.8, 4.2, 40, 1.2, 4.5, 6.5],   // fins
    [0, 8.7, 5, 4, 3.3, 8],        // bridge
  ] },
  'bastion|collective': { eye: [0, 10.6, 9.1], boxes: [
    [0, 0, 2, 8, 6.5, 36],         // hull
    [0, 0, -38, 5.5, 3.6, 6], [0, -0.4, -47, 3, 1.5, 4],   // the stepped bow
    [0, 0.3, 5.5, 15.8, 4.3, 32],  // gun decks
    [-12.4, 0.3, -27.5, 5.5, 5.5, 3.6], [12.4, 0.3, -27.5, 5.5, 5.5, 3.6],   // subwoofers
    [0, 0.3, 40, 11, 4.2, 4],      // engines
    [0, 7.4, -14, 6, 1.4, 10],     // equaliser deck
    [0, 9.7, 12.5, 5, 3.5, 9],     // bridge
    [-13, 9, 32, 1.2, 5, 5], [13, 9, 32, 1.2, 5, 5],   // fins
  ] },
  // the Syndicate's own (syndicateCapitals.js): two half ships and an outrigger; two hulls side by side
  'lance|syndicate': { eye: [0, 10.1, 2.1], boxes: [
    [0, -0.2, -30, 8.2, 5.2, 13], [0, -1, -52, 4, 3, 10], [9.6, -0.4, -23.5, 2, 2.2, 5],   // the front half and its side pod
    [0, 0, -11.5, 5.4, 4.6, 6.5],  // the girder
    [0, 0, 18, 9.2, 5.5, 25], [-2.5, 0, 48, 6, 4.4, 7],   // the back half and its small engines
    [13.6, 0.6, 36.5, 5.8, 5.8, 25.5],   // the big engine
    [-17, -0.4, 16, 2.8, 2.1, 23], [-12, -0.3, 17, 4, 0.7, 11],   // the outrigger and its struts
    [0, 8.7, 6.4, 4, 3.6, 6.5],    // bridge
    [-6, 9.5, 38, 1, 5, 6], [15, 9.5, 36, 1, 4, 6],   // fins
  ] },
  'bastion|syndicate': { eye: [0, 10.6, 9.1], boxes: [
    [-10, 0, 0, 5.6, 4.9, 32], [-10, -0.8, -44, 3.8, 3.2, 13],   // the left hull
    [10, 0, -3, 5.6, 4.8, 35],     // the right hull
    [0, 0, 7, 5, 3.4, 27], [0, 0.4, -32.5, 5.2, 1.8, 3.5],   // the deck and the girder between them
    [-10, 0.4, 43.5, 4.9, 4.9, 12.5], [10, 0.2, 40.5, 5.6, 4.4, 9], [0.5, 0, 37, 4, 2.2, 3],   // engines
    [0, 5, -3.6, 5, 1.8, 3.6],     // deck cargo
    [0, 8, 14, 5.2, 4.6, 7],       // bridge
    [-12.8, 9, 30, 1, 4.6, 6], [12.8, 8, 29, 1, 3.4, 5],   // fins
  ] },
  // the Authority's own (authorityModels.js): a long hull split at the bow; three hulls abreast; containers in ranks
  'lance|authority': { eye: [0, 10.1, 2.1], boxes: [
    [0, 0, 5, 8.3, 5.7, 42],       // hull
    [-4, -0.2, -45, 1.8, 3, 8], [4, -0.2, -45, 1.8, 3, 8], [-4, 0, -57, 0.8, 1.6, 4], [4, 0, -57, 0.8, 1.6, 4],   // the two blades of the bow
    [-13, 0, 33, 2.4, 4.2, 17], [13, 0, 33, 2.4, 4.2, 17],   // side engines
    [0, 0, 31, 11, 0.9, 9],        // their struts
    [0, 9.8, 5.2, 4, 4.2, 7.5],    // bridge
    [-13.6, 8.5, 42, 0.6, 4.8, 5], [13.6, 8.5, 42, 0.6, 4.8, 5],   // fins
  ] },
  'bastion|authority': { eye: [0, 10.6, 9.1], boxes: [
    [0, 0, 8.5, 8, 6.5, 33], [0, -0.6, -33, 6, 4.8, 9], [0, -0.7, -47, 3, 2.6, 5.5],   // the middle hull and its bow
    [-12, 0, 5, 4, 5, 32.5], [12, 0, 5, 4, 5, 32.5], [-12, -0.1, -34, 1.7, 2.8, 6], [12, -0.1, -34, 1.7, 2.8, 6],   // the outer hulls
    [0, 0, 5, 9, 2.5, 24],         // the decks between
    [0, 10.6, 13, 5.2, 4.8, 8.5],  // bridge
    [-13.8, 9.5, 31, 0.8, 5, 5.5], [13.8, 9.5, 31, 0.8, 5, 5.5],   // fins
  ] },
  'freighter|authority': { eye: [0, 0, 0], boxes: [
    [0, -0.8, -29, 6.6, 3.8, 5.5], [0, -1.3, -37.5, 4.2, 2.6, 4],   // bow
    [0, 5.2, -27, 3.9, 2.8, 4.8],  // bridge
    [0, 0, 0, 8.6, 6.6, 22],       // containers
    [0, 0, 29, 8.6, 6.2, 7],       // engine block
    [-7.8, 8.4, 31, 0.6, 3, 3.6], [7.8, 8.4, 31, 0.6, 3, 3.6],   // fins
  ] },
  'freighter|syndicate': { eye: [0, 0, 0], boxes: [   // (origin at the middle of the girder)
    [0, 0, -34.5, 6, 4.4, 10.5], [0, 6.2, -31.4, 4.2, 2.8, 4.8],   // the tug's head and bridge
    [0, 0, 0, 8.6, 8.8, 21.5],     // cargo
    [0, 0, 30, 9.4, 4.8, 8], [8.2, 0.4, 41, 4, 4, 4], [-7.3, -0.4, 39, 2.6, 4.4, 2],   // stern and engines
  ] },
  // the Choir's Bastion, the domed Dies Irae (factionModels.js buildDiesIraeWide)
  'bastion|choir': { eye: [0, 10.6, 9.1], boxes: [
    [0, -1.6, 5, 10, 5, 31],       // hull
    [0, -0.6, -36, 4.6, 3, 10],    // the prow
    [0, 0, 44, 6, 4, 7],           // stern + organ pipes
    [0, 0, 5, 15.8, 4, 27],        // aisles and gun mounts
    [0, 0, 36, 12.5, 2.6, 8], [0, 0, -28, 11, 2.2, 6],   // the aisles' ends
    [0, 7, 1, 6.5, 5, 20],         // nave
    [0, 17, 6, 6.8, 5.5, 6.8],     // drum and dome
    [0, 27, 6, 1.6, 6, 1.6],       // lantern and spire
    [-10.4, 10, -21.5, 1.6, 9, 2], [10.4, 10, -21.5, 1.6, 9, 2], [-10.9, 8, 31.5, 1.6, 9, 2], [10.9, 8, 31.5, 1.6, 9, 2],   // corner towers
  ] },
  // the faction gunboats (factionModels.js, origin at the hull centre)
  hihat: { eye: [0, 0, 0], boxes: [
    [0.3, 0, -19.5, 5, 3, 6.5], [0.3, 4.2, -17.6, 3.1, 2, 3.7],   // the cab and its bridge
    [0, 0, -1, 5.7, 5.4, 12.5],    // spine and cargo pods
    [0.4, 0, 16, 4.6, 3.4, 6.5],   // stern and small engines
    [7.6, 0.4, 17, 3.2, 3.2, 10],  // the big engine
    [-7.6, 0.6, 13.6, 3.6, 0.5, 4],   // the stolen wing
  ] },
  tamburo: { eye: [0, 0, 0], boxes: [   // (authorityModels.js)
    [0, 0, 2, 7, 7, 13],           // the fort
    [0, 0, -0.5, 3.4, 8.8, 9], [0, 0, -0.5, 8.8, 3.4, 9],   // the four gun decks
    [0, 0, -14.5, 4.8, 4.8, 5.5],  // bow
    [0, 0, 16, 5.2, 4.6, 2],       // engines
    [-7.2, 7.2, 12.6, 1.4, 1.4, 3], [7.2, 7.2, 12.6, 1.4, 1.4, 3], [-7.2, -7.2, 12.6, 1.4, 1.4, 3], [7.2, -7.2, 12.6, 1.4, 1.4, 3],   // stabilisers
  ] },
  canticle: { eye: [0, 0, 0], boxes: [
    [0, -1.2, 4, 4.8, 2.6, 14],    // hull
    [0, 3.4, 5, 2.9, 3.1, 11.5],   // nave
    [0, -0.6, -15.5, 2.4, 1.6, 6.5],   // the long prow
    [-5.7, 3.3, -3.2, 1.7, 4.6, 4], [5.7, 3.3, -3.2, 1.7, 4.6, 4],   // bell towers + turrets
    [0, -0.1, 11.5, 11.4, 0.6, 3.2],   // swept wings
    [0, 9, 13.5, 2.9, 5, 2.2],     // stern spires
    [0, 0.5, 20.3, 3.6, 2, 2.6],   // the organ pipes
  ] },
  freighter: { eye: [0, 0, 0], boxes: [   // (freighterModel.js: origin at the middle of the spine)
    [0, 0.5, -32, 6.2, 4.6, 9],    // bridge block + nose step
    [0, 0, 0, 8.6, 8.6, 21.5],     // spine and cargo rings
    [0, -0.5, 30, 8.6, 5.5, 7.5],  // engine block
  ] },
};
for (const [cls, D] of Object.entries(DESTROYER_BOXES)) {
  const [ex, ey, ez] = D.eye;
  shapes[cls] = { boxes: D.boxes.map(([x, y, z, hx, hy, hz]) => [x - ex, y - ey, z - ez, hx, hy, hz]), probes: [] };
  // probes (for big ship against big ship): rows of spheres along each box
  for (const [x, y, z, hx, hy, hz] of shapes[cls].boxes) {
    const r = Math.min(hx, hy) * 1.05, n = Math.max(1, Math.round(hz / r));
    for (let k = 0; k < n; k++) {
      const zz = z - hz + (2 * k + 1) * hz / n;
      if (hx > hy * 1.6) for (const sx of [-1, 1]) shapes[cls].probes.push([x + sx * (hx - r), y, zz, r]);
      else shapes[cls].probes.push([x, y, zz, Math.max(hx, hy)]);
    }
  }
}

// corvette probes: spheres covering its boxes (for corvette-against-corvette)
for (const z of [-21, -13, -5, 3, 11, 18]) shapes.corvette.probes.push([-4.5, -5.2, z, 5.5], [4.5, -5.2, z, 5.5]);
for (const z of [-17, -9, -1]) shapes.corvette.probes.push([-10.5, -2.3, z, 3.5], [10.5, -2.3, z, 3.5]);
shapes.corvette.probes.push([0, 0.5, -6, 5], [0, 0.5, 6, 5]);
// the Choir's corvette, the Vesper (factionModels.js buildVesperHull): the corvette's probes, its own boxes
shapes['corvette|choir'] = { probes: shapes.corvette.probes, boxes: [
  [0, -5.4, 3, 5, 3.2, 17],            // hull
  [0, -5.4, -19, 2.4, 1.8, 7],         // prow
  [0, -5.3, 22, 3, 2, 3],              // stern organ
  [0, -5.3, 3.5, 13.2, 0.7, 7],        // crescent wings
  [-7.2, -5.6, 12, 2, 2, 8.5], [7.2, -5.6, 12, 2, 2, 8.5],   // engine pods
  [-3.55, -2.7, -11, 0.9, 0.9, 9.5], [3.55, -2.7, -11, 0.9, 0.9, 9.5],   // the candles (forward guns)
  [0, -0.6, -1, 3.6, 4, 7.5],          // nave
  [0, -1.6, 9.5, 2.5, 2, 2.5],         // turret mount
  [-4.2, 0.5, 15.9, 0.9, 5, 1.6], [4.2, 0.5, 15.9, 0.9, 5, 1.6], [0, 9, 17.6, 1.8, 4.5, 1.6],   // the stern arch and its spire
] };

// the Collective's corvette, the Sequencer (collectiveCapitals.js)
shapes['corvette|collective'] = { probes: shapes.corvette.probes, boxes: [
  [0, -5.3, 4, 5.6, 3.4, 15], [0, -5.7, -19, 3.2, 1.8, 8],   // hull and bow
  [0, -5.1, 4, 13.5, 0.6, 8],          // wings
  [-7.4, -4.1, 11, 2.5, 2.5, 6.5], [7.4, -4.1, 11, 2.5, 2.5, 6.5],   // engines
  [-3.9, -3, -8, 1.1, 1, 7.5], [3.9, -3, -8, 1.1, 1, 7.5],   // gun sponsons
  [-8.5, 1.5, 13, 0.7, 3.6, 3], [8.5, 1.5, 13, 0.7, 3.6, 3],   // fins
  [0, 0.1, 0.7, 2.9, 2.2, 5.3],        // bridge
  [0, -0.8, 9.5, 1.8, 1.4, 1.8],       // turret mount
] };

// the Syndicate's corvette, the Backbeat (syndicateCapitals.js)
shapes['corvette|syndicate'] = { probes: shapes.corvette.probes, boxes: [
  [0, -5.4, 2, 5.1, 3.4, 13], [0, -5.7, -17.5, 3.2, 2, 8],   // hull and bow
  [0, -5.3, 16.5, 3, 2.2, 4],          // stern
  [8, -5, 13, 3, 3, 11.5], [-7, -5.2, 12.5, 1.7, 3.2, 8.5],   // the big engine, the two small ones
  [-3.6, -2.9, -11, 1.2, 1, 7], [3.6, -2.9, -11, 1.2, 1, 7],   // gun housings
  [-11, -5, 9.6, 3.4, 0.6, 4.6], [13, -4.8, 9, 2.6, 0.6, 4.4],   // wings
  [0, -0.3, 1.4, 2.6, 2.1, 3.8],       // bridge
  [0, -1.6, 9.5, 2, 1.6, 2],           // turret mount
  [-7.6, 0.4, 14, 0.8, 2.8, 3],        // fin
] };

// the Authority's corvette, the Marcato (authorityModels.js)
shapes['corvette|authority'] = { probes: shapes.corvette.probes, boxes: [
  [0, -5.3, 4, 5.4, 3.6, 14], [0, -5.5, -14, 3.8, 3, 5], [0, -5.7, -23, 1.8, 2.4, 4.5],   // hull and ram bow
  [-3.75, -2.6, -8.5, 1.1, 1, 7.5], [3.75, -2.6, -8.5, 1.1, 1, 7.5],   // gun housings
  [-9.2, -5.3, 10, 1.7, 2.6, 8.8], [9.2, -5.3, 10, 1.7, 2.6, 8.8],   // engines
  [0, -5.3, 9.6, 14, 0.5, 4.8],        // struts and stub wings
  [0, 0.9, 0.5, 2.8, 2.7, 4.8],        // bridge
  [0, -0.8, 9.5, 1.8, 1.4, 1.8],       // turret mount
  [-9.7, -0.2, 13.8, 0.6, 2.7, 3], [9.7, -0.2, 13.8, 0.6, 2.7, 3],   // fins
] };

// faction fighters (CONFIG.classes.list[k].base) use their base class's shape
for (const [k, C] of Object.entries(CONFIG.classes.list)) if (C.base && !shapes[k] && shapes[C.base]) shapes[k] = shapes[C.base];
for (const s of Object.values(shapes)) {
  s.boxes = s.boxes || null;
  let r = 0;
  for (const [x, y, z, rr] of s.probes) r = Math.max(r, Math.hypot(x, y, z) + rr);
  if (s.boxes) for (const [x, y, z, hx, hy, hz] of s.boxes) r = Math.max(r, Math.hypot(Math.abs(x) + hx, Math.abs(y) + hy, Math.abs(z) + hz));
  s.bound = r;   // everything fits inside this sphere round the origin
}

const ownShape = (cls, faction) => shapes[cls + '|' + (faction || 'collective')] || shapes[cls];   // (a faction's own hull, else the class's)
export function shipShape(cls, faction = null) { return ownShape(cls, faction) || shapes.talon; }

// Deepest overlap between two ships. a/b = { pos, quat, shape }. Fills out.depth, out.normal (pointing from b toward a)
// and out.point (world contact point). Returns false if they do not touch.
const cw = new THREE.Vector3(), loc = new THREE.Vector3(), cl = new THREE.Vector3(), iq = new THREE.Quaternion(), nn = new THREE.Vector3();
function probeAgainst(p, q, probes, other, sign, out) {
  const o = other.shape;
  let found = false;
  for (const [x, y, z, r] of probes) {
    cw.set(x, y, z).applyQuaternion(q).add(p);
    if (cw.distanceToSquared(other.pos) > (o.bound + r) * (o.bound + r)) continue;
    if (o.boxes) {
      iq.copy(other.quat).invert();
      loc.copy(cw).sub(other.pos).applyQuaternion(iq);
      for (const [bx, by, bz, hx, hy, hz] of o.boxes) {
        const dx = loc.x - bx, dy = loc.y - by, dz = loc.z - bz;
        cl.set(Math.max(-hx, Math.min(hx, dx)), Math.max(-hy, Math.min(hy, dy)), Math.max(-hz, Math.min(hz, dz)));
        nn.set(dx - cl.x, dy - cl.y, dz - cl.z);
        let d = nn.length(), depth;
        if (d > 1e-4) { if (d >= r) continue; depth = r - d; nn.divideScalar(d); }
        else {   // centre inside the box: push out along the shallowest side
          const px = hx - Math.abs(dx), py = hy - Math.abs(dy), pz = hz - Math.abs(dz);
          if (px <= py && px <= pz) { nn.set(Math.sign(dx) || 1, 0, 0); depth = px + r; }
          else if (py <= pz) { nn.set(0, Math.sign(dy) || 1, 0); depth = py + r; }
          else { nn.set(0, 0, Math.sign(dz) || 1); depth = pz + r; }
        }
        if (!found || depth > out.depth) {
          found = true; out.depth = depth;
          out.normal.copy(nn).applyQuaternion(other.quat).multiplyScalar(sign);
          out.point.copy(cw).addScaledVector(out.normal, -sign * r);
        }
      }
    } else {
      for (const [x2, y2, z2, r2] of o.probes) {
        loc.set(x2, y2, z2).applyQuaternion(other.quat).add(other.pos);
        nn.copy(cw).sub(loc);
        const d = nn.length();
        if (d >= r + r2) continue;
        const depth = r + r2 - d;
        if (d > 1e-4) nn.divideScalar(d); else nn.set(0, 1, 0);
        if (!found || depth > out.depth) {
          found = true; out.depth = depth;
          out.normal.copy(nn).multiplyScalar(sign);
          out.point.copy(loc).addScaledVector(nn, r2);
        }
      }
    }
  }
  return found;
}
const tmp = { depth: 0, normal: new THREE.Vector3(), point: new THREE.Vector3() };
export function shipContact(a, b, out) {
  const rr = a.shape.bound + b.shape.bound;
  if (a.pos.distanceToSquared(b.pos) > rr * rr) return false;
  let found = probeAgainst(a.pos, a.quat, a.shape.probes, b, 1, out);
  // and the other way round (b's probes against a's solid parts); the normal still points toward a
  if (probeAgainst(b.pos, b.quat, b.shape.probes, a, -1, tmp) && (!found || tmp.depth > out.depth)) {
    found = true; out.depth = tmp.depth; out.normal.copy(tmp.normal); out.point.copy(tmp.point);
  }
  return found;
}

// Bolt hits against a big ship's real shape (its boxes), for the weapons. t = a ship with t.cls, position, quaternion.
// prev + seg = the bolt's step this frame, pad = extra reach (a flak fuse). Returns where along the step it first
// touches (0..1), or -1. Ships without boxes are spheres of t.radius (+ pad).
const sLocA = new THREE.Vector3(), sLocD = new THREE.Vector3(), sIq = new THREE.Quaternion(), sTo = new THREE.Vector3();
export function segmentHitShip(t, prev, seg, pad = 0, quat = t.quaternion) {
  const shape = ownShape(t.cls, t.faction);
  const len2 = seg.lengthSq();
  if (!shape || !shape.boxes || t.cls === 'corvette' || !quat) {   // (the corvette keeps its hit sphere)
    const r = (t.radius || 0) + pad;
    sTo.copy(t.position).sub(prev);
    const u = len2 > 0 ? Math.max(0, Math.min(1, sTo.dot(seg) / len2)) : 0;
    sLocA.copy(prev).addScaledVector(seg, u);
    const d2 = sLocA.distanceToSquared(t.position);
    if (d2 > r * r) return -1;
    // an ore rock is solid too: where the step ENTERS it, so that its own rock does not count as cover in front of it
    if (!t.ore || !(len2 > 0)) return u;
    const mid = sTo.dot(seg) / len2;
    return Math.max(0, mid - Math.sqrt(Math.max(0, mid * mid - (sTo.lengthSq() - r * r) / len2)));
  }
  // broad check: the step must pass within the shape's bound
  sTo.copy(t.position).sub(prev);
  const u0 = len2 > 0 ? Math.max(0, Math.min(1, sTo.dot(seg) / len2)) : 0;
  sLocA.copy(prev).addScaledVector(seg, u0);
  if (sLocA.distanceToSquared(t.position) > (shape.bound + pad) ** 2) return -1;
  // into the ship's own space, then a slab test against each (padded) box
  sIq.copy(quat).invert();
  sLocA.copy(prev).sub(t.position).applyQuaternion(sIq);
  sLocD.copy(seg).applyQuaternion(sIq);
  let best = -1;
  for (const [bx, by, bz, hx, hy, hz] of shape.boxes) {
    let t0 = 0, t1 = 1, ok = true;
    for (const [o, d, c, h] of [[sLocA.x, sLocD.x, bx, hx + pad], [sLocA.y, sLocD.y, by, hy + pad], [sLocA.z, sLocD.z, bz, hz + pad]]) {
      if (Math.abs(d) < 1e-9) { if (o < c - h || o > c + h) { ok = false; break; } continue; }
      let a = (c - h - o) / d, b = (c + h - o) / d;
      if (a > b) { const x = a; a = b; b = x; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && (best < 0 || t0 < best)) best = t0;
  }
  return best;
}
// Distance from a point to a big ship's hull (its boxes), for flak blasts; ships without boxes: distance - radius.
export function distanceToShip(t, p, quat = t.quaternion) {
  const shape = ownShape(t.cls, t.faction);
  if (!shape || !shape.boxes || t.cls === 'corvette' || !quat) return Math.max(0, p.distanceTo(t.position) - (t.radius || 0));
  sIq.copy(quat).invert();
  sLocA.copy(p).sub(t.position).applyQuaternion(sIq);
  let best = Infinity;
  for (const [bx, by, bz, hx, hy, hz] of shape.boxes) {
    const dx = Math.max(0, Math.abs(sLocA.x - bx) - hx), dy = Math.max(0, Math.abs(sLocA.y - by) - hy), dz = Math.max(0, Math.abs(sLocA.z - bz) - hz);
    best = Math.min(best, Math.hypot(dx, dy, dz));
  }
  return best;
}
