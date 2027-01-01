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
//   s.combo = the combo step (CONFIG.rhythm.combo): 0 = only bass, chords and a thin hat; 1 = + arpeggio and busier hats; 2 = + the tune every time
//     round; 3 = + the harmony over it. null = the song in full, as the Patchbay plays it. Only tracks with `combo: true` look at it.
//   I.shift(steps)   the notes after it, in this step, land that much later (how the jig gets its triplets)
// plus the faction tracks' instruments (choir, brass, upright bass...) in factionVoices.js and the folk ones (pipes, whistle, accordion...) in folkVoices.js.
// A track with `swing` plays its odd sixteenths late by that fraction of a step; the kick and snare stay put.
// `level` trims a dense track so all of them come out about as loud as each other.
// `echo` is the echo's delay in steps (3 unless given; the jig's follows its triplets).
// Chords are MIDI numbers: bass note + chord tones. Nothing here copies an existing tune: the chord
// loops are common ones and the melodies were written for this game.
// ---------------------------------------------------------------------------

// A melody: for each bar, a list of [step, midi, lengthInSteps].
// A tune written as letters, one per note: D is the D above middle C, d the one an octave up, '-' holds the note before it and
// '#' sharpens the note after it. `sharps` and `flats` list the letters that are always so. Returns [position, midi, length] per bar.
const tune = (sharps, flats, bars) => bars.map((bar) => {
  const out = [];
  let i = 0, up = 0;
  for (const ch of bar) {
    if (ch === '#') { up = 1; continue; }
    const L = ch.toUpperCase();
    if (ch === '-') out[out.length - 1][2]++;
    else out.push([i, { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 }[L] + (sharps.includes(L) ? 1 : 0) - (flats.includes(L) ? 1 : 0) + up + (ch !== L ? 12 : 0), 1]);
    i++; up = 0;
  }
  return out;
});

const playMelody = (mel, s, I, vol) => { for (const [st, midi, len] of mel[s.bar] || []) if (st === s.inBar) I.lead(midi, len, vol); };

// The harmony over a melody: the same rhythm, other notes (one list per bar).
const playHarmony = (mel, lines, s, I, vol) => mel[s.bar].forEach(([st, , len], n) => { if (st === s.inBar) I.lead(lines[s.bar][n], len, vol); });
// Which parts to play: at combo step n, or (the song in full) when it would by itself.
const joins = (s, n, full) => (s.combo === null || s.combo === undefined ? full : s.combo >= n);

// The tune an octave away, softly.
const playDouble = (mel, s, I, by, vol) => { for (const [st, midi, len] of mel[s.bar]) if (st === s.inBar) I.lead(midi + by, len * 0.9, vol); };
// The boss songs keep all their parts, and the combo adds to them: is it at step n (1 to 3)?
const extra = (s, n) => (s.combo || 0) >= n;

const playSlow = (notes, inBar, fn) => { for (const [st, midi, len] of notes) if (st === inBar) fn(midi, len); };

export const TRACKS = [
  // 1. The original: slow and moody, A minor.
  {
    name: 'Neon Drive', bpm: 84, combo: true,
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
    melody: [   // (only with a combo)
      [[0, 69, 6], [6, 72, 2], [8, 76, 8]],
      [[0, 77, 6], [6, 76, 2], [8, 72, 8]],
      [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 67, 4]],
      [[0, 74, 12], [12, 71, 4]],
      [[0, 72, 6], [6, 71, 2], [8, 69, 8]],
      [[0, 72, 8], [8, 69, 4], [12, 72, 4]],
      [[0, 74, 6], [6, 77, 2], [8, 74, 4], [12, 69, 4]],
      [[0, 71, 8], [8, 68, 8]],
    ],
    harmony: [[72, 76, 81], [81, 79, 77], [79, 77, 76, 72], [79, 74], [76, 74, 72], [77, 72, 77], [77, 81, 77, 74], [76, 71]],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const ARP = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 2, 1, 3];
      if (inBar % 4 === 2) I.hat(0.16);
      else if (joins(s, 1, bar >= 4) && inBar % 2 === 1) I.hat(0.05);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar % 2 === 0) I.bass(chord.bass + (inBar % 8 === 6 ? 12 : 0), 1.8);
      if (joins(s, 1, loop > 0 || bar >= 2)) I.arp(chord.tones[ARP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.2 : 0.13);
      if (joins(s, 2, false)) playMelody(this.melody, s, I, 0.1);
      if (joins(s, 3, false)) playHarmony(this.melody, this.harmony, s, I, 0.07);
    },
  },

  // 2. Faster and brighter, E minor: rolling octave bass, a rising arpeggio, a lead from the second time round.
  {
    name: 'Midnight Grid', bpm: 88, combo: true,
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
    harmony: [[76, 71, 67, 71], [76, 74, 72], [79, 74, 71], [74, 69], [76, 71, 67, 79], [84, 79, 76], [81, 76, 72], [78, 75]],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const breakdown = joins(s, 9, loop % 4 === 3 && bar < 4);            // every fourth time round: bass and arp drop out for four bars
      if (inBar % 4 === 2) I.hat(0.14, true);                 // open hat on the off-beat
      else if (joins(s, 1, true)) I.hat(inBar % 2 ? 0.05 : 0.035);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (!breakdown) I.bass(chord.bass + ([0, 0, 12, 0][inBar % 4]), 0.9, true);
      const UP = [0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 3, 2, 3, 1, 2];
      if (joins(s, 1, !breakdown && (loop > 0 || bar >= 4))) I.arp(chord.tones[UP[inBar]] + 12, inBar % 4 === 0 ? 0.16 : 0.1, 'pluck');
      if (joins(s, 2, loop % 2 === 1)) playMelody(this.melody, s, I, 0.11);
      if (joins(s, 3, false)) playHarmony(this.melody, this.harmony, s, I, 0.075);
    },
  },

  // 3. Slow and dreamy, D minor: long bass notes, a glassy bell arpeggio, a soft singing lead.
  {
    name: 'Chrome Horizon', bpm: 80, combo: true,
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
    harmony: [[74, 77], [77, 74], [77, 72], [72], [74, 79], [82, 77], [79, 76], [76]],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      if (inBar % 4 === 2) I.hat(0.1);
      else if (joins(s, 1, true) && inBar % 2 === 1) I.hat(0.03);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar === 0) I.bass(chord.bass, 7.5);
      else if (inBar === 8) I.bass(chord.bass, 5.5);
      else if (inBar === 14) I.bass(chord.bass + 12, 1.6);
      const BELL = [0, -1, 2, -1, 3, -1, 2, -1, 1, -1, 2, -1, 3, -1, 1, 3];
      if (joins(s, 1, loop > 0 || bar >= 2) && BELL[inBar] >= 0) I.arp(chord.tones[BELL[inBar]] + 12, inBar % 4 === 0 ? 0.13 : 0.09, 'bell');
      if (joins(s, 2, loop >= 1)) playMelody(this.melody, s, I, 0.09);
      if (joins(s, 3, false)) playHarmony(this.melody, this.harmony, s, I, 0.065);
    },
  },

  // 4. Dark and driving, F sharp minor: a galloping bass, sixteenth hats, tom fills, a punchy lead.
  {
    name: 'Night Pursuit', bpm: 90, combo: true,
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
    harmony: [[78, 78, 81, 85], [78, 78, 74], [81, 81, 76, 73], [76, 71], [78, 78, 83, 86], [81, 81, 78], [80, 76], [80, 77]],
    play(s, I) {
      const { inBar, bar, loop, chord } = s;
      const fill = bar === 7 && inBar >= 12;
      if (inBar % 4 === 2 || joins(s, 1, true)) I.hat(inBar % 4 === 2 ? 0.15 : inBar % 2 ? 0.06 : 0.04, inBar % 4 === 2);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (inBar % 4 !== 1) I.bass(chord.bass + (inBar === 14 ? 12 : 0), 0.95, true);  // da-da-dum gallop
      if (fill) I.tom(50 - (inBar - 12) * 3);
      const ARP = [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 2, 1, 0, 1];
      if (!fill && joins(s, 1, loop > 0 || bar >= 2)) I.arp(chord.tones[ARP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.17 : 0.11);
      if (joins(s, 2, loop % 2 === 1)) playMelody(this.melody, s, I, 0.1);
      if (joins(s, 3, false)) playHarmony(this.melody, this.harmony, s, I, 0.07);
    },
  },

  // --- The faction tracks: synthwave underneath, with a little of each faction's own music folded in. ---
  // Each one changes over four times round the chords (`loop % 4`), then starts that cycle again.
  // With a combo: 1 = a light extra line, 2 = the tune every time round, doubled softly an octave up (the Collective: down), 3 = a harmony on the faction's own instrument.

  // 5. Off-Beat Syndicate: smoky jazz in C minor. Swung, with a walking bass, a ride cymbal and chords that land off the beat.
  {
    name: 'Fashionably Late', bpm: 84, combo: true, faction: 'syndicate', level: 0.75, swing: 0.33,
    bars: [
      { bass: 36, tones: [51, 55, 58, 62] },  // Cm9
      { bass: 36, tones: [51, 55, 58, 62] },  // Cm9
      { bass: 29, tones: [56, 60, 63, 67] },  // Fm9
      { bass: 36, tones: [51, 55, 58, 62] },  // Cm9
      { bass: 32, tones: [54, 58, 60, 65] },  // Ab13
      { bass: 31, tones: [53, 59, 63, 70] },  // G7, sharp nine: the sour one
      { bass: 36, tones: [51, 55, 58, 62] },  // Cm9
      { bass: 31, tones: [53, 59, 63, 70] },  // G7 (back to Cm)
    ],
    walk: [                                   // eight notes a bar, each bar's last note leaning into the next chord
      [36, 39, 43, 45, 46, 45, 43, 39], [36, 38, 39, 43, 48, 46, 43, 42],
      [41, 44, 48, 50, 51, 48, 44, 37], [36, 39, 43, 46, 48, 46, 43, 45],
      [44, 48, 51, 54, 51, 48, 45, 44], [43, 47, 50, 53, 55, 53, 47, 37],
      [36, 39, 43, 45, 46, 45, 43, 44], [43, 45, 47, 50, 53, 50, 47, 37],
    ],
    melody: [
      [[2, 67, 2], [4, 70, 3], [7, 72, 6]],
      [[2, 75, 1], [3, 74, 1], [4, 72, 2], [6, 70, 2], [8, 67, 6]],
      [[2, 68, 2], [4, 72, 3], [7, 75, 6]],
      [[2, 74, 1], [3, 72, 1], [4, 70, 2], [6, 67, 1], [7, 66, 1], [8, 63, 6]],
      [[0, 72, 3], [3, 75, 3], [6, 78, 2], [8, 77, 6]],
      [[2, 74, 2], [4, 71, 2], [6, 68, 2], [8, 67, 3], [11, 65, 3]],
      [[0, 63, 2], [2, 67, 1], [3, 70, 1], [4, 72, 9]],
      [[8, 74, 2], [10, 70, 1], [11, 68, 1], [12, 67, 4]],
    ],
    harmony: [[63, 67, 67], [70, 70, 67, 67, 63], [65, 68, 72], [70, 67, 67, 63, 62, 58], [68, 72, 75, 72], [71, 68, 65, 62, 59], [58, 63, 67, 67], [71, 65, 65, 62]],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4;
      const trio = round === 3 && bar < 4;                       // the synths sit out: just bass, ride and horn
      if (inBar % 8 === 0 || inBar % 4 === 2 || inBar % 8 === 7 || inBar % 8 === 4) I.ride(inBar % 8 === 4 ? 0.19 : inBar % 2 ? 0.09 : 0.14);
      if (inBar % 2 === 0) I.upright(this.walk[bar][inBar / 2], 2, 1.05);
      const COMP = bar % 2 ? [2, 7, 14] : [3, 10];
      if (COMP.includes(inBar)) I.keys(chord.tones, inBar === 10 ? 5 : 2.5, 0.2);
      if (!trio && inBar === 0 && (round > 0 || bar >= 2)) I.pad(chord.tones, 16);
      if (!trio && round >= 1 && inBar % 8 === 6) I.bass(chord.bass + 12, 1.4, true);
      const ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2];
      if (!trio && (round >= 2 || (round === 0 && bar >= 4))) I.arp(chord.tones[ARP[inBar]] + 12, inBar % 4 === 0 ? 0.11 : 0.07, 'pluck');
      // the tune: the horn, then horn and synth trading two bars each, then the horn again
      const synthTurn = round === 2 && bar % 4 >= 2;
      if (round > 0 || extra(s, 2)) for (const [st, midi, len] of this.melody[bar]) if (st === inBar) { if (synthTurn) I.lead(midi, len * 0.9, 0.13); else I.horn(midi, len * 0.9, 0.4); }
      if (extra(s, 2)) playDouble(this.melody, s, I, 12, 0.045);
      const VIBES = { 5: 3, 9: 1, 13: 2 };
      if (extra(s, 1) && inBar in VIBES) I.arp(chord.tones[VIBES[inBar]] + 12, 0.09, 'bell');
      if (extra(s, 3)) this.melody[bar].forEach(([st, , len], n) => { if (st === inBar) I.horn(this.harmony[bar][n], len * 0.9, 0.26); });
    },
  },

  // 6. Pulsar Choir: evensong in D minor. An organ, a tolling bell and a chant that becomes a canon (the second voices
  //    sing the same line two beats behind, like the Choir's pilots taking their shots in turn).
  {
    name: 'Neutron Vespers', bpm: 80, combo: true, faction: 'choir', level: 0.75,
    bars: [
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 31, tones: [58, 62, 67, 70] },  // Gm
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 29, tones: [57, 60, 65, 69] },  // F
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 31, tones: [58, 62, 67, 70] },  // Gm
      { bass: 26, tones: [57, 62, 66, 69] },  // D major: the old church ending
    ],
    // Each half bar still fits when the second voices sing it half a bar later: change one and check both.
    melody: [
      [[0, 69, 6], [6, 72, 2], [8, 74, 8]],
      [[0, 77, 6], [6, 76, 2], [8, 74, 8]],
      [[0, 70, 6], [6, 69, 2], [8, 67, 8]],
      [[0, 76, 6], [6, 74, 2], [8, 72, 8]],
      [[0, 69, 6], [6, 72, 2], [8, 77, 8]],
      [[0, 74, 6], [6, 72, 2], [8, 70, 8]],
      [[0, 67, 6], [6, 69, 2], [8, 74, 8]],
      [[0, 66, 6], [6, 67, 2], [8, 69, 8]],
    ],
    harmony: [[74, 77, 77], [82, 79, 77], [74, 72, 70], [79, 77, 76], [72, 77, 81], [77, 77, 74], [70, 72, 79], [69, 71, 74]],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4;
      const bare = round === 3 && bar < 4;                       // voices, bell and drums alone
      if (inBar === 0 && bar % 4 === 0) I.toll(62, 0.38);
      if (inBar === 0) {
        if (bare || round === 0) I.choir(chord.tones.slice(0, 3), 15, 0.36, 'o');
        if (!bare) I.pad(chord.tones, 16);
        if (!bare && (round > 0 || bar >= 4)) I.organ([chord.bass + 12, ...chord.tones], 15, 0.022);
      }
      if (!bare) {
        if (inBar % 4 === 2) I.hat(0.1); else if (inBar % 2 && round >= 1) I.hat(0.03);
        if (round < 2) { if (inBar === 0) I.bass(chord.bass, 7.5); else if (inBar === 8) I.bass(chord.bass, 6); }
        else if (inBar % 2 === 0) I.bass(chord.bass + (inBar % 8 === 6 ? 12 : 0), 1.8);
        const BELL = [0, -1, 2, -1, 3, -1, 1, -1, 2, -1, 3, -1, 1, -1, 2, 3];
        if (round >= 1 && BELL[inBar] >= 0) I.arp(chord.tones[BELL[inBar]] + 12, inBar % 4 === 0 ? 0.1 : 0.07, 'bell');
      }
      if (extra(s, 2)) playDouble(this.melody, s, I, 12, 0.035);
      const HIGH = { 4: 2, 10: 3, 12: 1 };
      if (extra(s, 1) && inBar in HIGH) I.arp(chord.tones[HIGH[inBar]] + 24, 0.06, 'bell');
      if (extra(s, 3)) this.melody[bar].forEach(([st, , len], n) => { if (st === inBar) I.choir([this.harmony[bar][n]], len * 0.95, 0.32, 'a'); });
      if (round >= 1 || extra(s, 2)) for (const [st, midi, len] of this.melody[bar]) if (st === inBar) {
        I.choir([midi], len * 0.95, 0.5, 'a');
        if (round === 3 && !bare) I.lead(midi, len * 0.95, 0.06);
      }
      if (round >= 2) {                                          // the canon, an octave down
        const from = inBar >= 8 ? bar : (bar + 7) % 8, first = round === 2 && bar === 0 && inBar < 8;
        if (!first) for (const [st, midi, len] of this.melody[from]) if ((st + 8) % 16 === inBar) I.choir([midi - 12], len * 0.95, 0.42, 'a');
      }
    },
  },

  // 7. Metronome Authority: a strict march in D minor. A ticking metronome, baroque strings running round the circle of
  //    fifths, side drum, timpani and a brass fanfare. Nothing in it is ever early or late.
  {
    name: 'Tempo Giusto', bpm: 90, combo: true, faction: 'authority', level: 0.86,
    bars: [
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
      { bass: 31, tones: [58, 62, 67, 70] },  // Gm
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 29, tones: [57, 60, 65, 69] },  // F
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 28, tones: [55, 58, 64, 67] },  // E diminished
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 33, tones: [55, 61, 64, 69] },  // A7 (back to Dm)
    ],
    melody: [
      [[0, 69, 3], [3, 69, 1], [4, 74, 4], [8, 77, 3], [11, 76, 1], [12, 74, 4]],
      [[0, 74, 3], [3, 72, 1], [4, 70, 4], [8, 67, 8]],
      [[0, 67, 3], [3, 67, 1], [4, 72, 4], [8, 76, 3], [11, 74, 1], [12, 72, 4]],
      [[0, 72, 3], [3, 70, 1], [4, 69, 4], [8, 65, 8]],
      [[0, 74, 3], [3, 74, 1], [4, 77, 4], [8, 74, 3], [11, 72, 1], [12, 70, 4]],
      [[0, 70, 3], [3, 69, 1], [4, 67, 4], [8, 76, 8]],
      [[0, 73, 3], [3, 73, 1], [4, 76, 4], [8, 79, 3], [11, 77, 1], [12, 76, 4]],
      [[0, 73, 8], [8, 69, 3], [11, 71, 1], [12, 73, 4]],
    ],
    harmony: [[65, 65, 69, 74, 72, 69], [70, 67, 67, 62], [64, 64, 67, 72, 70, 67], [69, 67, 65, 60], [70, 70, 74, 70, 69, 65], [67, 65, 64, 67], [69, 69, 73, 76, 74, 73], [69, 64, 67, 69]],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4;
      const parade = round === 3 && bar < 4;                     // drums and brass alone, before everything returns
      if (inBar % 2 === 0) I.tick(inBar % 4 === 0 ? 0.2 : 0.11, inBar === 0);
      const MARCH = [0.36, 0, 0, 0.18, 0.36, 0, 0.22, 0.22, 0.36, 0, 0, 0.18, 0.36, 0.14, 0.22, 0.14];
      const roll = bar % 4 === 3 && inBar >= 8;
      if (round > 0 || bar >= 2) { const v = roll ? 0.12 + (inBar - 8) * 0.036 : MARCH[inBar]; if (v) I.side(v); }
      const drum = chord.bass < 31 ? chord.bass + 12 : chord.bass;
      if ((round > 0 || bar >= 4) && (inBar === 0 || (parade && inBar === 8) || (roll && inBar >= 12))) I.timpani(drum, inBar === 0 ? 0.8 : 0.55);
      if (!parade) {
        if (inBar % 2 === 0) I.bass(chord.bass, 1.5, true);
        if (inBar === 0 && (round > 0 || bar >= 4)) I.pad(chord.tones, 16);
        const BOW = [3, 1, 2, 1, 3, 1, 2, 1, 3, 2, 1, 2, 3, 2, 1, 0];
        if (round > 0 || bar >= 2) I.strings(chord.tones[BOW[inBar]] + 12, 1, inBar % 4 === 0 ? 0.19 : 0.13);
        if (round === 2 && inBar % 4 === 0) I.arp(chord.tones[[0, 1, 2, 3][inBar / 4]] + 12, 0.17);
      }
      if (extra(s, 2)) playDouble(this.melody, s, I, 12, 0.045);
      if (extra(s, 1) && inBar % 4 === 2) I.arp(chord.tones[[3, 2, 3, 1][inBar >> 2]] + 12, 0.13, 'pluck');
      if (extra(s, 3)) this.melody[bar].forEach(([st, , len], n) => { if (st === inBar) I.brass([this.harmony[bar][n]], len * 0.88, 0.09); });
      if (round === 1 || round === 3 || (round === 0 && extra(s, 2))) for (const [st, midi, len] of this.melody[bar]) if (st === inBar) {
        I.brass([midi, midi - 12], len * 0.88, 0.15);
        if (round === 3 && !parade) I.lead(midi, len * 0.88, 0.05);
      }
      if (round === 2) playMelody(this.melody, s, I, 0.13);      // the synths have the fanfare this time, over brass chords
      if (round === 2 && (inBar === 0 || inBar === 3 || inBar === 8)) I.brass(chord.tones.slice(0, 3).map((m) => m - 12), inBar === 3 ? 1 : 2, 0.09);
    },
  },

  // 8. Synthwave Collective: the pure thing, and the brightest, in D major. It is built the way a loop station is, one part at a
  //    time: arp, square-wave bass, bit-crusher, then a saw lead, with a bass drop in the middle.
  {
    name: 'Nobody Owns the Beat', bpm: 88, combo: true, faction: 'collective', level: 0.78,
    bars: [
      { bass: 35, tones: [54, 59, 62, 66] },  // Bm
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 38, tones: [57, 62, 66, 69] },  // D
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 35, tones: [54, 59, 62, 66] },  // Bm
      { bass: 33, tones: [57, 61, 64, 69] },  // A
    ],
    melody: [
      [[0, 74, 3], [3, 76, 3], [6, 78, 4], [10, 76, 2], [12, 74, 4]],
      [[0, 74, 3], [3, 71, 3], [6, 74, 10]],
      [[0, 78, 3], [3, 81, 3], [6, 78, 4], [10, 76, 2], [12, 74, 4]],
      [[0, 76, 12], [12, 73, 4]],
      [[0, 74, 3], [3, 76, 3], [6, 78, 4], [10, 79, 2], [12, 78, 4]],
      [[0, 76, 3], [3, 73, 3], [6, 76, 10]],
      [[0, 78, 3], [3, 81, 3], [6, 83, 6], [12, 81, 4]],
      [[0, 81, 3], [3, 78, 3], [6, 76, 10]],
    ],
    harmony: [[78, 79, 83, 79, 78], [79, 74, 79], [81, 86, 81, 79, 78], [81, 76], [79, 79, 81, 83, 81], [81, 76, 81], [83, 86, 86, 86], [85, 81, 81]],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4, intro = round === 0;
      const breakdown = round === 2 && bar < 4, full = !breakdown;
      const UP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
      I.arp(chord.tones[UP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.17 : 0.11);
      if (full && (!intro || bar >= 2) && inBar % 2 === 0) I.squareBass(chord.bass + (inBar % 8 === 6 ? 12 : 0), 1.7, 0.7);
      if (!intro || bar >= 4) { if (inBar === 0) I.pad(chord.tones, 16); }
      if (full && (!intro || bar >= 4)) I.hat(inBar % 4 === 2 ? 0.14 : inBar % 2 ? 0.05 : 0.03, inBar % 4 === 2);
      if ((breakdown || round === 3 || (intro && bar >= 6)) && inBar % 2 === 0) I.crush(chord.tones[[3, 1, 2, 0, 3, 2, 1, 2][inBar / 2]] + 12, 0.13);
      if (round === 2 && bar === 2 && inBar === 0) I.riser(32, 0.16);
      if (breakdown && bar === 3 && inBar >= 8) I.tom(45 + (inBar - 8));
      if (round === 2 && bar === 4 && inBar === 0) I.bassDrop(0.6);
      if (bar === 7 && inBar >= 12 && !breakdown) I.tom(50 - (inBar - 12) * 3);
      if (extra(s, 2)) playDouble(this.melody, s, I, -12, 0.06);
      const SPARK = { 3: 2, 6: 3, 11: 1, 14: 2 };
      if (extra(s, 1) && inBar in SPARK) I.arp(chord.tones[SPARK[inBar]] + 24, 0.08, 'bell');
      if (round === 1 || round === 3 || (round === 2 && bar >= 4) || extra(s, 2)) {
        const line = this.melody[bar], k = line.findIndex(([st]) => st === inBar);
        if (k >= 0) {
          const [, midi, len] = line[k], before = k ? line[k - 1][1] : midi;
          I.superSaw(midi, len * 0.92, 0.105, before);
          if (extra(s, 3)) I.superSaw(this.harmony[bar][k], len * 0.92, 0.055, k ? this.harmony[bar][k - 1] : this.harmony[bar][k]);
          if (round === 3) {                                     // a second saw below it, on the nearest chord note
            let low = midi - 3; while (!chord.tones.some((n) => (n - low) % 12 === 0)) low--;
            I.superSaw(low, len * 0.92, 0.06, low);
          }
        }
      }
    },
  },

  // --- Celtic synthwave: bagpipes and whistle on top, synths underneath. The bass always lands on the beat. All original tunes. ---

  // 9. A reel in E dorian: a whistle states the tune, the beat arrives with the pipes, then a break, and the synths take a turn.
  {
    name: 'The Perihelion Reel', bpm: 90, style: 'celtic', level: 0.64,
    bars: [
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
      { bass: 26, tones: [54, 57, 62, 66] },  // D
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [52, 57, 61, 64] },  // A (major: the dorian colour)
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 26, tones: [54, 57, 62, 66] },  // D
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
    ],
    melody: tune('FC', '', [
      'B-GBeBGBEFGAB-AG', 'F-AFdAFADEFGA-Bc', 'dBGBdgfgedBAG-AB', 'cAEAceaecBAGE-FG',
      'e-gfe-Bee-gfeBGB', 'd-gfd-Bdg-fgdBAG', 'f-afd-AFfedcdBAF', 'G-BGE-GBe-dBE---',
    ]),
    slow: [[[0, 76, 12], [12, 74, 4]], [[0, 78, 8], [8, 74, 8]], [[0, 79, 12], [12, 78, 4]], [[0, 76, 16]]],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4;
      const rest = round === 2 && bar < 4, synths = round === 2 && !rest, full = round > 0 && !rest;
      const BODHRAN = [0.5, 0, 0.2, 0.26, 0.38, 0, 0.2, 0.26, 0.5, 0, 0.2, 0.26, 0.38, 0.2, 0.26, 0.2];
      if (!rest && (round > 0 || bar >= 2) && BODHRAN[inBar]) I.bodhran(BODHRAN[inBar], inBar % 8 === 0 ? 0 : 1);
      if (inBar === 0) I.pad(chord.tones, 16);
      if (full) I.hat(inBar % 4 === 2 ? 0.13 : 0.045, inBar % 4 === 2);
      if (round === 0 && inBar % 2 === 0) I.harp(chord.tones[[0, 1, 2, 3, 2, 1, 2, 3][inBar / 2]], 0.17);
      if (!rest && (round > 0 || bar >= 4) && inBar % 2 === 0) I.squareBass(chord.bass, 1.7, inBar % 4 ? 0.45 : 0.7);
      if (full) I.arp(chord.tones[[0, 2, 1, 3][inBar % 4]], inBar % 4 === 0 ? 0.09 : 0.06);
      if (full && inBar % 2 === 0) I.chug(chord.bass + 12, inBar % 4 ? 1.2 : 1.8, inBar % 4 ? 0.1 : 0.22);
      if (rest) {                                                // the beat stays, everything else holds its breath
        if (inBar === 0) I.drone(52, 16, 0.07);
        playSlow(this.slow[bar], inBar, (midi, len) => I.whistle(midi, len, 0.21, 0));
        if (bar === 3 && inBar >= 8) I.tom(45 + (inBar - 8));
      }
      for (const [st, midi, len] of this.melody[bar]) if (st === inBar) {
        const cut = st % 4 === 0 ? midi + (midi > 74 ? 3 : 5) : 0;   // the grace note that separates piped notes
        if (round === 0) I.whistle(midi, len, 0.21, cut);
        else if (synths) I.superSaw(midi, len, 0.075, midi);
        else if (full) I.pipes(midi, len, 0.2, cut);
        if (round === 3) I.whistle(midi + (midi < 74 ? 12 : 0), len, 0.13, 0);
      }
    },
  },

  // 10. A jig in A dorian: three notes to every beat over the same steady kick, so the beat you fire on is as plain as ever.
  {
    name: 'The Satellite Jig', bpm: 88, style: 'celtic', level: 0.64, echo: 8 / 3,
    bars: [
      { bass: 33, tones: [52, 57, 60, 64] },  // Am
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [52, 57, 60, 64] },  // Am
      { bass: 28, tones: [52, 55, 59, 64] },  // Em
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [52, 57, 60, 64] },  // Am
      { bass: 33, tones: [55, 57, 60, 64] },  // Am7
    ],
    melody: tune('F', '', [                       // twelve to the bar
      'A-BcBAe-dcBA', 'G-ABAGd-BGBd', 'A-BcdeagedcB', 'G-EE-GB-GE--',
      'c-egecc-egeg', 'B-dgdBB-dgag', 'a-geagedcBcd', 'e-dBAGA-----',
    ]),
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4, part = inBar % 4;
      if (inBar === 0) I.pad(chord.tones, 16);
      if (part === 3) return;                                    // three notes to the beat: the fourth step is spare
      I.shift(part / 3);
      const third = 4 / 3, k = (inBar - part) / 4 * 3 + part;    // k = which of the bar's twelve this is
      const rest = round === 2 && bar < 4, synths = round === 2 && !rest, full = round > 0 && !rest;
      if (!rest && (round > 0 || bar >= 2)) I.bodhran([0.5, 0.18, 0.3][part], part === 0 && k % 6 === 0 ? 0 : 1);
      if (full) I.hat(part === 2 ? 0.11 : 0.04, part === 2);
      if (round === 0 || rest) I.harp(chord.tones[[0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1][k]] + (rest ? 12 : 0), 0.17);
      if (!rest && (round > 0 || bar >= 4) && part !== 1) I.squareBass(chord.bass, part ? 1.1 : 2.2, part ? 0.4 : 0.7);
      if (full) I.arp(chord.tones[[0, 2, 3][part]], part === 0 ? 0.09 : 0.06);
      if (full && part === 0) I.chug(chord.bass + 12, 2, 0.22);
      if (rest && k === 0) I.drone(57, 16, 0.07);
      if (rest && bar === 3 && k >= 6) I.tom(43 + k);
      for (const [st, midi, len] of this.melody[bar]) if (st === k) {
        const cut = part === 0 ? midi + (midi > 74 ? 3 : 5) : 0;
        if (round === 0 || rest) I.whistle(midi, len * third, 0.21, cut);
        else if (synths) I.superSaw(midi, len * third, 0.075, midi);
        else I.pipes(midi, len * third, 0.2, cut);
        if (round === 3) I.whistle(midi + (midi < 74 ? 12 : 0), len * third, 0.13, 0);
      }
    },
  },

  // 11. A slow air in D: harp and low whistle over wide pads, the pipes and their drone taking the tune over.
  {
    name: 'The Long Dark Shore', bpm: 80, style: 'celtic', level: 0.7,
    bars: [
      { bass: 26, tones: [57, 62, 66, 69] },  // D
      { bass: 35, tones: [54, 59, 62, 66] },  // Bm
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 26, tones: [57, 62, 66, 69] },  // D
      { bass: 35, tones: [54, 59, 62, 66] },  // Bm
      { bass: 31, tones: [55, 59, 62, 67] },  // G
      { bass: 33, tones: [57, 62, 64, 69] },  // A (suspended)
      { bass: 26, tones: [57, 62, 66, 69] },  // D
    ],
    melody: [
      [[0, 69, 4], [4, 74, 8], [12, 76, 2], [14, 74, 2]],
      [[0, 71, 8], [8, 69, 4], [12, 66, 4]],
      [[0, 67, 4], [4, 71, 6], [10, 74, 2], [12, 71, 4]],
      [[0, 69, 12], [12, 66, 2], [14, 67, 2]],
      [[0, 69, 4], [4, 74, 6], [10, 76, 2], [12, 78, 4]],
      [[0, 79, 6], [6, 78, 2], [8, 76, 2], [10, 74, 2], [12, 71, 4]],
      [[0, 76, 6], [6, 74, 2], [8, 71, 4], [12, 69, 4]],
      [[0, 74, 14]],
    ],
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4;
      const hush = round === 3 && bar < 4, big = round >= 2 && !hush;
      if (inBar === 0) I.pad(chord.tones, 16);
      const HARP = [0, -1, 1, -1, 2, -1, 3, -1, 2, -1, 3, -1, 2, -1, 1, -1];
      if (HARP[inBar] >= 0) I.harp(chord.tones[HARP[inBar]] + (inBar >= 8 ? 12 : 0), inBar % 8 === 0 ? 0.2 : 0.14);
      if (!hush && (round > 0 || bar >= 4)) {
        if (inBar % 4 === 2) I.hat(0.08); else if (inBar % 2 && big) I.hat(0.03);
        if (!big) { if (inBar === 0) I.bass(chord.bass, 7.5); else if (inBar === 8) I.bass(chord.bass, 6); }
        const SKIN = [0.42, 0, 0, 0.18, 0, 0, 0.26, 0, 0.36, 0, 0, 0.18, 0, 0, 0.26, 0.16];
        if (SKIN[inBar]) I.bodhran(SKIN[inBar], inBar ? 1 : 0);
      }
      if (big) {
        if (inBar === 0) I.drone(50, 16, 0.07);
        if (inBar % 2 === 0) I.squareBass(chord.bass, 1.7, inBar % 4 ? 0.35 : 0.6);
        if (inBar % 2 === 1) I.arp(chord.tones[[1, 2, 3, 2][(inBar - 1) / 2 % 4]] + 12, 0.07);
      }
      playSlow(this.melody[bar], inBar, (midi, len) => {
        if (round < 2 || hush) I.whistle(midi, len, 0.21, 0);
        else I.pipes(midi, len, 0.18, inBar % 4 === 0 ? midi + 3 : 0);
        if (round === 3 && !hush) I.whistle(midi, len, 0.16, 0);
        if (round === 2 && bar >= 4) { let low = midi - 3; while (!chord.tones.some((n) => (n - low) % 12 === 0)) low--; I.superSaw(low, len * 0.95, 0.04, low); }
      });
    },
  },

  // --- Pirate synthwave: an accordion on deck, boots on the planks, synths below. ---

  // 12. A swaggering shanty in D minor, long-short long-short, with a crew that joins in.
  {
    name: 'Dead Reckoning', bpm: 86, style: 'pirate', level: 0.74, echo: 8 / 3,
    bars: [
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 34, tones: [58, 62, 65, 70] },  // Bb
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
      { bass: 36, tones: [55, 60, 64, 67] },  // C
      { bass: 33, tones: [57, 61, 64, 69] },  // A
      { bass: 26, tones: [57, 62, 65, 69] },  // Dm
    ],
    melody: tune('', 'B', [                   // twelve to the bar
      'D-FA-Ad-cA-F', 'E-CG-Gc-BG-E', 'F-DB-Bd-cB-A', 'A-A#c-#ce-d#cBA',
      'd-df-fa-gf-d', 'c-ce-eg-fe-c', '#c-de-fe-d#cBA', 'D-FA-dA-FD--',
    ]),
    play(s, I) {
      const { inBar, bar, chord } = s, round = s.loop % 4, part = inBar % 4;
      const rest = round === 2 && bar < 4, synths = round === 2 && !rest, full = round > 0 && !rest;
      if (inBar === 0 && (round > 0 || bar >= 4)) I.pad(chord.tones, 16);
      if (part === 0 && (round > 0 || bar >= 2)) I.stomp(inBar % 8 === 0 ? 0.6 : 0.45);
      // the crew: a hum under the quiet part, and a shout to close each half of the tune
      if (rest && inBar === 0) I.choir(chord.tones.slice(0, 3).map((n) => n - 12), 15, 0.4, 'o');
      if (full && bar % 4 === 3 && inBar === 12) I.choir([chord.tones[0] - 12, chord.tones[1] - 12, chord.tones[3] - 12], 2.5, 0.75, 'a');
      if (part === 3) return;                                    // three notes to the beat, as in the jig
      I.shift(part / 3);
      const third = 4 / 3, k = (inBar - part) / 4 * 3 + part;
      if (full) I.hat(part === 2 ? 0.09 : 0.03, part === 2);
      if (part) I.accordion(chord.tones.slice(0, 3), 0.7, rest || round === 0 ? 0.035 : 0.028, 0.3);   // oom-PAH-PAH
      if (!rest && (round > 0 || bar >= 4) && part === 0) I.squareBass(chord.bass, 2.6, 0.75);
      if (full) I.arp(chord.tones[[0, 2, 3][part]] + (synths ? 12 : 0), part === 0 ? 0.09 : 0.055);
      if (rest && bar === 3 && k >= 6) I.tom(43 + k);
      for (const [st, midi, len] of this.melody[bar]) if (st === k) {
        if (synths) I.superSaw(midi, len * third * 0.95, 0.085, midi);
        else I.accordion([midi], len * third * 0.93, 0.19, part === 0 ? 0.35 : 0.1);
        if (round === 3) { I.whistle(midi + (midi < 74 ? 12 : 0), len * third, 0.12, 0); if (part === 0) I.strings(midi, 2.4, 0.1); }
      }
    },
  },
];
