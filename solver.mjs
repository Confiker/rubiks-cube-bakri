// A two-phase solver for the 3x3x3 cube, written from scratch.
//
// The algorithm is Herbert Kociemba's two-phase algorithm: phase 1 brings the
// cube into the subgroup G1 = <U, D, R2, L2, F2, B2> (every corner and edge
// oriented, the four middle-slice edges in the middle slice), phase 2 solves
// it inside G1. Each phase is an iterative-deepening depth-first search guided
// by pruning tables (admissible lower bounds), and the search keeps going
// after its first solution to find shorter ones until a fixed node budget is
// spent. The budget is counted in search nodes, never in wall-clock time, so
// the solver is deterministic: the same input always gives the same moves.
//
// Coordinates (all read off the cubie arrays of cube.mjs):
//   twist   corner orientation, 0..2186 (base 3 of co[0..6])
//   flip    edge orientation, 0..2047 (base 2 of eo[0..10])
//   slice   which 4 of the 12 edge slots hold the middle-slice edges
//           (FR, FL, BL, BR), 0..494, as a combination index
//   sliceP  the order of those 4 edges inside the slice, 0..23
//   cPerm6  the permutation of corners URF..DLF, 0..20159
//   ePerm6  the permutation of edges UR..DF, 0..20159
//   ePerm3a the permutation of edges UR, UF, UL, 0..1319
//   ePerm3b the permutation of edges UB, DR, DF, 0..1319
// A permutation coordinate packs a combination (which slots its cubies sit
// in) and a Lehmer code (their order): index = comb * k! + perm.
// Phase 1 is pruned by max(flip+slice, twist+slice); phase 2 by
// max(edge6+sliceP, corner6+sliceP) with the corner parity folded in.

import { Cube, TURNS, moveName } from './cube.mjs';

// ------------------------------------------------------------------ helpers

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const factorial = (n) => FACT[n];

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) {
    s = (s * i) / j;
  }
  return s;
}

// Binomial coefficients C[n][k] for n <= 12, precomputed: the permutation
// coordinates use them in their inner loops.
const CNK = Array.from({ length: 13 }, (_, n) => Array.from({ length: 13 }, (_, k) => choose(n, k)));
const cnk = (n, k) => (k < 0 || k > n ? 0 : CNK[n][k]);

// ------------------------------------------------------------------ coordinates

// Corner orientation as a base-3 number over co[0..6]; co[7] is fixed by the
// twist sum being 0 mod 3.
const Twist = {
  size: 2187,
  get(c) {
    let v = 0;
    for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
    return v;
  },
  set(c, v) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) {
      const d = v % 3;
      v = (v / 3) | 0;
      c.co[i] = d;
      parity += d;
    }
    c.co[7] = (3 - (parity % 3)) % 3;
    for (let i = 0; i < 8; i++) c.cp[i] = i;
  },
};

// Edge orientation as a base-2 number over eo[0..10]; eo[11] is fixed by the
// flip sum being 0 mod 2.
const Flip = {
  size: 2048,
  get(c) {
    let v = 0;
    for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
    return v;
  },
  set(c, v) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) {
      const d = v % 2;
      v = (v / 2) | 0;
      c.eo[i] = d;
      parity += d;
    }
    c.eo[11] = (2 - (parity % 2)) % 2;
    for (let i = 0; i < 12; i++) c.ep[i] = i;
  },
};

// A permutation coordinate for a subset of cubies. `ids` are the cubie ids of
// the subset (sorted), `slots` is how many slots the full permutation has.
// get(perm) reads the subset's positions and order out of a full permutation
// array (other slots may hold -1); set(perm, index) writes the subset in.
// Scratch arrays are reused across calls (table building is single-threaded).
function permCoord(ids, slots) {
  const k = ids.length;
  const fact = factorial(k);
  const member = new Uint8Array(slots);
  for (const id of ids) member[id] = 1;
  const pos = new Int32Array(k);
  const order = new Int32Array(k);
  const rest = new Int32Array(k);
  const seq = new Int32Array(k);
  return {
    size: cnk(slots, k) * fact,
    get(perm) {
      let n = 0;
      for (let s = 0; s < slots; s++) {
        if (member[perm[s]]) {
          pos[n] = s;
          order[n] = perm[s];
          n++;
        }
      }
      let comb = 0;
      for (let j = 0; j < k; j++) comb += cnk(pos[j], j + 1);
      let p = 0;
      for (let j = 0; j < k; j++) rest[j] = ids[j];
      let rlen = k;
      for (let j = 0; j < k; j++) {
        let idx = 0;
        while (rest[idx] !== order[j]) idx++;
        p = p * (k - j) + idx;
        for (let q = idx; q < rlen - 1; q++) rest[q] = rest[q + 1];
        rlen--;
      }
      return comb * fact + p;
    },
    set(perm, index) {
      const p = index % fact;
      let comb = (index / fact) | 0;
      for (let j = k - 1; j >= 0; j--) {
        let q = j;
        while (cnk(q + 1, j + 1) <= comb) q++;
        pos[j] = q;
        comb -= cnk(q, j + 1);
      }
      for (let j = 0; j < k; j++) rest[j] = ids[j];
      let v = p;
      for (let j = 0; j < k; j++) {
        const f = factorial(k - 1 - j);
        const idx = (v / f) | 0;
        v %= f;
        seq[j] = rest[idx];
        for (let q = idx; q < k - 1 - j; q++) rest[q] = rest[q + 1];
      }
      for (let s = 0; s < slots; s++) perm[s] = -1;
      for (let j = 0; j < k; j++) perm[pos[j]] = seq[j];
    },
  };
}

const SliceEdges = permCoord([8, 9, 10, 11], 12); // FR, FL, BL, BR: 11880
const Corner6 = permCoord([0, 1, 2, 3, 4, 5], 8); // URF..DLF: 20160
const Edge6 = permCoord([0, 1, 2, 3, 4, 5], 12); // UR..DF: 20160 inside G1
Edge6.tableSize = 20160;
const Edge3a = permCoord([0, 1, 2], 12); // UR, UF, UL: 1320
const Edge3b = permCoord([3, 4, 5], 12); // UB, DR, DF: 1320

// The slice coordinate is the combination part of SliceEdges; the slice
// permutation is its Lehmer part. The solved cube has the four slice edges in
// the middle slice, which in this combination numbering is 494.
const N_SLICE = 495;
const SOLVED_SLICE = 494;
const sliceOf = (frtoBR) => (frtoBR / 24) | 0;
const slicePermOf = (frtoBR) => frtoBR % 24;

// Corner parity: 0 for an even permutation of the corners, 1 for an odd one.
function cornerParity(cp) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cp[j] > cp[i]) s++;
  return s % 2;
}

// A quarter turn of any face is an odd permutation of the corners (a 4-cycle),
// a half turn is even, so the parity flips exactly on quarter turns.
const parityAfter = (parity, m) => (m % 3 === 1 ? parity : parity ^ 1);

// ------------------------------------------------------------------ tables

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// The moves allowed after a move of face `last` (face numbers 0..5, 6 = none):
// never the same face twice running, and two opposite faces only in the order
// U D, R L, F B. `last - 3` is the opposite face when last >= 3.
function allowedMoves(moves, last) {
  const out = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    out.push(m);
  }
  return out;
}
const NEXT1 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(allowedMoves(Array.from({ length: 18 }, (_, m) => m), last)),
);
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(allowedMoves(MOVES2, last)));

// Applies one quarter turn of `face` to a corner half (cp, co) in place,
// using the scratch arrays.
function quarterCorners(cp, co, face, tcp, tco) {
  const t = TURNS[face];
  for (let i = 0; i < 8; i++) {
    tcp[i] = cp[t.cp[i]];
    tco[i] = (co[t.cp[i]] + t.co[i]) % 3;
  }
  for (let i = 0; i < 8; i++) {
    cp[i] = tcp[i];
    co[i] = tco[i];
  }
}

// Applies one quarter turn of `face` to an edge half (ep, eo) in place.
function quarterEdges(ep, eo, face, tep, teo) {
  const t = TURNS[face];
  for (let i = 0; i < 12; i++) {
    tep[i] = ep[t.ep[i]];
    teo[i] = (eo[t.ep[i]] + t.eo[i]) % 2;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = tep[i];
    eo[i] = teo[i];
  }
}

// A move table for one coordinate: table[i * 18 + m] is the coordinate after
// move m from coordinate i. Built by setting a cube to each value, turning
// each face one, two and three times, and reading the coordinate back.
// `kind` is 'twist', 'flip', 'cornerPerm' or 'edgePerm'.
function buildMoveTable(coord, kind) {
  const size = coord.tableSize ?? coord.size;
  const table = new Int32Array(size * 18);
  const cp = new Array(8).fill(0);
  const co = new Array(8).fill(0);
  const ep = new Array(12).fill(0);
  const eo = new Array(12).fill(0);
  const tcp = new Array(8);
  const tco = new Array(8);
  const tep = new Array(12);
  const teo = new Array(12);
  const cube = { cp, co, ep, eo };
  const isCorner = kind === 'twist' || kind === 'cornerPerm';
  const read = () =>
    kind === 'twist'
      ? Twist.get(cube)
      : kind === 'flip'
        ? Flip.get(cube)
        : isCorner
          ? coord.get(cp)
          : coord.get(ep);
  for (let i = 0; i < size; i++) {
    if (kind === 'twist') Twist.set(cube, i);
    else if (kind === 'flip') Flip.set(cube, i);
    else if (kind === 'cornerPerm') {
      coord.set(cp, i);
      for (let j = 0; j < 8; j++) co[j] = 0;
    } else {
      coord.set(ep, i);
      for (let j = 0; j < 12; j++) eo[j] = 0;
    }
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        if (isCorner) quarterCorners(cp, co, f, tcp, tco);
        else quarterEdges(ep, eo, f, tep, teo);
        table[i * 18 + f * 3 + p] = read();
      }
      // A fourth quarter turn restores the representative for the next face.
      if (isCorner) quarterCorners(cp, co, f, tcp, tco);
      else quarterEdges(ep, eo, f, tep, teo);
    }
  }
  return table;
}

let T = null;

/** Builds every table once. */
export function initTables() {
  if (T) return T;
  const twistMove = buildMoveTable(Twist, 'twist');
  const flipMove = buildMoveTable(Flip, 'flip');
  const sliceMove = buildMoveTable(SliceEdges, 'edgePerm');
  const corner6Move = buildMoveTable(Corner6, 'cornerPerm');
  const edge6Move = buildMoveTable(Edge6, 'edgePerm');
  const edge3aMove = buildMoveTable(Edge3a, 'edgePerm');
  const edge3bMove = buildMoveTable(Edge3b, 'edgePerm');

  // Merging the two 3-edge coordinates into the 6-edge one. Inside G1 the
  // six UD edges sit in the eight UD slots, so each 3-edge coordinate is below
  // 336 there (the combination is over 8 slots, not 12); the merge table is
  // 336 x 336 and is only ever read for G1 states.
  const merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      Edge3a.set(a.ep, x);
      Edge3b.set(b.ep, y);
      let bad = false;
      for (let i = 0; i < 12; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = bad ? -1 : Edge6.get(b.ep);
    }
  }

  // The slice after a move depends only on the slice, never on the slice
  // permutation, so one small table covers it.
  const sliceNext = new Uint16Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++) {
    for (let m = 0; m < 18; m++) sliceNext[s * 18 + m] = sliceOf(sliceMove[s * 24 * 18 + m]);
  }
  // Phase-1 pruning tables: (flip, slice) and (twist, slice), indexed
  // coord * 495 + slice, by breadth-first search from the solved state.
  function bfs1(size, root, coordMove) {
    const table = new Uint8Array(size).fill(255);
    table[root] = 0;
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    queue[tail++] = root;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i] + 1;
      const coord = (i / N_SLICE) | 0;
      const slice = i % N_SLICE;
      const cbase = coord * 18;
      const sbase = slice * 18;
      for (let m = 0; m < 18; m++) {
        const j = coordMove[cbase + m] * N_SLICE + sliceNext[sbase + m];
        if (table[j] === 255) {
          table[j] = d;
          queue[tail++] = j;
        }
      }
    }
    return table;
  }
  const pruneFlipSlice = bfs1(Flip.size * N_SLICE, 0 * N_SLICE + SOLVED_SLICE, flipMove);
  const pruneTwistSlice = bfs1(Twist.size * N_SLICE, 0 * N_SLICE + SOLVED_SLICE, twistMove);

  // The slice permutation and the corner parity after each phase-2 move.
  const spNext = new Uint8Array(24 * 10);
  const parNext = new Uint8Array(2 * 10);
  for (let s = 0; s < 24; s++) {
    for (let k = 0; k < 10; k++) {
      spNext[s * 10 + k] = slicePermOf(sliceMove[(SOLVED_SLICE * 24 + s) * 18 + MOVES2[k]]);
    }
  }
  for (let p = 0; p < 2; p++) {
    for (let k = 0; k < 10; k++) parNext[p * 10 + k] = parityAfter(p, MOVES2[k]);
  }
  // Phase-2 pruning tables: (perm, slicePerm, parity), indexed
  // (perm * 24 + slicePerm) * 2 + parity, by breadth-first search from solved.
  function bfs2(size, permMove) {
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    queue[tail++] = 0;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i] + 1;
      const parity = i % 2;
      const sliceP = ((i / 2) | 0) % 24;
      const perm = (i / 2 / 24) | 0;
      const pbase = perm * 18;
      const sbase = sliceP * 10;
      const parbase = parity * 10;
      for (let k = 0; k < 10; k++) {
        const m = MOVES2[k];
        const j = (permMove[pbase + m] * 24 + spNext[sbase + k]) * 2 + parNext[parbase + k];
        if (table[j] === 255) {
          table[j] = d;
          queue[tail++] = j;
        }
      }
    }
    return table;
  }
  const pruneEdge = bfs2((Edge6.tableSize ?? Edge6.size) * 24 * 2, edge6Move);
  const pruneCorner = bfs2(Corner6.size * 24 * 2, corner6Move);

  T = {
    twistMove,
    flipMove,
    sliceMove,
    corner6Move,
    edge6Move,
    edge3aMove,
    edge3bMove,
    merge,
    pruneFlipSlice,
    pruneTwistSlice,
    pruneEdge,
    pruneCorner,
  };
  return T;
}

// ------------------------------------------------------------------ search

/**
 * Solves `cube` (a Cube) with Kociemba's two-phase search.
 * `maxLen` caps the solution length; `nodeBudget` caps the search nodes;
 * with `first` it stops at the first solution found (as the house baseline
 * does). Returns { moves, nodes }: moves is the shortest solution found (a
 * list of move numbers, or null when none fits maxLen within the budget),
 * nodes the search nodes spent. Deterministic: the search order is fixed and
 * the budget is counted in nodes, never in time.
 */
export function solve(cube, { maxLen = 22, nodeBudget = Infinity, first = false } = {}) {
  initTables();
  const flip0 = Flip.get(cube);
  const twist0 = Twist.get(cube);
  const frtobr0 = SliceEdges.get(cube.ep);
  const slice0 = sliceOf(frtobr0);
  const parity0 = cornerParity(cube.cp);
  const corner60 = Corner6.get(cube.cp);
  const edge3a0 = Edge3a.get(cube.ep);
  const edge3b0 = Edge3b.get(cube.ep);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLen + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.pruneFlipSlice[flip * N_SLICE + slice], T.pruneTwistSlice[twist * N_SLICE + slice]);
  const dist2 = (e6, c6, sliceP, parity) =>
    Math.max(
      T.pruneEdge[(e6 * 24 + sliceP) * 2 + parity],
      T.pruneCorner[(c6 * 24 + sliceP) * 2 + parity],
    );

  // Phase 2: from a G1 state, solve inside the phase-2 moves. `depth` is the
  // position in the shared path (the phase-1 prefix already fills path[0..d1)).
  function phase2(depth, togo, e6, c6, sliceP, parity, last) {
    if (++spent > nodeBudget) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(e6, c6, sliceP, parity) === 0;
    if (dist2(e6, c6, sliceP, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      const fr = T.sliceMove[(SOLVED_SLICE * 24 + sliceP) * 18 + m];
      if (
        phase2(
          depth + 1,
          togo - 1,
          T.edge6Move[e6 * 18 + m],
          T.corner6Move[c6 * 18 + m],
          slicePermOf(fr),
          parityAfter(parity, m),
          (m / 3) | 0,
        )
      ) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  // Runs phase 2 for one phase-1 prefix of length d1 (path[0..d1)).
  function startPhase2(d1) {
    let c6 = corner60;
    let fr = frtobr0;
    let parity = parity0;
    let e3a = edge3a0;
    let e3b = edge3b0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      c6 = T.corner6Move[c6 * 18 + m];
      fr = T.sliceMove[fr * 18 + m];
      parity = parityAfter(parity, m);
      e3a = T.edge3aMove[e3a * 18 + m];
      e3b = T.edge3bMove[e3b * 18 + m];
    }
    const e6 = e3a < 336 && e3b < 336 ? T.merge[e3a * 336 + e3b] : -1;
    if (e6 < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(e6, c6, slicePermOf(fr), parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, e6, c6, slicePermOf(fr), parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  // Phase 1: iterative deepening to G1. At a G1 node, the phase-1 prefix must
  // not end in a phase-2 move, or the same split would be found twice.
  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodeBudget) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth);
      }
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flipMove[flip * 18 + m],
        T.twistMove[twist * 18 + m],
        sliceOf(T.sliceMove[slice * 24 * 18 + m]),
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6);
    if (first && best !== null) break;
  }
  return { moves: best, nodes: Math.min(spent, nodeBudget) };
}

export { moveName };
