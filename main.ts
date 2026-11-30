// Rubik's Cube solver entry for make.fun's rubiks-cube-solver-01.
//
// Reads every instance under the input directory (each <id>/cube.txt holds a
// 54-letter facelet string) and writes <id>/solution.txt with a move string
// that solves it, as short as the search can make it in the half-turn metric.
//
// The solver is Kociemba's two-phase algorithm (see solver.mjs). Each cube is
// solved twice — once directly and once through its inverse, because the
// search explores a different part of the space on the inverse — and the
// shorter of the two solutions is kept. Each search runs with a fixed node
// budget, so the program is deterministic: two runs write the same bytes.
// The budget is counted in search nodes, never in wall-clock time, and the
// program never reads the clock, the environment (beyond the two directories
// below) or anything outside its own files.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, invertMoves, moveName } from './cube.mjs';
import { solve } from './solver.mjs';

// Search nodes spent per cube in each direction. At ~10M nodes a second this
// is about three seconds a cube, thirty for a set of ten, inside the
// sixty-second wall.
const NODES_PER_DIRECTION = 15000000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const forward = solve(cube, { maxLen: 22, nodeBudget: NODES_PER_DIRECTION });
  const inverse = solve(cube.invert(), { maxLen: 22, nodeBudget: NODES_PER_DIRECTION });
  let moves = forward.moves;
  if (inverse.moves !== null) {
    const back = invertMoves(inverse.moves);
    if (moves === null || back.length < moves.length) moves = back;
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
