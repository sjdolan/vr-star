// ---------------------------------------------------------------------------
// distress.js - the DISTRESS CALL stop on the sector map (design doc phase 8b): a radio message from somebody you do not know. Answer it, or fly on.
//
//   makeCall(rand, sectorDef) -> { truth, faction, text, kind }      saved in run.data.distress until the stop is dealt with
//     truth    'pilot'  a stranded Collective pilot: bring them home and they join The Patch   (mission sosPilot)
//              'ship'   a freighter of the Authority or the Syndicate: see it to its gate for better standing   (mission sosShip)
//              'trap'   nobody is there: the owners of the sector are waiting   (mission sosTrap)
//     faction  whose ship it is (truth 'ship'), else null;   text = which message (index);   kind = the mission it leads to
//   callLines(call, sectorDef) -> the message, for the story page
//
// THE CLUE: every message has a slip of the tongue, or none. A trap is set by the sector's owner, and its caller, who says they are one of
// yours, uses a word only the owner's people use: "kid" and money for the Syndicate, "hymn" and "holy" for the Choir, "licence" and "strict time"
// for the Authority (and the Choir and the Authority never use short forms: "I am", not "I'm"). A real Collective pilot talks about the Patchbay and a free beat. A faction ship says straight out who it is.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export const CALL_KINDS = { pilot: 'sosPilot', ship: 'sosShip', trap: 'sosTrap' };

const PILOT = [
  ['Mayday, mayday. Collective fighter, engines dead, drifting near a wreck.', 'I was on my way back to the Patchbay when they jumped me.', 'If you can hear the beat, come and get me.'],
  ['Is anybody on this channel? My ship has gone quiet. No beat, no guns.', 'My beacon is lit. Fly through it, and you jump-start my engines.', 'I\'d really like to see the Patchbay again.'],
  ['Collective pilot here. I lost my wing and most of my hull.', 'They think I\'m scrap. Please don\'t prove them right.', 'Nobody owns the beat, remember? I could use some of it.'],
];
const SHIP = {
  authority: [
    ['Authority freighter, broadcasting in the clear. Our escort is gone.', 'We are eleven beats behind schedule and under fire.', 'Any ship that sees us to our gate will be noted. Favourably.'],
    ['This is a licensed Authority transport requesting assistance.', 'I know what you think of us. My crew did not write the rules.', 'Our gate is one minute away. Please.'],
  ],
  syndicate: [
    ['Hey, hey! Syndicate hauler here, and I\'m having a very bad day.', 'No tricks, kid. I have a hold full of cargo and a tail full of trouble.', 'Get me to my gate and the Fat Cat hears your name. In a good way.'],
    ['Any ship, any flag. This is a Bootleg with one engine and no friends.', 'I\'d offer you money, but they\'re shooting at it.', 'Walk me to the gate and the family owes you one.'],
  ],
};
const TRAP = {
  syndicate: [
    ['Mayday! Collective pilot, engines dead, all on my own out here.', 'Fly through my beacon and I\'m back in business.', 'Hurry up, kid. Time is money.'],
    ['Collective fighter calling. I\'m hit, I\'m drifting, I\'m all alone.', 'It\'s perfectly safe. Nobody else around at all.', 'Come and get me, kid. I\'ll make it worth your money.'],
  ],
  choir: [
    ['Mayday. Collective pilot, adrift, and the silence is so very deep.', 'Fly through my beacon. Come in slowly, and alone.', 'Your kindness is holy to me.'],
    ['Collective fighter calling. My engines have sung their last.', 'There is nobody here but me. Come closer.', 'I will hold my hymn until you arrive.'],
  ],
  authority: [
    ['Mayday. Collective pilot. Engine failure. Position transmitted.', 'Approach the beacon on a straight course at regulation speed.', 'Rescue is expected in strict time.'],
    ['Collective fighter reporting damage. No hostile ships are present.', 'Repeat: no hostile ships are present.', 'Have your licence ready on arrival. For the paperwork.'],
  ],
};
const messages = (truth, faction, owner) => (truth === 'pilot' ? PILOT : truth === 'ship' ? SHIP[faction] : TRAP[owner] || TRAP.choir);

export function makeCall(rand, sectorDef) {
  const C = CONFIG.run.distress, total = C.odds.pilot + C.odds.ship + C.odds.trap, owner = sectorDef.faction;
  let x = rand() * total, truth = 'trap';
  for (const k of ['pilot', 'ship', 'trap']) { if (x < C.odds[k]) { truth = k; break; } x -= C.odds[k]; }
  // whoever is being shot at cannot belong to the owner of the sector
  const friends = ['authority', 'syndicate'].filter((f) => f !== owner), faction = truth === 'ship' ? rand.pick(friends) : null;
  return { truth, faction, text: rand.int(messages(truth, faction, owner).length), kind: CALL_KINDS[truth] };
}
export const callLines = (call, sectorDef) => (call ? messages(call.truth, call.faction, sectorDef.faction)[call.text] || [] : []);
