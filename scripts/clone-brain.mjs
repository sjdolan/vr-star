// Behaviour cloning, part 2: teach a "direct" neural pilot (src/enemies/brain.js) to copy the Ace pilot's decisions
// recorded by scripts/record-ace.mjs. Plain JavaScript: a 22 -> H (tanh) -> 7 (tanh) network, Adam, mean squared error.
//   node scripts/clone-brain.mjs [samples.json] [out.json] [hidden=48] [epochs=40]
import fs from 'node:fs';
const IN = process.argv[2] || '/tmp/ace-samples.json', OUT = process.argv[3] || '/tmp/clone.json';
const H = +process.argv[4] || 48, EPOCHS = +process.argv[5] || 40, NI = 22, NO = 7;
const LW = [1, 1, 1, 0.5, 0.3, 0.3, 0.3];   // how much each output's error counts: heading first, then speed, thrusters, drift
const data = JSON.parse(fs.readFileSync(IN, 'utf8'));
for (const r of data) for (let k = NI; k < NI + NO; k++) r[k] = Math.max(-0.95, Math.min(0.95, r[k]));   // tanh cannot reach +-1
// shuffle, hold out 10% to check it generalises
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
for (let i = data.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [data[i], data[j]] = [data[j], data[i]]; }
const nVal = Math.floor(data.length * 0.1), val = data.slice(0, nVal), train = data.slice(nVal);
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(0.5); };
const w1 = Float64Array.from({ length: H * NI }, () => gauss() / Math.sqrt(NI)), b1 = new Float64Array(H);
const w2 = Float64Array.from({ length: NO * H }, () => gauss() / Math.sqrt(H)), b2 = new Float64Array(NO);
const P = [w1, b1, w2, b2], G = P.map((p) => new Float64Array(p.length)), M = P.map((p) => new Float64Array(p.length)), V = P.map((p) => new Float64Array(p.length));
const h = new Float64Array(H), o = new Float64Array(NO), dO = new Float64Array(NO), dH = new Float64Array(H);
function forward(x) {
  for (let j = 0; j < H; j++) { let s = b1[j]; for (let i = 0; i < NI; i++) s += w1[j * NI + i] * x[i]; h[j] = Math.tanh(s); }
  for (let k = 0; k < NO; k++) { let s = b2[k]; for (let j = 0; j < H; j++) s += w2[k * H + j] * h[j]; o[k] = Math.tanh(s); }
}
function loss(set) {
  let L = 0, dirCos = 0;
  for (const r of set) {
    forward(r);
    for (let k = 0; k < NO; k++) L += LW[k] * (o[k] - r[NI + k]) ** 2;
    const a = Math.hypot(o[0], o[1], o[2]) || 1, bb = Math.hypot(r[NI], r[NI + 1], r[NI + 2]) || 1;
    dirCos += (o[0] * r[NI] + o[1] * r[NI + 1] + o[2] * r[NI + 2]) / (a * bb);
  }
  return { mse: L / set.length, headingErrDeg: Math.acos(Math.min(1, dirCos / set.length)) * 57.3 };
}
let t = 0; const lr0 = 3e-3, B = 256, b1m = 0.9, b2m = 0.999;
for (let ep = 0; ep < EPOCHS; ep++) {
  const lr = lr0 * (ep < EPOCHS * 0.7 ? 1 : 0.3);
  for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [train[i], train[j]] = [train[j], train[i]]; }
  for (let s0 = 0; s0 < train.length; s0 += B) {
    for (const g of G) g.fill(0);
    const end = Math.min(train.length, s0 + B);
    for (let n = s0; n < end; n++) {
      const r = train[n]; forward(r);
      for (let k = 0; k < NO; k++) dO[k] = 2 * LW[k] * (o[k] - r[NI + k]) * (1 - o[k] * o[k]);
      dH.fill(0);
      for (let k = 0; k < NO; k++) { G[3][k] += dO[k]; for (let j = 0; j < H; j++) { G[2][k * H + j] += dO[k] * h[j]; dH[j] += dO[k] * w2[k * H + j]; } }
      for (let j = 0; j < H; j++) { const d = dH[j] * (1 - h[j] * h[j]); G[1][j] += d; for (let i = 0; i < NI; i++) G[0][j * NI + i] += d * r[i]; }
    }
    t++; const nb = end - s0;
    for (let q = 0; q < P.length; q++) for (let i = 0; i < P[q].length; i++) {
      const g = G[q][i] / nb;
      M[q][i] = b1m * M[q][i] + (1 - b1m) * g; V[q][i] = b2m * V[q][i] + (1 - b2m) * g * g;
      P[q][i] -= lr * (M[q][i] / (1 - b1m ** t)) / (Math.sqrt(V[q][i] / (1 - b2m ** t)) + 1e-8);
    }
  }
  if (ep % 5 === 4 || ep === EPOCHS - 1) { const a = loss(train.slice(0, 20000)), bv = loss(val); console.log(`epoch ${ep + 1}: train mse ${a.mse.toFixed(4)} heading ${a.headingErrDeg.toFixed(1)} deg | held-out mse ${bv.mse.toFixed(4)} heading ${bv.headingErrDeg.toFixed(1)} deg`); }
}
const r4 = (a) => Array.from(a, (v) => Math.round(v * 1e4) / 1e4);
fs.writeFileSync(OUT, JSON.stringify({ kind: 'direct', nIn: NI, nHid: H, nOut: NO, w1: r4(w1), b1: r4(b1), w2: r4(w2), b2: r4(b2), note: `cloned from the Ace pilot, ${data.length} samples` }));
console.log('wrote', OUT);
