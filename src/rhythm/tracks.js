// ---------------------------------------------------------------------------
// tracks.js - the synthwave tracks for rhythm mode (all original, all procedural: no sound files).
//
// Each track is a short loop of chords (one per bar) plus a `play` function that decides, for every
// sixteenth-note step, which instruments to hit. music.js owns the instruments and always plays the
// kick on every beat and the snare on 2 and 4, so whatever a track does, the beat you shoot on is plain.
// BPMs stay close to the first track's 84 (80-90), so the game's pacing and the AI's fire rate feel the same.
//
// play(s, I) gets s = { inBar, bar, loop, chord, track } and I = the instruments:
//   I.hat(vol, open)  I.bass(midi, lenSteps, bright)  I.pad(tones, lenSteps)  I.arp(midi, vol, voice)
//   I.lead(midi, lenSteps, vol)  I.tom(midi)
// Chords are MIDI numbers: bass note + chord tones. Nothing here copies an existing tune: the chord
// loops are common ones and the melodies were written for this game.
// ---------------------------------------------------------------------------

// A melody: for each bar, a list of [step, midi, lengthInSteps].
const playMelody = (mel, s, I, vol) => { for (const [st, midi, len] of mel[s.bar] || []) if (st === s.inBar) I.lead(midi, len, vol); };

export const TRACKS = [
  // 1. The original: slow and moody, A minor.
  {
    name: 'Neon Drive', bpm: 84,
    bars: [
      { bass: 33, tones: [57, 60, 64, 69] },  // Am
      { bass: 29, tones: [53, 57, 60, 65] },  // F
      { bass: 36, tones: [60, 64, 67, 72] },  // C
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [57, 60, 64, 69] },  // Am
      { bass: 29, tones: [53, 57, 60, 65] },  // F
      { bass: 38, tones: [62, 65, 69, 74] },  // Dm
      { bass: 28, tones: [52, 56, 59, 64] },  // E (major third: a pull back to Am)
    ],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const ARP = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 2, 1, 3];
      if (inBar % 4 === 2) I.hat(0.16);
      else if (bar >= 4 && inBar % 2 === 1) I.hat(0.05);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar % 2 === 0) I.bass(chord.bass + (inBar % 8 === 6 ? 12 : 0), 1.8);
      if (loop > 0 || bar >= 2) I.arp(chord.tones[ARP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.2 : 0.13);
    },
  },

  // 2. Faster and brighter, E minor: rolling octave bass, a rising arpeggio, a lead from the second time round.
  {
    name: 'Midnight Grid', bpm: 88,
    bars: [
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
      { bass: 36, tones: [52, 55, 60, 64] },  // C
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 26, tones: [54, 57, 62, 66] },  // D
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
      { bass: 36, tones: [52, 55, 60, 64] },  // C
      { bass: 33, tones: [52, 57, 60, 64] },  // Am
      { bass: 35, tones: [54, 59, 63, 66] },  // B (major: back to Em)
    ],
    melody: [
      [[0, 71, 6], [6, 67, 2], [8, 64, 4], [12, 67, 4]],
      [[0, 72, 8], [8, 71, 4], [12, 67, 4]],
      [[0, 74, 6], [6, 71, 2], [8, 67, 8]],
      [[0, 69, 12], [12, 66, 4]],
      [[0, 71, 6], [6, 67, 2], [8, 64, 4], [12, 76, 4]],
      [[0, 79, 8], [8, 76, 4], [12, 72, 4]],
      [[0, 76, 6], [6, 72, 2], [8, 69, 8]],
      [[0, 75, 12], [12, 71, 4]],
    ],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const breakdown = loop % 4 === 3 && bar < 4;            // every fourth time round: bass and arp drop out for four bars
      if (inBar % 4 === 2) I.hat(0.14, true);                 // open hat on the off-beat
      else I.hat(inBar % 2 ? 0.05 : 0.035);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (!breakdown) I.bass(chord.bass + ([0, 0, 12, 0][inBar % 4]), 0.9, true);
      const UP = [0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 3, 2, 3, 1, 2];
      if (!breakdown && (loop > 0 || bar >= 4)) I.arp(chord.tones[UP[inBar]] + 12, inBar % 4 === 0 ? 0.16 : 0.1, 'pluck');
      if (loop % 2 === 1) playMelody(this.melody, s, I, 0.11);
    },
  },

  // 3. Slow and dreamy, D minor: long bass notes, a glassy bell arpeggio, a soft singing lead.
  {
    name: 'Chrome Horizon', bpm: 80,
    bars: [
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 29, tones: [57, 60, 65, 69] },  // F
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 31, tones: [55, 58, 62, 67] },  // Gm
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 33, tones: [57, 61, 64, 69] },  // A (major: back to Dm)
    ],
    melody: [
      [[0, 69, 12], [12, 72, 4]],
      [[0, 74, 8], [8, 70, 8]],
      [[0, 72, 12], [12, 69, 4]],
      [[0, 67, 16]],
      [[0, 70, 8], [8, 74, 8]],
      [[0, 77, 12], [12, 74, 4]],
      [[0, 76, 8], [8, 72, 8]],
      [[0, 73, 16]],
    ],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      if (inBar % 4 === 2) I.hat(0.1);
      else if (inBar % 2 === 1) I.hat(0.03);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar === 0) I.bass(chord.bass, 7.5);
      else if (inBar === 8) I.bass(chord.bass, 5.5);
      else if (inBar === 14) I.bass(chord.bass + 12, 1.6);
      const BELL = [0, -1, 2, -1, 3, -1, 2, -1, 1, -1, 2, -1, 3, -1, 1, 3];
      if ((loop > 0 || bar >= 2) && BELL[inBar] >= 0) I.arp(chord.tones[BELL[inBar]] + 12, inBar % 4 === 0 ? 0.13 : 0.09, 'bell');
      if (loop >= 1) playMelody(this.melody, s, I, 0.09);
    },
  },

  // 4. Dark and driving, F sharp minor: a galloping bass, sixteenth hats, tom fills, a punchy lead.
  {
    name: 'Night Pursuit', bpm: 90,
    bars: [
      { bass: 30, tones: [54, 57, 61, 66] },  // F#m
      { bass: 38, tones: [54, 57, 62, 66] },  // D
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 28, tones: [56, 59, 64, 68] },  // E
      { bass: 35, tones: [54, 59, 62, 66] },  // Bm
      { bass: 38, tones: [54, 57, 62, 66] },  // D
      { bass: 28, tones: [56, 59, 64, 68] },  // E
      { bass: 37, tones: [56, 61, 65, 68] },  // C# (major: back to F#m)
    ],
    melody: [
      [[0, 73, 4], [4, 73, 2], [6, 76, 2], [8, 78, 8]],
      [[0, 74, 8], [8, 73, 4], [12, 69, 4]],
      [[0, 76, 4], [4, 76, 2], [6, 73, 2], [8, 69, 8]],
      [[0, 71, 12], [12, 68, 4]],
      [[0, 74, 4], [4, 74, 2], [6, 78, 2], [8, 81, 8]],
      [[0, 78, 8], [8, 76, 4], [12, 74, 4]],
      [[0, 76, 8], [8, 71, 8]],
      [[0, 77, 12], [12, 73, 4]],
    ],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const fill = bar === 7 && inBar >= 12;
      I.hat(inBar % 4 === 2 ? 0.15 : inBar % 2 ? 0.06 : 0.04, inBar % 4 === 2);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar % 4 !== 1) I.bass(chord.bass + (inBar === 14 ? 12 : 0), 0.95, true);  // da-da-dum gallop
      if (fill) I.tom(50 - (inBar - 12) * 3);
      const ARP = [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 2, 1, 0, 1];
      if (!fill && (loop > 0 || bar >= 2)) I.arp(chord.tones[ARP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.17 : 0.11);
      if (loop % 2 === 1) playMelody(this.melody, s, I, 0.1);
    },
  },
];
