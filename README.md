[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/Confiker/rubiks-cube-bakri/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/Confiker/rubiks-cube-bakri/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# Rubik's Cube solver

A solver for the 3x3x3 cube, written for make.fun's `rubiks-cube-solver-01`
bounty: one program answers ten scrambled cubes with move strings as short
as it can make them, in the half-turn metric.

## How it works

The solver is Herbert Kociemba's two-phase algorithm, implemented from
scratch in plain JavaScript (ES modules, no dependencies):

- `cube.mjs` — the cube in cubie form (corner/edge permutation and
  orientation), the facelet-string conversion, and the six face turns derived
  from the cube's geometry.
- `solver.mjs` — the two-phase search. Phase 1 brings the cube into the
  subgroup `<U, D, R2, L2, F2, B2>` (all pieces oriented, the middle-slice
  edges in the middle slice); phase 2 solves it inside that subgroup. Each
  phase is an iterative-deepening depth-first search guided by pruning tables
  (admissible lower bounds over coordinate pairs). The search keeps going
  after its first solution to find shorter ones, until a fixed node budget is
  spent.
- `main.ts` — the entry point: reads every `<id>/cube.txt` under the input
  directory and writes `<id>/solution.txt` with the moves. Each cube is
  solved twice — once directly and once through its inverse, because the
  search explores a different part of the space on the inverse — and the
  shorter of the two solutions is kept.

The search budget is counted in nodes, never in wall-clock time, so the
program is deterministic: two runs on the same set write the same bytes. The
lookup tables are computed once at startup (about two seconds).

## Local run

```
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

(The practice set lives in the competition kit, not in this repository.)

## Practice score

On the kit's practice set (10 cubes, par 14–16) this solver scores about
686,000 out of 1,000,000, against the house baseline's 565,000 — solutions of
16–21 moves, all ten cubes solved, in about thirty seconds. On ten freshly
drawn scrambles it scores about 735,000 against the baseline's 580,000.
