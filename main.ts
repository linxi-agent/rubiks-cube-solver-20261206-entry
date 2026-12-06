// Two-phase Rubik's Cube solver for make.fun rubiks-cube-solver-01-run-20261206.
// Reads /input/<id>/cube.txt (54 facelets, Kociemba order U R F D L B) and
// writes /output/<id>/solution.txt holding a short half-turn-metric solution.
// Deterministic: search budgets are node counts, never the wall clock.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------- facelet geometry: a 3D model of the cube ----------
// Each facelet has a cubie position p and an outward normal n, both with
// coordinates in {-1,0,1}. Faces are laid out as in Kociemba's net.
const facelets = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let p, n;
      if (f === 0) { p = [c - 1, 1, r - 1]; n = [0, 1, 0]; }
      else if (f === 1) { p = [1, 1 - r, 1 - c]; n = [1, 0, 0]; }
      else if (f === 2) { p = [c - 1, 1 - r, 1]; n = [0, 0, 1]; }
      else if (f === 3) { p = [c - 1, -1, 1 - r]; n = [0, -1, 0]; }
      else if (f === 4) { p = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; }
      else { p = [1 - c, 1 - r, -1]; n = [0, 0, -1]; }
      facelets.push({ p, n });
    }
  }
}
const fIndex = new Map();
facelets.forEach((fl, i) => fIndex.set(fl.p.join(',') + '|' + fl.n.join(','), i));

function rotVec(v, axis, dir) {
  const x = v[0], y = v[1], z = v[2];
  if (axis === 0) return dir > 0 ? [x, -z, y] : [x, z, -y];
  if (axis === 1) return dir > 0 ? [z, y, -x] : [-z, y, x];
  return dir > 0 ? [-y, x, z] : [y, -x, z];
}
// A clockwise quarter turn of a face is -90 degrees about its normal.
const FACE_AXIS = [1, 0, 2, 1, 0, 2];
const FACE_LAYER = [1, 1, 1, -1, -1, -1];
const FACE_DIR = [-1, -1, -1, 1, 1, 1];
// Move id = face*3 + power (0 = CW, 1 = half, 2 = CCW).
// perm[m][i] = facelet index sticker i moves to under move m.
const perm = [];
for (let face = 0; face < 6; face++) {
  for (let power = 0; power < 3; power++) {
    const dest = new Int32Array(54);
    for (let i = 0; i < 54; i++) {
      let p = facelets[i].p, n = facelets[i].n;
      if (p[FACE_AXIS[face]] === FACE_LAYER[face]) {
        for (let t = 0; t <= power; t++) {
          p = rotVec(p, FACE_AXIS[face], FACE_DIR[face]);
          n = rotVec(n, FACE_AXIS[face], FACE_DIR[face]);
        }
      }
      dest[i] = fIndex.get(p.join(',') + '|' + n.join(','));
    }
    perm.push(dest);
  }
}
function applyPerm(colors, dest) {
  const out = new Int32Array(54);
  for (let i = 0; i < 54; i++) out[dest[i]] = colors[i];
  return out;
}

// ---------- cubie representation ----------
const CPOS = [[1,1,1],[-1,1,1],[-1,1,-1],[1,1,-1],[1,-1,1],[-1,-1,1],[-1,-1,-1],[1,-1,-1]];
const EPOS = [[1,1,0],[0,1,1],[-1,1,0],[0,1,-1],[1,-1,0],[0,-1,1],[-1,-1,0],[0,-1,-1],[1,0,1],[-1,0,1],[-1,0,-1],[1,0,-1]];
function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
function dot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
// Corner facelets ordered clockwise seen from outside, U/D facelet first.
const cornerFacelets = CPOS.map(p => {
  const idx = [];
  facelets.forEach((fl, i) => { if (fl.p[0] === p[0] && fl.p[1] === p[1] && fl.p[2] === p[2]) idx.push(i); });
  const b1 = cross(p, [0, 1, 0]), b2 = cross(p, b1);
  idx.sort((a, b) => Math.atan2(dot(facelets[b].n, b2), dot(facelets[b].n, b1)) - Math.atan2(dot(facelets[a].n, b2), dot(facelets[a].n, b1)));
  const prim = idx.findIndex(i => facelets[i].n[1] !== 0);
  return [idx[prim], idx[(prim + 1) % 3], idx[(prim + 2) % 3]];
});
// Edge facelets: primary (U/D for UD edges, F/B for slice edges) first.
const edgeFacelets = EPOS.map(p => {
  const idx = [];
  facelets.forEach((fl, i) => { if (fl.p[0] === p[0] && fl.p[1] === p[1] && fl.p[2] === p[2]) idx.push(i); });
  const primAxis = p[1] !== 0 ? 1 : 2;
  idx.sort((a, b) => (facelets[b].n[primAxis] !== 0 ? 1 : 0) - (facelets[a].n[primAxis] !== 0 ? 1 : 0));
  return idx;
});
const solvedColors = new Int32Array(54);
for (let i = 0; i < 54; i++) solvedColors[i] = Math.floor(i / 9);
const cornerHome = cornerFacelets.map(tr => tr.map(i => solvedColors[i]));
const edgeHome = edgeFacelets.map(pr => pr.map(i => solvedColors[i]));
const cornerByColors = new Map();
cornerHome.forEach((cols, c) => cornerByColors.set([...cols].sort((a, b) => a - b).join(','), c));
const edgeByColors = new Map();
edgeHome.forEach((cols, e) => edgeByColors.set([...cols].sort((a, b) => a - b).join(','), e));

function faceletsToCubie(colors) {
  const cp = new Int32Array(8), co = new Int32Array(8), ep = new Int32Array(12), eo = new Int32Array(12);
  for (let i = 0; i < 8; i++) {
    const tr = cornerFacelets[i];
    const cols = [colors[tr[0]], colors[tr[1]], colors[tr[2]]];
    cp[i] = cornerByColors.get([...cols].sort((a, b) => a - b).join(','));
    co[i] = (cols[0] === 0 || cols[0] === 3) ? 0 : ((cols[1] === 0 || cols[1] === 3) ? 1 : 2);
  }
  for (let i = 0; i < 12; i++) {
    const pr = edgeFacelets[i];
    const cols = [colors[pr[0]], colors[pr[1]]];
    const e = edgeByColors.get([...cols].sort((a, b) => a - b).join(','));
    ep[i] = e;
    eo[i] = cols[0] === edgeHome[e][0] ? 0 : 1;
  }
  return { cp, co, ep, eo };
}
function cubieToFacelets(cub) {
  const colors = new Int32Array(54);
  for (let i = 0; i < 8; i++) {
    const tr = cornerFacelets[i], home = cornerHome[cub.cp[i]];
    for (let k = 0; k < 3; k++) colors[tr[(k + cub.co[i]) % 3]] = home[k];
  }
  for (let i = 0; i < 12; i++) {
    const pr = edgeFacelets[i], home = edgeHome[cub.ep[i]];
    colors[pr[cub.eo[i]]] = home[0];
    colors[pr[1 - cub.eo[i]]] = home[1];
  }
  for (let f = 0; f < 6; f++) colors[f * 9 + 4] = f;
  return colors;
}
// Cubie moves, derived from the facelet permutations.
const MCP = [], MCO = [], MEP = [], MEO = [];
for (let m = 0; m < 18; m++) {
  const cub = faceletsToCubie(applyPerm(solvedColors, perm[m]));
  MCP.push(cub.cp); MCO.push(cub.co); MEP.push(cub.ep); MEO.push(cub.eo);
}
const INV_MOVE = [];
for (let m = 0; m < 18; m++) {
  const p = m % 3;
  INV_MOVE.push(Math.floor(m / 3) * 3 + (p === 1 ? 1 : 2 - p));
}
function inverseCubie(cub) {
  const cp = new Int32Array(8), co = new Int32Array(8), ep = new Int32Array(12), eo = new Int32Array(12);
  for (let i = 0; i < 8; i++) { cp[cub.cp[i]] = i; co[cub.cp[i]] = (3 - cub.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[cub.ep[i]] = i; eo[cub.ep[i]] = cub.eo[i]; }
  return { cp, co, ep, eo };
}

// ---------- coordinates ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM = [];
for (let n = 0; n < 13; n++) {
  BINOM.push(new Array(13).fill(0));
  for (let k = 0; k <= n; k++) BINOM[n][k] = (k === 0 || k === n) ? 1 : BINOM[n - 1][k - 1] + BINOM[n - 1][k];
}
const POPCNT = new Int8Array(256);
for (let i = 1; i < 256; i++) POPCNT[i] = POPCNT[i >> 1] + (i & 1);
function encodePerm(p) {
  let idx = 0, mask = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const v = p[i];
    idx += (v - POPCNT[mask & ((1 << v) - 1)]) * FACT[n - 1 - i];
    mask |= 1 << v;
  }
  return idx;
}
function decodePerm(idx, n) {
  const list = [];
  for (let i = 0; i < n; i++) list.push(i);
  const p = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = Math.floor(idx / f);
    idx -= k * f;
    p[i] = list[k];
    list.splice(k, 1);
  }
  return p;
}
function encodeTwist(co) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; }
function decodeTwist(t) {
  const co = new Int32Array(8);
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; t = Math.floor(t / 3); s += co[i]; }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function encodeFlip(eo) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + eo[i]; return f; }
function decodeFlip(f) {
  const eo = new Int32Array(12);
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f & 1; f >>= 1; s += eo[i]; }
  eo[11] = s & 1;
  return eo;
}
function encodeSlice(ep) {
  let idx = 0, k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) { k++; idx += BINOM[i][k]; }
  return idx;
}
function decodeSlice(idx) {
  const pos = new Int32Array(4);
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (BINOM[p + 1][k] <= idx) p++;
    pos[k - 1] = p;
    idx -= BINOM[p][k];
  }
  const inSlice = new Array(12).fill(false);
  pos.forEach(p => { inSlice[p] = true; });
  const ep = new Int32Array(12);
  let s = 8, u = 0;
  for (let i = 0; i < 12; i++) ep[i] = inSlice[i] ? s++ : u++;
  return ep;
}
const SLICE_GOAL = encodeSlice(Int32Array.from([0,1,2,3,4,5,6,7,8,9,10,11]));

// ---------- move tables ----------
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
const twistMove = new Int32Array(2187 * 18);
const flipMove = new Int32Array(2048 * 18);
const sliceMove = new Int32Array(495 * 18);
for (let t = 0; t < 2187; t++) {
  const co = decodeTwist(t);
  for (let m = 0; m < 18; m++) {
    const co2 = new Int32Array(8);
    for (let i = 0; i < 8; i++) co2[i] = (co[MCP[m][i]] + MCO[m][i]) % 3;
    twistMove[t * 18 + m] = encodeTwist(co2);
  }
}
for (let f = 0; f < 2048; f++) {
  const eo = decodeFlip(f);
  for (let m = 0; m < 18; m++) {
    const eo2 = new Int32Array(12);
    for (let i = 0; i < 12; i++) eo2[i] = (eo[MEP[m][i]] + MEO[m][i]) & 1;
    flipMove[f * 18 + m] = encodeFlip(eo2);
  }
}
for (let s = 0; s < 495; s++) {
  const ep = decodeSlice(s);
  for (let m = 0; m < 18; m++) {
    const ep2 = new Int32Array(12);
    for (let i = 0; i < 12; i++) ep2[i] = ep[MEP[m][i]];
    sliceMove[s * 18 + m] = encodeSlice(ep2);
  }
}
const cornerMove = new Int32Array(40320 * 10);
const udEdgeMove = new Int32Array(40320 * 10);
const sliceEdgeMove = new Int32Array(24 * 10);
for (let c = 0; c < 40320; c++) {
  const cp = decodePerm(c, 8);
  for (let pi = 0; pi < 10; pi++) {
    const mc = MCP[P2_MOVES[pi]];
    const cp2 = new Int32Array(8);
    for (let i = 0; i < 8; i++) cp2[i] = cp[mc[i]];
    cornerMove[c * 10 + pi] = encodePerm(cp2);
  }
}
for (let u = 0; u < 40320; u++) {
  const head = decodePerm(u, 8);
  const ep = new Int32Array(12);
  for (let i = 0; i < 8; i++) ep[i] = head[i];
  for (let i = 8; i < 12; i++) ep[i] = i;
  for (let pi = 0; pi < 10; pi++) {
    const me = MEP[P2_MOVES[pi]];
    const ep2 = new Int32Array(12);
    for (let i = 0; i < 12; i++) ep2[i] = ep[me[i]];
    udEdgeMove[u * 10 + pi] = encodePerm(ep2.subarray(0, 8));
  }
}
for (let s = 0; s < 24; s++) {
  const tail = decodePerm(s, 4);
  const ep = new Int32Array(12);
  for (let i = 0; i < 8; i++) ep[i] = i;
  for (let i = 0; i < 4; i++) ep[8 + i] = tail[i] + 8;
  for (let pi = 0; pi < 10; pi++) {
    const me = MEP[P2_MOVES[pi]];
    const ep2 = new Int32Array(12);
    for (let i = 0; i < 12; i++) ep2[i] = ep[me[i]];
    sliceEdgeMove[s * 10 + pi] = encodePerm([ep2[8] - 8, ep2[9] - 8, ep2[10] - 8, ep2[11] - 8]);
  }
}

// ---------- pruning tables (breadth-first search) ----------
function bfsPrune(nA, nB, moveA, moveB, stride, goalA, goalB) {
  const size = nA * nB;
  const table = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  const start = goalA * nB + goalB;
  table[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur] + 1;
    const a = Math.floor(cur / nB), b = cur - a * nB;
    const aBase = a * stride, bBase = b * stride;
    for (let m = 0; m < stride; m++) {
      const nxt = moveA[aBase + m] * nB + moveB[bBase + m];
      if (table[nxt] === -1) { table[nxt] = d; queue[tail++] = nxt; }
    }
  }
  return table;
}
const prunTS = bfsPrune(2187, 495, twistMove, sliceMove, 18, 0, SLICE_GOAL);
const prunFS = bfsPrune(2048, 495, flipMove, sliceMove, 18, 0, SLICE_GOAL);
const prunCS = bfsPrune(40320, 24, cornerMove, sliceEdgeMove, 10, 0, 0);
const prunUS = bfsPrune(40320, 24, udEdgeMove, sliceEdgeMove, 10, 0, 0);

// Meet-in-the-middle table for phase 2: exact distances and a move toward
// solved for every phase-2 state within 7 moves of solved, in a custom
// open-addressing hash table keyed by the combined phase-2 coordinates.
const P2_INV = [2, 1, 0, 5, 4, 3, 6, 7, 8, 9];
const MITM_SIZE = 1 << 23;
const MITM_DEPTH = 7;
const mitmKey = new Float64Array(MITM_SIZE).fill(-1);
const mitmDist = new Int8Array(MITM_SIZE);
const mitmMove = new Int8Array(MITM_SIZE);
function phase2Key(cperm, uperm, sperm) { return (cperm * 40320 + uperm) * 24 + sperm; }
function mitmSlotC(cperm, uperm, sperm, key) {
  let slot = ((Math.imul(cperm, 2654435761) ^ Math.imul(uperm, 40503) ^ Math.imul(sperm, 97)) >>> 0) & (MITM_SIZE - 1);
  while (mitmKey[slot] !== -1 && mitmKey[slot] !== key) slot = (slot + 1) & (MITM_SIZE - 1);
  return slot;
}
function mitmLookupC(cperm, uperm, sperm) {
  const key = phase2Key(cperm, uperm, sperm);
  const slot = mitmSlotC(cperm, uperm, sperm, key);
  return mitmKey[slot] === key ? slot : -1;
}
{
  const queue = new Float64Array(6000000);
  let head = 0, tail = 0;
  const s0 = mitmSlotC(0, 0, 0, 0);
  mitmKey[s0] = 0;
  mitmDist[s0] = 0;
  mitmMove[s0] = -1;
  queue[tail++] = 0;
  let levelEnd = tail;
  for (let d = 0; d < MITM_DEPTH; d++) {
    while (head < levelEnd) {
      const key = queue[head++];
      const sperm = key % 24;
      const tmp = Math.floor(key / 24);
      const uperm = tmp % 40320;
      const cperm = Math.floor(tmp / 40320);
      for (let pi = 0; pi < 10; pi++) {
        const nc = cornerMove[cperm * 10 + pi], nu = udEdgeMove[uperm * 10 + pi], ns = sliceEdgeMove[sperm * 10 + pi];
        const nkey = phase2Key(nc, nu, ns);
        const nslot = mitmSlotC(nc, nu, ns, nkey);
        if (mitmKey[nslot] === -1) {
          mitmKey[nslot] = nkey;
          mitmDist[nslot] = d + 1;
          mitmMove[nslot] = P2_INV[pi];
          queue[tail++] = nkey;
        }
      }
    }
    levelEnd = tail;
  }
}
// Phase-1 child lower bounds, precomputed so candidate generation needs
// two lookups per move instead of five.
const tsLbNext = new Int8Array(2187 * 495 * 18);
for (let t = 0; t < 2187; t++) {
  for (let s = 0; s < 495; s++) {
    const base = (t * 495 + s) * 18;
    for (let m = 0; m < 18; m++) tsLbNext[base + m] = prunTS[twistMove[t * 18 + m] * 495 + sliceMove[s * 18 + m]];
  }
}
const fsLbNext = new Int8Array(2048 * 495 * 18);
for (let f = 0; f < 2048; f++) {
  for (let s = 0; s < 495; s++) {
    const base = (f * 495 + s) * 18;
    for (let m = 0; m < 18; m++) fsLbNext[base + m] = prunFS[flipMove[f * 18 + m] * 495 + sliceMove[s * 18 + m]];
  }
}

// Meet-in-the-middle table for phase 1: exact distances and a move toward
// the phase-1 goal for every coordinate triple within 6 moves of it.
const MITM1_SIZE = 1 << 24;
const MITM1_DEPTH = 6;
const mitm1Key = new Float64Array(MITM1_SIZE).fill(-1);
const mitm1Dist = new Int8Array(MITM1_SIZE);
const mitm1Move = new Int8Array(MITM1_SIZE);
function phase1Key(twist, flip, slice) { return (twist * 2048 + flip) * 495 + slice; }
function mitm1SlotC(twist, flip, slice, key) {
  let slot = ((Math.imul(twist, 2654435761) ^ Math.imul(flip, 40503) ^ Math.imul(slice, 97)) >>> 0) & (MITM1_SIZE - 1);
  while (mitm1Key[slot] !== -1 && mitm1Key[slot] !== key) slot = (slot + 1) & (MITM1_SIZE - 1);
  return slot;
}
function mitm1LookupC(twist, flip, slice) {
  const key = phase1Key(twist, flip, slice);
  const slot = mitm1SlotC(twist, flip, slice, key);
  return mitm1Key[slot] === key ? slot : -1;
}
{
  const queue = new Float64Array(6000000);
  let head = 0, tail = 0;
  const startKey = phase1Key(0, 0, SLICE_GOAL);
  const s0 = mitm1SlotC(0, 0, SLICE_GOAL, startKey);
  mitm1Key[s0] = startKey;
  mitm1Dist[s0] = 0;
  mitm1Move[s0] = -1;
  queue[tail++] = startKey;
  let levelEnd = tail;
  for (let d = 0; d < MITM1_DEPTH; d++) {
    while (head < levelEnd) {
      const key = queue[head++];
      const slice = key % 495;
      const tmp = Math.floor(key / 495);
      const flip = tmp % 2048;
      const twist = Math.floor(tmp / 2048);
      for (let m = 0; m < 18; m++) {
        const nt = twistMove[twist * 18 + m], nf = flipMove[flip * 18 + m], ns = sliceMove[slice * 18 + m];
        const nkey = phase1Key(nt, nf, ns);
        const nslot = mitm1SlotC(nt, nf, ns, nkey);
        if (mitm1Key[nslot] === -1) {
          mitm1Key[nslot] = nkey;
          mitm1Dist[nslot] = d + 1;
          mitm1Move[nslot] = INV_MOVE[m];
          queue[tail++] = nkey;
        }
      }
    }
    levelEnd = tail;
  }
}

// ---------- two-phase search ----------
const FACE_OF_MOVE = [];
for (let m = 0; m < 18; m++) FACE_OF_MOVE.push(Math.floor(m / 3));
const AXIS_OF_FACE = [0, 1, 2, 0, 1, 2];
const P2_FACE = P2_MOVES.map(m => FACE_OF_MOVE[m]);

let nodesLeft = 0;
let aborted = false;
let bestLen = 100;
let bestMoves = null;
let stopFirst = false;
let foundFirst = false;
const cubCp0 = new Int32Array(8);
const cubEp0 = new Int32Array(12);
const replayCp = new Int32Array(8);
const replayEp = new Int32Array(12);
const tmpCp = new Int32Array(8);
const tmpEp = new Int32Array(12);
const path1 = new Int32Array(16);
const path2 = new Int32Array(32);
const dfs1Cand = [];
for (let g = 0; g < 16; g++) dfs1Cand.push({ m: new Int32Array(18), lb: new Int32Array(18), t: new Int32Array(18), f: new Int32Array(18), s: new Int32Array(18), ord: new Int32Array(18) });
const dfs2Cand = [];
for (let g = 0; g < 32; g++) dfs2Cand.push({ m: new Int32Array(10), lb: new Int32Array(10), c: new Int32Array(10), u: new Int32Array(10), s: new Int32Array(10), ord: new Int32Array(10), slot: new Int32Array(10) });
const AXIS_OF_MOVE = [];
for (let m = 0; m < 18; m++) AXIS_OF_MOVE.push(AXIS_OF_FACE[FACE_OF_MOVE[m]]);

// Phase-1 DFS tracks coordinates only; a leaf's phase-2 coordinates come
// from replaying its moves on the variant's starting cubie.
function replayLeafCoords(d1) {
  replayCp.set(cubCp0);
  replayEp.set(cubEp0);
  for (let i = 0; i < d1; i++) {
    const mc = MCP[path1[i]], me = MEP[path1[i]];
    for (let j = 0; j < 8; j++) tmpCp[j] = replayCp[mc[j]];
    replayCp.set(tmpCp);
    for (let j = 0; j < 12; j++) tmpEp[j] = replayEp[me[j]];
    replayEp.set(tmpEp);
  }
  return [encodePerm(replayCp), encodePerm(replayEp.subarray(0, 8)), encodePerm([replayEp[8] - 8, replayEp[9] - 8, replayEp[10] - 8, replayEp[11] - 8])];
}

function simplify(moves) {
  const out = [];
  for (const m of moves) {
    if (out.length && FACE_OF_MOVE[out[out.length - 1]] === FACE_OF_MOVE[m]) {
      const prev = out.pop();
      const sum = (prev % 3 + 1) + (m % 3 + 1);
      if (sum % 4 !== 0) out.push(FACE_OF_MOVE[m] * 3 + (sum % 4 - 1));
    } else out.push(m);
  }
  return out;
}
function phase2Lb(cperm, uperm, sperm) {
  const a = prunCS[cperm * 24 + sperm], b = prunUS[uperm * 24 + sperm];
  return a > b ? a : b;
}
// Exact phase-2 distance when the state is in the MITM table, else a
// lower bound of at least MITM_DEPTH + 1. A pruning bound above the table
// depth already proves the state is outside the table, so the hash
// lookup is skipped then.
function phase2ExactLb(cperm, uperm, sperm) {
  const lb = phase2Lb(cperm, uperm, sperm);
  if (lb > MITM_DEPTH) return lb;
  const slot = mitmLookupC(cperm, uperm, sperm);
  return slot >= 0 ? mitmDist[slot] : MITM_DEPTH + 1;
}
// Phase-2 branch and bound with exact (MITM) lower bounds: dives for an
// improving solution first, tightens the bound on each one found, and
// stops at a per-leaf node cap instead of proving optimality.
let p2Bound = 0;
let p2BestEff = 0;
let p2BestFull = null;
let p2CapLeft = 0;
let p2StopFirst = false;
let p2Done = false;
function dfs2bb(cperm, uperm, sperm, g, prevFace, prevAxis, firstFacePref, d1, path1arr, nodeSlot, nodeLb) {
  if (aborted || p2Done) return;
  if (--nodesLeft < 0) { aborted = true; return; }
  if (--p2CapLeft < 0) return;
  if (nodeSlot >= 0) {
    const r = mitmDist[nodeSlot];
    if (g + r > p2Bound) return;
    let cc = cperm, uu = uperm, ss = sperm, slot = nodeSlot;
    for (let i = 0; i < r; i++) {
      const pi = mitmMove[slot];
      path2[g + i] = P2_MOVES[pi];
      cc = cornerMove[cc * 10 + pi];
      uu = udEdgeMove[uu * 10 + pi];
      ss = sliceEdgeMove[ss * 10 + pi];
      slot = mitmLookupC(cc, uu, ss);
    }
    const full = simplify([...path1arr, ...path2.slice(0, g + r)]);
    if (full.length < p2BestEff) {
      p2BestEff = full.length;
      p2BestFull = full;
      const nb = p2BestEff - d1 + 1;
      if (nb < p2Bound) p2Bound = nb;
      if (p2StopFirst) p2Done = true;
    }
    return;
  }
  if (g + nodeLb > p2Bound) return;
  const cand = dfs2Cand[g];
  let nc = 0;
  for (let pi = 0; pi < 10; pi++) {
    const face = P2_FACE[pi], axis = AXIS_OF_FACE[face];
    if (face === prevFace) continue;
    if (axis === prevAxis && face < prevFace) continue;
    const ncp = cornerMove[cperm * 10 + pi];
    const nup = udEdgeMove[uperm * 10 + pi];
    const nsp = sliceEdgeMove[sperm * 10 + pi];
    const plb = phase2Lb(ncp, nup, nsp);
    let clb, cslot;
    if (plb > MITM_DEPTH) { clb = plb; cslot = -2; }
    else { cslot = mitmLookupC(ncp, nup, nsp); clb = cslot >= 0 ? mitmDist[cslot] : MITM_DEPTH + 1; }
    if (g + 1 + clb > p2Bound) continue;
    cand.m[nc] = pi; cand.lb[nc] = clb; cand.c[nc] = ncp; cand.u[nc] = nup; cand.s[nc] = nsp; cand.slot[nc] = cslot; nc++;
  }
  const ord = cand.ord;
  for (let i = 0; i < nc; i++) ord[i] = i;
  for (let i = 1; i < nc; i++) {
    const o = ord[i], l = cand.lb[o];
    let j = i - 1;
    while (j >= 0 && (cand.lb[ord[j]] > l || (cand.lb[ord[j]] === l && g === 0 && P2_FACE[cand.m[ord[j]]] !== firstFacePref && P2_FACE[cand.m[o]] === firstFacePref))) {
      ord[j + 1] = ord[j]; j--;
    }
    ord[j + 1] = o;
  }
  for (let i = 0; i < nc; i++) {
    const ci = ord[i];
    path2[g] = P2_MOVES[cand.m[ci]];
    dfs2bb(cand.c[ci], cand.u[ci], cand.s[ci], g + 1, P2_FACE[cand.m[ci]], AXIS_OF_FACE[P2_FACE[cand.m[ci]]], firstFacePref, d1, path1arr, cand.slot[ci], cand.lb[ci]);
    if (aborted || p2Done) return;
  }
}
const LEAF_PHASE2_CAP = 100000;
const ENUM_NODE_CAP = 250000;
let enumStartNodes = 0;
function searchLeafBB(d1, path1arr, cperm, uperm, sperm, maxBound, cap, stopFirst) {
  p2Bound = Math.min(maxBound, 24);
  p2BestEff = bestLen;
  p2BestFull = null;
  p2CapLeft = cap;
  p2StopFirst = stopFirst;
  p2Done = false;
  const lastFace = d1 > 0 ? FACE_OF_MOVE[path1arr[d1 - 1]] : -1;
  const plb = phase2Lb(cperm, uperm, sperm);
  let rootSlot, rootLb;
  if (plb > MITM_DEPTH) { rootSlot = -2; rootLb = plb; }
  else { rootSlot = mitmLookupC(cperm, uperm, sperm); rootLb = rootSlot >= 0 ? mitmDist[rootSlot] : MITM_DEPTH + 1; }
  dfs2bb(cperm, uperm, sperm, 0, -1, -1, lastFace, d1, path1arr, rootSlot, rootLb);
  if (p2BestFull) { bestLen = p2BestEff; bestMoves = p2BestFull; }
}
function handleLeaf(d1) {
  const [cperm, uperm, sperm] = replayLeafCoords(d1);
  searchLeafBB(d1, path1.slice(0, d1), cperm, uperm, sperm, 24, 1000000, true);
  if (bestMoves) foundFirst = true;
}
// Improvement passes collect a depth's phase-1 leaves, then search the
// most promising (lowest phase-2 lower bound) first.
let collectMode = false;
let leafStore = null;
let collectCount = 0;
const LEAF_STORE_CAP = 400000;
function packPath(d1) { let v = 0; for (let i = d1 - 1; i >= 0; i--) v = v * 18 + path1[i]; return v; }
function unpackPath(v, d1) { const arr = []; for (let i = 0; i < d1; i++) { arr.push(v % 18); v = Math.floor(v / 18); } return arr; }
function collectLeaf(d1) {
  const [cperm, uperm, sperm] = replayLeafCoords(d1);
  const lb2 = phase2ExactLb(cperm, uperm, sperm);
  if (d1 + lb2 > bestLen + 1) return;
  leafStore.pack.push(packPath(d1));
  leafStore.c.push(cperm);
  leafStore.u.push(uperm);
  leafStore.s.push(sperm);
  leafStore.lb.push(lb2);
  leafStore.d1.push(d1);
  collectCount++;
}
function dfs1(twist, flip, slice, g, d1, prevFace, prevAxis, nodeLb) {
  if (aborted || (stopFirst && foundFirst)) return;
  if (collectMode && collectCount >= LEAF_STORE_CAP) return;
  if (--nodesLeft < 0) { aborted = true; return; }
  // nodeLb is this node's exact phase-1 lower bound (MITM distance when
  // within table depth, else the two-coordinate bound), computed by the
  // parent so no lookup repeats here. Suffixes are still enumerated in
  // full, since leaves with the same coordinates differ in phase-2
  // coordinates.
  if (g + nodeLb > d1) return;
  if (g === d1) { if (nodeLb === 0) { if (collectMode) collectLeaf(d1); else handleLeaf(d1); } return; }
  if (nodeLb === 0) return;
  const cand = dfs1Cand[g];
  const tsBase = (twist * 495 + slice) * 18, fsBase = (flip * 495 + slice) * 18;
  const tBase = twist * 18, fBase = flip * 18, sBase = slice * 18;
  let nc = 0;
  for (let m = 0; m < 18; m++) {
    const face = FACE_OF_MOVE[m], axis = AXIS_OF_MOVE[m];
    if (face === prevFace) continue;
    if (axis === prevAxis && face < prevFace) continue;
    const ca = tsLbNext[tsBase + m], cb = fsLbNext[fsBase + m];
    let clb = ca > cb ? ca : cb;
    if (g + 1 + clb > d1) continue;
    const nt = twistMove[tBase + m], nf = flipMove[fBase + m], ns = sliceMove[sBase + m];
    if (clb <= MITM1_DEPTH) {
      const slot = mitm1LookupC(nt, nf, ns);
      clb = slot >= 0 ? mitm1Dist[slot] : MITM1_DEPTH + 1;
      if (g + 1 + clb > d1) continue;
    }
    cand.m[nc] = m; cand.lb[nc] = clb; cand.t[nc] = nt; cand.f[nc] = nf; cand.s[nc] = ns; nc++;
  }
  const ord = cand.ord;
  for (let i = 0; i < nc; i++) ord[i] = i;
  for (let i = 1; i < nc; i++) {
    const o = ord[i], l = cand.lb[o];
    let j = i - 1;
    while (j >= 0 && cand.lb[ord[j]] > l) { ord[j + 1] = ord[j]; j--; }
    ord[j + 1] = o;
  }
  for (let i = 0; i < nc; i++) {
    const ci = ord[i];
    const m = cand.m[ci];
    path1[g] = m;
    dfs1(cand.t[ci], cand.f[ci], cand.s[ci], g + 1, d1, FACE_OF_MOVE[m], AXIS_OF_MOVE[m], cand.lb[ci]);
    if (aborted || (stopFirst && foundFirst)) return;
    if (collectMode && collectCount >= LEAF_STORE_CAP) return;
  }
}
let solveNextD1 = 13;
function solveVariant(cub, budget, initBestLen, needQuick, targetLen, startD1) {
  nodesLeft = budget;
  aborted = false;
  bestLen = initBestLen;
  bestMoves = null;
  cubCp0.set(cub.cp);
  cubEp0.set(cub.ep);
  const twist = encodeTwist(cub.co), flip = encodeFlip(cub.eo), slice = encodeSlice(cub.ep);
  const a = prunTS[twist * 495 + slice], b = prunFS[flip * 495 + slice];
  const lb1 = a > b ? a : b;
  let rootLb = lb1;
  if (lb1 <= MITM1_DEPTH) {
    const s = mitm1LookupC(twist, flip, slice);
    rootLb = s >= 0 ? mitm1Dist[s] : MITM1_DEPTH + 1;
  }
  solveNextD1 = lb1;
  if (needQuick) {
    stopFirst = true;
    foundFirst = false;
    for (let d1 = lb1; d1 <= 12 && !foundFirst && !aborted; d1++) dfs1(twist, flip, slice, 0, d1, -1, -1, rootLb);
    stopFirst = false;
    foundFirst = false;
  }
  // Per phase-1 depth: collect its leaves, then search the lowest
  // phase-2 lower bounds first, so improvements land before the budget
  // is spent enumerating deeper trees. A resumed run continues at the
  // depth where the previous run's budget ran out.
  for (let d1 = Math.max(lb1, startD1 || 0); d1 <= 12 && d1 < bestLen && !aborted; d1++) {
    solveNextD1 = d1;
    leafStore = { pack: [], c: [], u: [], s: [], lb: [], d1: [] };
    collectMode = true;
    collectCount = 0;
    enumStartNodes = nodesLeft;
    dfs1(twist, flip, slice, 0, d1, -1, -1, rootLb);
    collectMode = false;
    const buckets = new Map();
    for (let i = 0; i < leafStore.lb.length; i++) {
      const key = leafStore.lb[i];
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(i);
    }
    const keys = [...buckets.keys()].sort((a, b) => a - b);
    for (const key of keys) {
      if (aborted || d1 + key > bestLen + 1) break;
      for (const idx of buckets.get(key)) {
        if (aborted) break;
        searchLeafBB(d1, unpackPath(leafStore.pack[idx], d1), leafStore.c[idx], leafStore.u[idx], leafStore.s[idx], bestLen + 1 - d1, LEAF_PHASE2_CAP, false);
        if (bestLen <= targetLen) break;
      }
      if (bestLen <= targetLen) break;
    }
    leafStore = null;
    if (bestLen <= targetLen) break;
  }
  if (!aborted) solveNextD1 = 13;
  return bestMoves;
}
// Whole-cube rotations give the solver three phase-2 axes to work with.
function rotationDest(axis, dir, times) {
  const dest = new Int32Array(54);
  for (let i = 0; i < 54; i++) {
    let p = facelets[i].p, n = facelets[i].n;
    for (let t = 0; t < times; t++) { p = rotVec(p, axis, dir); n = rotVec(n, axis, dir); }
    dest[i] = fIndex.get(p.join(',') + '|' + n.join(','));
  }
  return dest;
}
const normalToFace = new Map();
for (let f = 0; f < 6; f++) normalToFace.set(facelets[f * 9 + 4].n.join(','), f);
function faceMapFor(axis, dir, times) {
  const map = [];
  for (let f = 0; f < 6; f++) {
    let n = facelets[f * 9 + 4].n;
    for (let t = 0; t < times; t++) n = rotVec(n, axis, -dir);
    map.push(normalToFace.get(n.join(',')));
  }
  return map;
}
function verifySolution(colors, moves) {
  let cur = colors;
  for (const m of moves) cur = applyPerm(cur, perm[m]);
  for (let i = 0; i < 54; i++) if (cur[i] !== solvedColors[i]) return false;
  return true;
}
const BUDGET_PER_CUBE = 3200000;
function solveCube(colors) {
  const cub0 = faceletsToCubie(colors);
  let globalBest = null, globalLen = 100;
  const variantBudget = BUDGET_PER_CUBE;
  const variants = [{ cub: cub0, map: null, inv: false }, { cub: inverseCubie(cub0), map: null, inv: true }];
  const rots = [];
  for (const [axis, dir, times] of [[0, 1, 1], [2, 1, 1]]) {
    const rcub = faceletsToCubie(applyPerm(colors, rotationDest(axis, dir, times)));
    rots.push({ cub: rcub, map: faceMapFor(axis, dir, times) });
  }
  for (const r of rots) variants.push({ cub: r.cub, map: r.map, inv: false });
  for (const r of rots) variants.push({ cub: inverseCubie(r.cub), map: r.map, inv: true });
  const varBestLen = variants.map(() => 100);
  const varNextD1 = variants.map(() => 0);
  function runVariant(v, budget, initLen, needQuick) {
    const varr = variants[v];
    const sol = solveVariant(varr.cub, budget, initLen, needQuick, 14, varNextD1[v]);
    varNextD1[v] = solveNextD1;
    if (sol) {
      let moves = sol;
      if (varr.inv) moves = moves.slice().reverse().map(m => INV_MOVE[m]);
      if (varr.map) moves = moves.map(m => varr.map[FACE_OF_MOVE[m]] * 3 + (m % 3));
      moves = simplify(moves);
      if (moves.length < varBestLen[v]) varBestLen[v] = moves.length;
      if (moves.length < globalLen) { globalLen = moves.length; globalBest = moves; }
    }
  }
  // Stage 1: every orientation gets a shallow pass. Stage 2: the remaining
  // budget goes mostly to the orientations that already look best, each
  // resuming at the phase-1 depth where its stage-1 budget ran out.
  const stage1Each = Math.floor(variantBudget * 0.44 / variants.length);
  for (let v = 0; v < variants.length && globalLen > 14; v++) runVariant(v, stage1Each, 100, v === 0);
  if (globalLen > 14) {
    const order = variants.map((_, v) => v).sort((x, y) => (varBestLen[x] - varBestLen[y]) || (x - y));
    const weights = [0.4, 0.25, 0.15, 0.1, 0.05, 0.05];
    const stage2Total = variantBudget - variants.length * stage1Each;
    for (let rank = 0; rank < order.length && globalLen > 14; rank++) {
      const v = order[rank];
      if (varNextD1[v] >= 13) continue;
      const chunk = Math.floor(stage2Total * weights[rank]);
      if (chunk > 0) runVariant(v, chunk, globalLen, false);
    }
  }
  if (!globalBest || !verifySolution(colors, globalBest)) {
    const fallback = solveVariant(cub0, 2000000, 100, true, 14);
    if (fallback && verifySolution(colors, fallback)) return fallback;
    return globalBest ?? [];
  }
  return globalBest;
}

// ---------- entry point ----------
const MOVE_NAMES = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAMES.push('URFDLB'[f] + ['', '2', "'"][p]);
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8');
  const colors = new Int32Array(54);
  let k = 0;
  for (const ch of text) {
    const f = 'URFDLB'.indexOf(ch);
    if (f >= 0 && k < 54) colors[k++] = f;
  }
  const moves = solveCube(colors);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(m => MOVE_NAMES[m]).join(' ') + '\n');
}
