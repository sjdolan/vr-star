// ---------------------------------------------------------------------------
// story.js - the run's story beats (design doc phase 5b): short radio messages shown as text cards on the run screen.
//
//   STORY[id] = { speaker, faction, lines: [...] | (data) => [...], choice? }
//     speaker  who is on the radio;  faction  their colour (CONFIG.factions; 'collective' = the Patchbay, your side)
//     lines    shown one at a time, each spoken by its character's radio voice (radio/voices.js); the next one waits for it
//     picture  'carrier' = your own carrier as far as it is built, instead of the speaker's ship
//     of(data) (optional) parts of the card that depend on the run (the distress call: whose ship it is)
//     choice   a question with PAY or REFUSE (run.offerTerms, run.answerOffer): 'offer' = the Fat Cat's pay-per-beat deal,
//              'overlook' = he forgets the ships you just shot down, for a cut of the mission's pay (data.overlook)
//   Ids the run uses: intro, arrive_<sector>, offer_syndicate, offer_overlook, boss_<sector> (the boss's hail), beaten_<sector>, ending, core_<chapter> (what happened with the Oratorio: run/oratorio.js, data.encore).
//   A line that opens with somebody else's name ("SYNDICATE WING: ...") is spoken by them (lineVoice below).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { eventPage } from './events.js';
import { callLines } from './distress.js';

const st = (d, k) => (d && d.standing ? d.standing[k] || 0 : 0);

export const STORY = {
  // Once you have won a run, the song has started over: everybody has forgotten you, except the Patchbay (Stephen, 1 Jan). d.again / d.oratorio: run.js fresh()
  intro: { speaker: 'PATCHBAY', faction: 'collective', lines: (d) => (d && (d.again || d.oratorio) ? [
    'Patchbay to all Collective pilots. The song has started over.',
    'It always does, until somebody sets the beat free. They forget. We remember.',
    d.oratorio ? 'The Oratorio is still out there, at the core.' : 'The Choir is racing for the core again. So are we.',
    'Nobody owns the beat. Fly for the core.',
  ] : [
    'Patchbay to all Collective pilots. The galactic beat is fading, and every ship runs on it.',
    'Whoever reaches the core can reset it, and choose the rhythm for the next age.',
    'The Authority wants to keep it. The Choir wants to turn it into one endless hymn. The Syndicate wants to sell it.',
    'We want it free. Nobody owns the beat. Fly for the core.',
  ]) },
  // A run that builds the Loop Station (run/carrierBuild.js) opens with this instead, and each sector's boss gives up a main part. picture: 'carrier' = the page shows it as it is now
  build_start: { speaker: 'PATCHBAY', faction: 'collective', picture: 'carrier', lines: (d) => [
    // (every run starts the song over: everybody forgets, and the carrier is an empty hull again. Only the Patchbay remembers)
    ...(d && d.volume > CONFIG.run.loopStation.fromVolume
      ? ['The song has started over, pilot. They forget. We remember, and we still have the plans for the Loop Station.', 'But it\'s an empty hull again: no engine, no shield domes, no guns.']
      : ['The song has started over, pilot, but we kept your scan. We know how to break the Oratorio. It takes another carrier.', 'So we\'re building one: the Loop Station. Right now it\'s an empty hull. No engine, no shield domes, no guns.']),
    'Three sector bosses have what we need. Beat them, and bring it home.',
    'Look for our mark on your map too. Win there, and you can take something for the carrier.',
  ] },
  part_engine: { speaker: 'PATCHBAY', faction: 'collective', picture: 'carrier', lines: [
    'You took the engine out of the Honky-Tonk? The Fat Cat must be crying into his whiskers.',
    'It\'s bolted on, and it runs. The Loop Station can jump.',
    'Shield domes next. The Magnificat has the best in the galaxy.',
  ] },
  part_domes: { speaker: 'PATCHBAY', faction: 'collective', picture: 'carrier', lines: [
    'Three shield domes, straight off the Magnificat. They still hum a little hymn.',
    'We\'re teaching them a better song.',
    'Now it needs teeth. Il Maestro keeps the biggest guns there are.',
  ] },
  part_guns: { speaker: 'PATCHBAY', faction: 'collective', picture: 'carrier', lines: [
    'The Maestoso\'s guns are on board. That\'s everything, pilot.',
    'The Loop Station is whole. Look at it. We built that.',
    'You cleared the way to the core. Go on ahead.',
  ] },
  arrive_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', lines: [
    'Well, well. A Collective kid, flying through my reaches.',
    'Out here the beat costs money, kid. Pay-per-beat. Stop paying and your engines stutter.',
    'Let\'s see how long you last out here. Then we talk business.',
  ] },
  offer_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', choice: 'offer', lines: () => [
    'You fly alright, kid. So here\'s my offer.',
    `${CONFIG.run.standing.offer.price} credits, and the family remembers it. When it counts, some of my boys might even fly for you.`,
    'Refuse, and every gun in the Syndicate comes after you. The Authority will like you for it, mind.',
  ] },
  offer_overlook: { speaker: 'THE FAT CAT', faction: 'syndicate', choice: 'overlook', lines: (d) => [
    ...((d && d.stats && d.stats.missions) % 2 ? ['Those were my ships, kid. My boys are upset.'] : ['You owe me some paint, kid. And some ships to put it on.']),
    `But I hear the job paid well. ${(d && d.overlook && d.overlook.price) || 100} credits, and I never saw a thing.`,
  ] },
  distress: { speaker: 'UNKNOWN CALLER', faction: 'collective', choice: 'distress', lines: (d) => callLines(d && d.distress, CONFIG.run.sectors[d ? d.sectorIdx : 0]),
    of: (d) => (d && d.distress && d.distress.faction ? { speaker: `${CONFIG.factions[d.distress.faction].short} FREIGHTER`, faction: d.distress.faction, ship: 'freighter' } : null) },
  // an UNKNOWN SIGNAL (run/events.js): the page comes from run.data.event, with its own buttons
  event: { speaker: '', faction: 'collective', lines: (d) => eventPage(d).lines, of: (d) => { const p = eventPage(d); return { ...p, choice: p.buttons.length > 1 ? 'event' : null }; } },
  // The four bosses hail you as the fight opens (run/bossHail.js): two messages, with a title card between them (hail = their ship, and a line about them).
  // Any lines after those two are friends of yours, on the radio once the fight is on.
  boss_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', hail: { ship: 'HONKY-TONK', tag: 'The beat costs extra!' }, lines: (d) => (st(d, 'syndicate') > 0 ? [
    'Business is business, kid. The lane through my pulsar isn\'t for sale.',
    'Some of my boys like you, though. Don\'t count on all of them.',
  ] : [
    d && d.flags && d.flags.paid ? 'You paid once, kid. Then you shot up my boys.' : 'You should\'ve paid, kid.',
    'Boys! Open the Honky-Tonk. Let\'s show this one what the beat really costs.',
  ]) },
  beaten_syndicate: { speaker: 'THE FAT CAT', faction: 'syndicate', lines: [
    'Alright, alright! Take the lane, kid.',
    'The Choir pulsar is next. And they don\'t take bribes.',
  ] },
  arrive_choir: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'Little noise-maker. You come to our shrine without a hymn.',
    'The beat is holy. It is not yours to free.',
  ] },
  boss_choir: { speaker: 'THE PRECENTOR', faction: 'choir', hail: { ship: 'MAGNIFICAT', tag: 'Bow your head. Or lose it.' }, lines: [
    'Still here, little noise-maker? You even fight out of tune.',
    'Magnificat, take up the hymn. Descant, sing this one to silence.',
  ] },
  beaten_choir: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'You have broken the Magnificat. I was never aboard.',
    'I go ahead to the core, to sing the last note. The Authority lets hymns pass. It will not let you.',
  ] },
  arrive_authority: { speaker: 'IL MAESTRO', faction: 'authority', lines: [
    'Collective pilot. You are flying without a licence.',
    'The Authority keeps the beat. It always has. The core is closed. Turn back, or be corrected.',
  ] },
  boss_authority: { speaker: 'IL MAESTRO', faction: 'authority', hail: { ship: 'MAESTOSO', tag: 'Strictly on time!' }, lines: (d) => [
    'Unlicensed pilot. The Maestoso holds this blockade. Nothing passes out of time.',
    'A battuta! In strict time, all of you. Correct this one.',
    ...(st(d, 'authority') >= 2 ? ['AUTHORITY PILOT: Some of us remember the pirates you broke. We fly with you.'] : []),
  ] },
  beaten_authority: { speaker: 'IL MAESTRO', faction: 'authority', lines: [
    '...The blockade is broken. The core is open.',
    'Go, then. Before the Choir sings it shut.',
  ] },
  arrive_core: { speaker: 'PATCHBAY', faction: 'collective', lines: (d) => [
    'That\'s the core. A black hole, its jet swinging like a giant metronome. That swing is the beat.',
    'The Precentor got there first. Stop them before the last note.',
    ...(d && d.carrier ? ['The Oratorio will come again. This time, so will we. Beat the Precentor, and hold on.'] : []),
    ...(d && d.oratorio === 1 ? [d.volume >= CONFIG.run.oratorio.scanVolume ? `The Oratorio will come again. We fitted a scanner this time: stay within ${CONFIG.run.oratorio.scan.range} metres of it for ${CONFIG.run.oratorio.scan.seconds} seconds.` : 'And watch out for the Oratorio. If you see it, run.'] : []),
    ...(d && d.oratorio === 2 && !d.carrier ? ['The Oratorio will come again. We know its weak points, but we can\'t break them yet. When you see it, run.'] : []),
  ] },
  boss_core: { speaker: 'THE PRECENTOR', faction: 'choir', hail: { ship: 'THE AMEN', tag: 'One last hymn!' }, lines: (d) => [
    'You followed me to the end of the song, little noise-maker. Listen. This is the last hymn.',
    'When it ends, there will be no beat but ours. Sing with us, or be silent.',
    ...(st(d, 'authority') >= CONFIG.run.standing.finaleHelp ? ['AUTHORITY WING: Maestro\'s orders. We are with you to the end.'] : []),
    ...(st(d, 'syndicate') >= CONFIG.run.standing.finaleHelp ? ['SYNDICATE WING: The Fat Cat says you are good for it. Let\'s go.'] : []),
  ] },
  beaten_core: { speaker: 'THE PRECENTOR', faction: 'choir', lines: [
    'The hymn... is out of time...',
  ] },
  // After the Oratorio (run/oratorio.js). d.encore = { chapter, escaped, scanned, fell }
  core_escape: { speaker: 'PATCHBAY', faction: 'collective', lines: (d) => [
    d && d.encore && d.encore.fell ? 'We pulled you out of the wreckage just in time. The Precentor is gone. You did it.' : 'You\'re out. The Precentor is gone. You did it.',
    'But the Oratorio holds the core now. Until that carrier is gone, the beat isn\'t free.',
    'Nothing we fired left a mark. Turn it up to volume 7 and go back. Next time we bring a scanner.',
  ] },
  core_scan: { speaker: 'PATCHBAY', faction: 'collective', lines: (d) => (d && d.encore && d.encore.scanned ? [
    d.encore.fell ? 'We pulled you out just in time, and the scan came through. Three shield domes, and behind them a reactor, deep inside the hull.' : 'The scan came through. Three shield domes, and behind them a reactor, deep inside the hull.',
    'A fighter can\'t do this alone. To crack a carrier, you need a carrier.',
    'We don\'t have one. Yet.',
  ] : [
    d && d.encore && d.encore.fell ? 'We got you out, but the scan wasn\'t finished.' : 'You\'re out, but the scan wasn\'t finished.',
    `We need ${CONFIG.run.oratorio.scan.seconds} seconds close to its hull. Go back and get them.`,
    `Volume ${CONFIG.run.oratorio.scanVolume + 1} has to wait until then.`,
  ]) },
  core_again: { speaker: 'PATCHBAY', faction: 'collective', lines: (d) => [
    d && d.encore && d.encore.fell ? 'We got you out. The Precentor is beaten once more, and the Oratorio still holds the core.' : 'Out in one piece. The Precentor is beaten once more, and the Oratorio still holds the core.',
    d && d.oratorio === 2 ? 'We know its weak points. What we need now is a carrier of our own.' : 'Turn it up to volume 7, and we can scan it for weak points.',
  ] },
  core_showdown: { speaker: 'PATCHBAY', faction: 'collective', picture: 'carrier', lines: [
    'The Oratorio is gone. Listen. No hymn, no march, nobody\'s price on it. Just the beat.',
    'It\'s free, pilot. You set it free.',
    'Every ship in the galaxy flies to its own rhythm tonight. And they\'re all playing your song.',
    'Nobody owns the beat. But everybody knows who the Pulsar Superstar is.',
  ] },
  // Two players: the Oratorio does not come for them yet, so the beat is not free either
  ending: { speaker: 'PATCHBAY', faction: 'collective', lines: [
    'The Precentor is beaten. The way to the core is open.',
    'Good flying, both of you.',
  ] },
};

export const storyLines = (id, data) => { const c = STORY[id]; if (!c) return []; return typeof c.lines === 'function' ? c.lines(data) : c.lines; };
export const storyCard = (id, data) => { const c = STORY[id]; return c && c.of ? { ...c, ...c.of(data) } : c; };
export const factionColour = (f) => '#' + ((CONFIG.factions[f] || CONFIG.factions.collective).badge).toString(16).padStart(6, '0');

// Whose voice a line is spoken in -> { voice, text } (radio/voices.js). A distress caller sounds the same whoever it is: the voice must not give a trap away.
const VOICE_OF = { PATCHBAY: 'patchbay', 'THE FAT CAT': 'cat', 'THE PRECENTOR': 'precentor', 'IL MAESTRO': 'maestro' };
export function lineVoice(card, line) {
  const other = /^[A-Z][A-Z ]+(, [a-z ]+)?: /.exec(line);
  return other ? { voice: 'wing', text: line.slice(other[0].length) } : { voice: card.voice || VOICE_OF[card.speaker] || 'caller', text: line };
}
