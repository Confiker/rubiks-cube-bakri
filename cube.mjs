// A 3x3x3 cube in cubie form, written from the geometry of the cube itself.
//
// Faces are named U, R, F, D, L, B. A facelet string is Kociemba's: 54 letters,
// the faces in the order U, R, F, D, L, B, nine facelets each, read row by row
// as the face is seen from outside, U up for R, F, L and B, F at the bottom of
// U's picture and F at the top of D's. Each letter names the face whose centre
// colour the facelet has, so the solved cube reads
// UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB.
//
// A move is a face letter for a clockwise quarter turn of that face as seen
// looking at it, the letter with 2 for a half turn or with ' for a
// counter-clockwise quarter turn. In the half-turn metric each counts one move.
// Moves are numbered face * 3 + power, power 0 a quarter turn, 1 a half turn,
// 2 a counter-clockwise quarter turn; the faces are numbered U=0, R=1, F=2,
// D=3, L=4, B=5.
//
// A cube is four arrays: cp/co for the 8 corners, ep/eo for the 12 edges.
// Corner slots are URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB (0..7); edge slots
// are UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR (0..11). cp[i] is the
// corner cubie sitting in slot i, co[i] its twist (0 when its U/D sticker is
// on the U/D face); ep[i]/eo[i] the same for edges (eo 0 when the cubie's
// first-colour sticker is on the slot's first facelet).

export const FACE_NAMES = 'URFDLB';

// The facelet of face `face`, number `n` (1..9) in the net: face index * 9 + n - 1.
const at = (face, n) => 9 * FACE_NAMES.indexOf(face) + n - 1;

// The three facelets of each corner slot, in the order [U/D facelet, then the
// other two clockwise as seen from outside the corner].
const CORNER_SPOTS = [
  [at('U', 9), at('R', 1), at('F', 3)], // URF
  [at('U', 7), at('F', 1), at('L', 3)], // UFL
  [at('U', 1), at('L', 1), at('B', 3)], // ULB
  [at('U', 3), at('B', 1), at('R', 3)], // UBR
  [at('D', 3), at('F', 9), at('R', 7)], // DFR
  [at('D', 1), at('L', 9), at('F', 7)], // DLF
  [at('D', 7), at('B', 9), at('L', 7)], // DBL
  [at('D', 9), at('R', 9), at('B', 7)], // DRB
];
// The two facelets of each edge slot, [first facelet, second facelet].
const EDGE_SPOTS = [
  [at('U', 6), at('R', 2)], // UR
  [at('U', 8), at('F', 2)], // UF
  [at('U', 4), at('L', 2)], // UL
  [at('U', 2), at('B', 2)], // UB
  [at('D', 6), at('R', 8)], // DR
  [at('D', 2), at('F', 8)], // DF
  [at('D', 4), at('L', 8)], // DL
  [at('D', 8), at('B', 8)], // DB
  [at('F', 6), at('R', 4)], // FR
  [at('F', 4), at('L', 6)], // FL
  [at('B', 6), at('L', 4)], // BL
  [at('B', 4), at('R', 6)], // BR
];
// The colours of each cubie, in the slot order above: a corner's colours are
// [U/D colour, then the other two in the CORNER_SPOTS order].
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// One clockwise quarter turn of each face, derived from the cube's geometry:
// for each slot, which slot's cubie lands there (cp/ep) and how much twist the
// arriving cubie picks up (co/ce). U and D turns keep every U/D sticker on a
// U/D face, so they twist nothing; R, L, F and B turns twist the corners they
// move and F and B also flip the edges they move. Verified against the kit's
// reference model on random move sequences (see test/model-check.mjs).
//
// U: corners UBR->URF->UFL->ULB->UBR, edges UB->UR->UF->UL->UB.
const TURN_U = {
  cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
// R: corners DFR->URF->UBR->DRB->DFR, edges FR->UR->BR->DR->FR.
const TURN_R = {
  cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
  ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
// F: corners UFL->URF->DFR->DLF->UFL, edges FL->UF->FR->DF->FL.
const TURN_F = {
  cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
  ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
};
// D: corners DLF->DFR->DRB->DBL->DLF, edges DL->DF->DR->DB->DL.
const TURN_D = {
  cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
// L: corners ULB->UFL->DLF->DBL->ULB, edges BL->UL->FL->DL->BL.
const TURN_L = {
  cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
  ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
// B: corners UBR->ULB->DBL->DRB->UBR, edges BR->UB->BL->DB->BR.
const TURN_B = {
  cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
  ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
};

export const TURNS = [TURN_U, TURN_R, TURN_F, TURN_D, TURN_L, TURN_B];

/** A cube in cubie form. */
export class Cube {
  constructor(other) {
    if (other) {
      this.cp = other.cp.slice();
      this.co = other.co.slice();
      this.ep = other.ep.slice();
      this.eo = other.eo.slice();
    } else {
      this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
      this.co = [0, 0, 0, 0, 0, 0, 0, 0];
      this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    }
  }

  clone() {
    return new Cube(this);
  }

  /** Applies one clockwise quarter turn of face `face` (0..5). */
  quarter(face) {
    const t = TURNS[face];
    const cp = new Array(8);
    const co = new Array(8);
    for (let i = 0; i < 8; i++) {
      cp[i] = this.cp[t.cp[i]];
      co[i] = (this.co[t.cp[i]] + t.co[i]) % 3;
    }
    const ep = new Array(12);
    const eo = new Array(12);
    for (let i = 0; i < 12; i++) {
      ep[i] = this.ep[t.ep[i]];
      eo[i] = (this.eo[t.ep[i]] + t.eo[i]) % 2;
    }
    this.cp = cp;
    this.co = co;
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  /** Applies move `m` (face * 3 + power). */
  turn(m) {
    const face = (m / 3) | 0;
    const times = (m % 3) + 1;
    for (let k = 0; k < times; k++) this.quarter(face);
    return this;
  }

  /** Applies a list of move numbers. */
  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  /** The inverse cube: undoing this cube's permutation and orientation. */
  invert() {
    const inv = new Cube();
    for (let i = 0; i < 8; i++) {
      inv.cp[this.cp[i]] = i;
      inv.co[this.cp[i]] = (3 - this.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      inv.ep[this.ep[i]] = i;
      inv.eo[this.ep[i]] = this.eo[i];
    }
    return inv;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** The facelet string of this cube. */
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACE_NAMES[i];
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 3; n++) {
        out[CORNER_SPOTS[i][(n + this.co[i]) % 3]] = CORNER_COLOURS[this.cp[i]][n];
      }
    }
    for (let i = 0; i < 12; i++) {
      for (let n = 0; n < 2; n++) {
        out[EDGE_SPOTS[i][(n + this.eo[i]) % 2]] = EDGE_COLOURS[this.ep[i]][n];
      }
    }
    return out.join('');
  }

  /** The cube a facelet string names, or null when no cube has those facelets. */
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACE_NAMES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_SPOTS[i][ori]] !== 'U' && s[CORNER_SPOTS[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_SPOTS[i][(ori + 1) % 3]];
      const col2 = s[CORNER_SPOTS[i][(ori + 2) % 3]];
      const j = CORNER_COLOURS.findIndex(
        (cc) => cc[0] === s[CORNER_SPOTS[i][ori]] && cc[1] === col1 && cc[2] === col2,
      );
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_SPOTS[i][0]];
      const b = s[EDGE_SPOTS[i][1]];
      let j = EDGE_COLOURS.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_COLOURS.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** The name of move number m: U, U2, U', R, ... */
export const moveName = (m) => FACE_NAMES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** The inverse of one move number: a quarter turn inverts to a counter- */
/** quarter turn, a half turn is its own inverse. */
export const invertMove = (m) => (m % 3 === 0 ? m + 2 : m % 3 === 2 ? m - 2 : m);

/** The inverse of a move list: reversed, each move inverted. */
export const invertMoves = (moves) => moves.map(invertMove).reverse();

/** A move string (moves separated by white space) as move numbers, or null when a token is no move. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACE_NAMES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}
