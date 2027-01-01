// Makes src/ship/gloveData.js from the right hand of @webxr-input-profiles/assets (MIT, Copyright (c) 2019 Amazon): seams closed, fewer triangles,
// fewer bones (the tips follow the last finger bone, the palm bones are the wrist). Only needed to change the hand's shape.
//   npm pack @webxr-input-profiles/assets, take dist/profiles/generic-hand/right.glb, npm i meshoptimizer somewhere, then
//   MESHOPT=<path to meshoptimizer/index.js> node scripts/build-glove.mjs right.glb [triangles]
import fs from 'fs';
const { MeshoptSimplifier: S } = await import(process.env.MESHOPT); await S.ready;
const b = fs.readFileSync(process.argv[2]), want = +(process.argv[3] || 1100), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, K = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const read = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = TYPE[a.componentType], o = (v.byteOffset || 0) + (a.byteOffset || 0), len = a.count * K[a.type] * T.BYTES_PER_ELEMENT; return new T(new Uint8Array(bin.subarray(o, o + len)).buffer); };
const prim = j.meshes[0].primitives[0], A = prim.attributes, pos = read(A.POSITION), nor = read(A.NORMAL), jo = read(A.JOINTS_0), wt = read(A.WEIGHTS_0), ix = read(prim.indices), W = wt instanceof Float32Array ? 1 : wt instanceof Uint8Array ? 255 : 65535;
const names = j.skins[0].joints.map((i) => j.nodes[i].name), node = Object.fromEntries(j.nodes.map((x) => [x.name, x]));
const BONES = ['wrist', ...['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'], ...['index', 'middle', 'ring', 'pinky'].flatMap((f) => ['proximal', 'intermediate', 'distal'].map((p) => `${f}-finger-phalanx-${p}`))];
const to = names.map((s) => BONES.indexOf(s.endsWith('-finger-metacarpal') ? 'wrist' : s === 'thumb-tip' ? 'thumb-phalanx-distal' : s.replace('finger-tip', 'finger-phalanx-distal')));
if (to.includes(-1)) throw new Error('unknown bone');
// the same place = one corner
const key = new Map(), of = [], P = [], N = [], J = [], Q = [];
for (let i = 0; i < pos.length / 3; i++) {
  const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c] * 1e5)).join();
  if (!key.has(k)) {
    key.set(k, P.length / 3); P.push(...pos.subarray(i * 3, i * 3 + 3)); N.push(0, 0, 0);
    const sum = {}; for (let c = 0; c < 4; c++) sum[to[jo[i * 4 + c]]] = (sum[to[jo[i * 4 + c]]] || 0) + wt[i * 4 + c] / W;
    const two = Object.entries(sum).sort((a, c) => c[1] - a[1]).slice(0, 2), all = two.reduce((s, x) => s + x[1], 0); while (two.length < 2) two.push([0, 0]);
    J.push(+two[0][0], +two[1][0]); Q.push(Math.round(two[0][1] / all * 255));
  }
  const at = key.get(k); of.push(at); for (let c = 0; c < 3; c++) N[at * 3 + c] += nor[i * 3 + c];
}
const tri = []; for (let i = 0; i < ix.length; i += 3) { const t = [0, 1, 2].map((c) => of[ix[i + c]]); if (new Set(t).size === 3) tri.push(...t); }
const [less, err] = S.simplify(new Uint32Array(tri), new Float32Array(P), 3, want * 3, 0.05, []);
const used = [...new Set(less)], at = new Map(used.map((v, i) => [v, i])), b64 = (a) => Buffer.from(a.buffer).toString('base64');
const out = {
  pos: new Int16Array(used.flatMap((v) => [0, 1, 2].map((c) => Math.round(P[v * 3 + c] * 1e5)))),   // hundredths of a millimetre
  nor: new Int8Array(used.flatMap((v) => { const l = Math.hypot(...N.slice(v * 3, v * 3 + 3)) || 1; return [0, 1, 2].map((c) => Math.round(N[v * 3 + c] / l * 127)); })),
  bone: new Uint8Array(used.flatMap((v) => [J[v * 2], J[v * 2 + 1], Q[v]])),                          // two bones, and how much (of 255) the first one counts
  tri: new Uint16Array([...less].map((v) => at.get(v))),
};
const rest = BONES.map((s) => [...node[s].translation, ...node[s].rotation].map((x) => +x.toFixed(5)));
fs.writeFileSync(new URL('../src/ship/gloveData.js', import.meta.url), `// Made by scripts/build-glove.mjs: do not edit.
// The shape of a right hand, from @webxr-input-profiles/assets (generic-hand), simplified.
//   MIT License. Copyright (c) 2019 Amazon. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
//   documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,
//   publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
//   following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// Space: the WebXR grip of a right hand: 0,0,0 = the middle of the fist, -Z toward the thumb, -Y where the open fingers point, -X out of the palm.
// BONES: [x, y, z, qx, qy, qz, qw] with the hand open: the wrist, the thumb's 3, then 3 each for index, middle, ring and little finger.
export const BONES = ${JSON.stringify(rest)};
export const HAND = { ${Object.entries(out).map(([k, v]) => `${k}: '${b64(v)}'`).join(',\n  ')} };
`);
console.log(`${used.length} corners, ${less.length / 3} triangles (was ${tri.length / 3}), error ${err.toFixed(4)}`);
