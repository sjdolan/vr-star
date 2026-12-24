// ---------------------------------------------------------------------------
// link.js - the line between two players' machines. Knows nothing about the game.
//
//   const link = createLink({ onOpen(), onMessage(msg), onClose(why) })
//   link.host()           -> asks for a free 4-digit code; onCode(code) when the meeting service has it
//   link.join(code)       calls the machine that has this code
//   link.send(msg)        arrives for certain and in order (shots, hits, rules)
//   link.sendFast(msg)    newest-is-best news (positions): may arrive out of order
//   link.close()
//
// The two machines find each other through PeerJS's free public meeting service, which only passes on the introduction: after that
// they talk straight to each other (WebRTC). When a home router will not allow that, PeerJS's relay passes the messages on.
// ?broker=host:port in the address uses another meeting service (scripts/test-duel.mjs runs its own).
// ---------------------------------------------------------------------------
import { Peer } from 'peerjs';
import { CONFIG } from '../config.js';

const PREFIX = 'pulsar-superstar-duel-';

export function createLink({ onCode, onOpen, onMessage, onClose }) {
  let peer = null, talk = null, fast = null, timer = 0, alive = true, opened = false;

  const custom = /[?&]broker=([\w.-]+):(\d+)/.exec(location.search);
  const options = custom ? { host: custom[1], port: +custom[2], path: '/', secure: false } : {};

  function finish(why) {
    if (!alive) return;
    alive = false; clearTimeout(timer);
    const p = peer; peer = talk = fast = null;
    if (p) setTimeout(() => p.destroy(), 200);   // (a moment for the last message to leave)
    onClose(why);
  }
  function wire(conn) {
    if (conn.label === 'fast') { fast = conn; conn.on('data', (m) => { if (alive) onMessage(m); }); conn.on('error', () => {}); return; }
    talk = conn;
    conn.on('open', () => { if (!alive) return; opened = true; clearTimeout(timer); onOpen(); });
    conn.on('data', (m) => { if (alive) onMessage(m); });
    conn.on('close', () => finish('gone'));
    conn.on('error', () => finish(opened ? 'gone' : 'blocked'));
  }
  function trouble(e) {
    if (opened) return;   // (the introduction is over: the meeting service is no longer needed)
    finish(e.type === 'peer-unavailable' ? 'nobody' : e.type === 'browser-incompatible' ? 'browser' : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) ? 'service' : 'blocked');
  }

  return {
    get open() { return alive && opened; },
    host(tries = 0) {
      const code = String(Math.floor(1000 + Math.random() * 9000)), p = peer = new Peer(PREFIX + code, options);
      p.on('open', () => { if (alive) onCode(code); });
      p.on('connection', (conn) => {
        if (talk && conn.peer !== talk.peer) { conn.on('open', () => { conn.send({ k: 'full' }); setTimeout(() => conn.close(), 500); }); return; }
        wire(conn);
      });
      p.on('disconnected', () => { if (alive && !opened && !p.destroyed) p.reconnect(); });
      p.on('error', (e) => {
        if (e.type === 'unavailable-id' && tries < 5) { p.destroy(); if (alive) this.host(tries + 1); } else trouble(e);
      });
    },
    join(code) {
      const p = peer = new Peer(options);
      timer = setTimeout(() => finish('blocked'), CONFIG.net.joinSeconds * 1000);
      p.on('open', () => {
        wire(p.connect(PREFIX + code, { label: 'talk', reliable: true, serialization: 'json' }));
        wire(p.connect(PREFIX + code, { label: 'fast', reliable: false, serialization: 'json' }));
      });
      p.on('error', trouble);
    },
    send(msg) { if (talk && talk.open) talk.send(msg); },
    sendFast(msg) { if (fast && fast.open) fast.send(msg); else if (talk && talk.open) talk.send(msg); },
    close() { finish('closed'); },
  };
}
