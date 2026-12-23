// ---------------------------------------------------------------------------
// story.js - the run's story beats (design doc phase 5b): short radio messages shown as text cards on the run screen.
//
//   STORY[id] = { speaker, faction, lines: [...] | (data) => [...], choice? }
//     speaker  who is on the radio;  faction  their colour (CONFIG.factions; 'collective' = the Patchbay, your side)
//     lines    shown one at a time, each with a short burst of radio static and a blip (radioLine below)
//     of(data) (optional) parts of the card that depend on the run (the distress call: whose ship it is)
//     choice   a question with PAY or REFUSE (run.offerTerms, run.answerOffer): 'offer' = the Fat Cat's pay-per-beat deal,
//              'overlook' = he forgets the ships you just shot down, for a cut of the mission's pay (data.overlook)
//   Ids the run uses: intro, arrive_<sector>, offer_syndicate, offer_overlook, boss_<sector> (the taunt before a boss), beaten_<sector>, ending.
//   Voices may come in phase 8, once the script is settled; until then: text + radio sound.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { callLines } from './distress.js';

const st = (d, k) => (d && d.standing ? d.standing[k] || 0 : 0);

export const STORY = {
  intro: { speaker: 'PATCHBAY', faction: 'collective', lines: [
    'Patchbay to all Collective pilots. The galactic beat is fading.',
    'Whoever reaches the core can reset it, and choose the rhythm for the next age.',
    'The Authority wants to keep it. The Choir wants to worship it. The Syndicate wants to sell it.',
    'We want it free. Nobody owns the beat. Fly for the core.',
  ] },
  arrive_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', lines: [
    'Well, well. A Collective kid, flying through my reaches.',
    'Out here the beat costs money, kid. Pay-per-beat. Stop paying and your engines stutter.',
    'Fly a job or two. Then we talk business.',
  ] },
  offer_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', choice: 'offer', lines: () => [
    'You fly alright, kid. So here is my offer.',
    `${CONFIG.run.standing.offer.price} credits, and my crews treat you like family. Some of them might even fly for you.`,
    'Refuse, and every gun in the Syndicate comes after you. The Authority will like it, mind.',
  ] },
  offer_overlook: { speaker: 'THE FAT CAT', faction: 'syndicate', choice: 'overlook', lines: (d) => [
    ...((d && d.stats && d.stats.missions) % 2 ? ['Those were my ships, kid. My boys are upset.'] : ['You owe me some paint, kid. And some ships to put it on.']),
    `But I hear the job paid well. ${(d && d.overlook && d.overlook.price) || 100} credits, and I never saw a thing.`,
  ] },
  distress: { speaker: 'UNKNOWN CALLER', faction: 'collective', choice: 'distress', lines: (d) => callLines(d && d.distress, CONFIG.run.sectors[d ? d.sectorIdx : 0]),
    of: (d) => (d && d.distress && d.distress.faction ? { speaker: `${CONFIG.factions[d.distress.faction].short} FREIGHTER`, faction: d.distress.faction, ship: 'freighter' } : null) },
  boss_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', lines: (d) => (st(d, 'syndicate') > 0 ? [
    'Business is business, kid. The lane through my pulsar is not for sale.',
    'Some of my boys like you, though. Do not count on all of them.',
  ] : [
    d && d.flags && d.flags.paid ? 'You paid once, kid. Then you shot up my boys.' : 'You should have paid, kid.',
    'Boys! Open the Honky-Tonk. Let us show this one what the beat really costs.',
  ]) },
  beaten_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', lines: [
    'Alright, alright! Take the lane, kid.',
    'The Choir pulsar is next. And they do not take bribes.',
  ] },
  arrive_choir: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'Little noise-maker. You come to our shrine without a hymn.',
    'The beat is holy. It is not yours to free.',
  ] },
  boss_choir: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'Descant, rise. Sing this one to silence.',
    'Magnificat, take up the hymn.',
  ] },
  beaten_choir: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'You have broken the Magnificat. It does not matter.',
    'I go ahead to the core, to sing the last note. Follow if you dare.',
  ] },
  arrive_authority: { speaker: 'IL MAESTRO', faction: 'authority', lines: [
    'Collective pilot. You are flying without a licence.',
    'Garrison Orbit is closed. The core is closed. Turn back, or be corrected.',
  ] },
  boss_authority: { speaker: 'IL MAESTRO', faction: 'authority', lines: (d) => [
    'A battuta! Back in strict time, all of you.',
    'The Maestoso holds the blockade. Nothing passes out of time.',
    ...(st(d, 'authority') >= 2 ? ['AUTHORITY PILOT, on a side channel: some of us remember the pirates you broke. We fly with you.'] : []),
  ] },
  beaten_authority: { speaker: 'IL MAESTRO', faction: 'authority', lines: [
    '...The blockade is broken. The core is open.',
    'Go, then. Before the Choir sings it shut.',
  ] },
  arrive_core: { speaker: 'PATCHBAY', faction: 'collective', lines: [
    'That is the core. A black hole, its jet swinging like a giant metronome.',
    'The Precentor\'s flagship got there first. Beat them to the jet.',
  ] },
  boss_core: { speaker: 'THE PRECENTOR', faction: 'choir', lines: (d) => [
    'Listen. This is the last hymn.',
    ...(st(d, 'authority') >= CONFIG.run.standing.finaleHelp ? ['AUTHORITY WING: Maestro\'s orders. We are with you to the end.'] : []),
    ...(st(d, 'syndicate') >= CONFIG.run.standing.finaleHelp ? ['SYNDICATE WING: The Fat Cat says you are good for it. Let\'s go.'] : []),
  ] },
  beaten_core: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'The hymn... is out of time...',
  ] },
  ending: { speaker: 'PATCHBAY', faction: 'collective', lines: [
    'The beat is reset. And it is free. Nobody owns it now.',
    'Every ship in the galaxy runs on your rhythm tonight. Good flying, Superstar.',
  ] },
};

export const storyLines = (id, data) => { const c = STORY[id]; if (!c) return []; return typeof c.lines === 'function' ? c.lines(data) : c.lines; };
export const storyCard = (id, data) => { const c = STORY[id]; return c && c.of ? { ...c, ...c.of(data) } : c; };
export const factionColour = (f) => '#' + ((CONFIG.factions[f] || CONFIG.factions.collective).badge).toString(16).padStart(6, '0');

// A line of radio chatter: a crackle of static, then a short blip (WebAudio, no sound files). rig = audio.rig()
export function radioLine(rig, last = false) {
  if (!rig) return;
  const { ac, master, noise } = rig, t = ac.currentTime;
  const n = ac.createBufferSource(); n.buffer = noise;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.02, t + 0.16); g.gain.linearRampToValueAtTime(0, t + 0.22);
  n.connect(bp); bp.connect(g); g.connect(master);
  n.start(t, Math.random() * 0.5, 0.25);
  const o = ac.createOscillator(), og = ac.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(last ? 1250 : 1650, t + 0.18); if (last) o.frequency.setValueAtTime(950, t + 0.26);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000;
  og.gain.setValueAtTime(0, t + 0.18); og.gain.linearRampToValueAtTime(0.05, t + 0.19); og.gain.setValueAtTime(0.05, t + (last ? 0.33 : 0.24)); og.gain.linearRampToValueAtTime(0, t + (last ? 0.35 : 0.26));
  o.connect(lp); lp.connect(og); og.connect(master);
  o.start(t + 0.17); o.stop(t + 0.4);
}
