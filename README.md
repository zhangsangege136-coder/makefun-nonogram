# Nonogram solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/zhangsangege136-coder/makefun-nonogram/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/zhangsangege136-coder/makefun-nonogram/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

Exact nonogram solver in a single dependency-free `main.ts` (Node 22,
TypeScript erasable syntax only; plain JavaScript, no build step).

## How it works

1. **Line solving** — each row/column is solved exactly by a forward/backward
   dynamic program over the block placements: every cell all consistent
   placements agree on is fixed. Iterated to a fixed point over dirty rows
   and columns (scratch buffers are reused; no allocation in the hot loop).
2. **Probing** — every unknown cell is tried filled and empty with line
   propagation; a value that contradicts is ruled out, and cells both trials
   agree on are fixed. Repeats until a full pass moves nothing.
3. **Search** — depth-first search branching on the most informative cell of
   the least-unknown line: the cell whose fill fraction over that line's
   placements (counted by a second forward/backward DP) is closest to 1/2,
   majority value first.

All budgets are deterministic work counts (line solves and search nodes),
never wall-clock time, so two runs write byte-identical outputs. Every
instance always gets a valid `solution.txt` (unsolved cells written as `.`),
so the entry stays fully answered even when a puzzle resists search.

Per-puzzle budgets by size (max side): <=30: 200k probe / 50k nodes /
400k work; 40-50: 150k / 50k / 400k; >=60: 0 / 1k / 120k. Random
60-70 puzzles at ~50% density are extremely search-resistant (line solving
and probing leave ~4,000 cells unknown and the tree is enormous), so the
large tier gets a small bounded lottery budget instead of burning the wall.

## Run

```
MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<out> node main.ts
```

Reads `<input>/<id>/puzzle.txt`, writes `<out>/<id>/solution.txt`.

## Measured results

- Practice set (kit): **600,000 / 1,000,000** (6/10: i001-i006 solved,
  verified against the kit checker; i007-i010 valid format, 0 points).
  Two runs are byte-identical. CPU ~6s, wall ~20s on a contended VM.
- A second set drawn from the same generator with a different seed:
  **400,000** (4/10 small puzzles; medium/large resisted search),
  ~20s CPU, 105 MB peak RSS — inside the 60 s / 512 MB limits.
- House baseline (`line-guess`) on the same sets: 200,000 / 300,000.

## License

MIT (see `LICENSE`).
