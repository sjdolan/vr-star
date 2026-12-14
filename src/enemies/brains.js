// The trained neural-net pilots (brain.js), by name: every src/enemies/brains/<name>.json. Each file can carry a
// `label` and a `blurb` for the lobby. They appear as AI personalities after ACE and HUNTER (lobby: P / pad X / click the strip).
const files = import.meta.glob('./brains/*.json', { eager: true, import: 'default' });
export const BRAINS = {};
for (const [path, w] of Object.entries(files)) BRAINS[path.slice(9, -5)] = w;
export const PERSONALITIES = ['ace', 'hunter', ...Object.keys(BRAINS).sort().map((n) => 'net:' + n)];
export function personalityLabel(p) {
  if (p === 'hunter') return ['HUNTER', 'never lets go'];
  if (p && p.startsWith('net:')) { const w = BRAINS[p.slice(4)]; return [w && w.label ? w.label : p.slice(4).toUpperCase(), (w && w.blurb) || 'neural pilot']; }
  return ['ACE', 'tuned dogfighter'];
}
