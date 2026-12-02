// Nonogram solver: exact line solving (DP forward/backward) to a fixed point,
// single-cell probing, then depth-first search branching on the most
// informative cell of the least-unknown line (placement marginals from DP
// counting). Deterministic: all budgets are counted in work units (line
// solves) and search nodes, never in wall-clock time, so two runs write
// identical bytes. Always writes a valid grid for every instance.
//
// Usage: node main.ts  (reads $MAKEFUN_INPUT_DIR or /input, writes
// $MAKEFUN_OUTPUT_DIR or /output)
import { mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const UNK = 0;
const FIL = 1;
const EMP = 2;

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return {
    width: w,
    height: h,
    rows: lines.slice(1, 1 + h).map(clue),
    cols: lines.slice(1 + h, 1 + h + w).map(clue),
  };
}

class Solver {
  constructor(p) {
    this.W = p.width;
    this.H = p.height;
    this.rows = p.rows;
    this.cols = p.cols;
    this.maxL = Math.max(this.W, this.H);
    this.maxK = 0;
    for (const c of [...p.rows, ...p.cols]) this.maxK = Math.max(this.maxK, c.length);
    const S = (this.maxK + 1) * (this.maxL + 2) + 8;
    this.fwd = new Uint8Array(S);
    this.bwd = new Uint8Array(S);
    this.eB = new Int32Array(this.maxL + 1);
    this.fB = new Int32Array(this.maxL + 1);
    this.canE = new Uint8Array(this.maxL);
    this.fMark = new Int32Array(this.maxL + 1);
    this.line = new Int8Array(this.maxL);
    this.out = new Int8Array(this.maxL);
    this.cf = new Float64Array(S);
    this.cb = new Float64Array(S);
    this.work = 0;
    this.rDirty = new Uint8Array(this.H);
    this.cDirty = new Uint8Array(this.W);
  }

  // Solve one line in this.line[0..L) against clue; write result into
  // this.out. Returns false on contradiction.
  solveLine(L, clue) {
    const k = clue.length, line = this.line, out = this.out;
    const eB = this.eB, fB = this.fB, fwd = this.fwd, bwd = this.bwd, canE = this.canE, fMark = this.fMark;
    for (let i = 0; i < L; i++) { eB[i + 1] = eB[i] + (line[i] === EMP ? 1 : 0); fB[i + 1] = fB[i] + (line[i] === FIL ? 1 : 0); }
    const W1 = L + 1;
    for (let i = 0; i <= L; i++) fwd[i] = (fB[i] === 0) ? 1 : 0;
    for (let j = 1; j <= k; j++) fwd[j * W1] = 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1], base = j * W1, prev = (j - 1) * W1;
      for (let i = 1; i <= L; i++) {
        let ok = 0;
        if (fwd[base + i - 1] === 1 && line[i - 1] !== FIL) ok = 1;
        else {
          const ss = i - len;
          if (ss >= 0 && eB[i] - eB[ss] === 0) {
            if (j === 1) ok = fwd[ss] === 1 ? 1 : 0;
            else if (ss >= 1 && line[ss - 1] !== FIL && fwd[prev + ss - 1] === 1) ok = 1;
          }
        }
        fwd[base + i] = ok;
      }
    }
    if (fwd[k * W1 + L] !== 1) return false;
    const W2 = L + 2;
    for (let i = 0; i <= L; i++) bwd[k * W2 + i] = (fB[L] - fB[i] === 0) ? 1 : 0;
    for (let j = 0; j < k; j++) bwd[j * W2 + L] = 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j], base = j * W2, next = (j + 1) * W2;
      for (let i = L - 1; i >= 0; i--) {
        let ok = 0;
        if (line[i] !== FIL && bwd[base + i + 1] === 1) ok = 1;
        else {
          const e = i + len;
          if (e <= L && eB[e] - eB[i] === 0) {
            if (j === k - 1) ok = bwd[k * W2 + e] === 1 ? 1 : 0;
            else if (e < L && line[e] !== FIL && bwd[next + e + 1] === 1) ok = 1;
          }
        }
        bwd[base + i] = ok;
      }
    }
    canE.fill(0, 0, L);
    for (let c = 0; c < L; c++) {
      if (line[c] === FIL) continue;
      for (let j = 0; j <= k; j++) if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) { canE[c] = 1; break; }
    }
    fMark.fill(0, 0, L + 1);
    for (let j = 0; j < k; j++) {
      const len = clue[j], base = j * W1;
      for (let ss = 0; ss + len <= L; ss++) {
        if (eB[ss + len] - eB[ss] !== 0) continue;
        let left;
        if (j === 0) left = fwd[ss] === 1;
        else left = (ss >= 1 && line[ss - 1] !== FIL && fwd[base + ss - 1] === 1);
        if (!left) continue;
        const e = ss + len;
        let right;
        if (j === k - 1) right = bwd[k * W2 + e] === 1;
        else right = (e < L && line[e] !== FIL && bwd[(j + 1) * W2 + e + 1] === 1);
        if (!right) continue;
        fMark[ss]++; fMark[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fMark[c];
      const f = run > 0, e = canE[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNK : (f ? FIL : EMP);
    }
    return true;
  }

  // Propagate grid in place; rDirty/cDirty seeded by caller (consumed).
  // Returns 'solved' | 'stuck' | 'contradiction'.
  propagate(grid, rDirty, cDirty) {
    const { W, H } = this;
    this.rDirty.set(rDirty); this.cDirty.set(cDirty);
    for (;;) {
      let more = false;
      for (let y = 0; y < H; y++) {
        if (!this.rDirty[y]) continue;
        this.rDirty[y] = 0;
        let unk = 0;
        for (let x = 0; x < W; x++) { const v = grid[y * W + x]; this.line[x] = v; if (v === UNK) unk++; }
        if (unk === 0) continue;
        this.work++;
        if (!this.solveLine(W, this.rows[y])) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (this.out[x] !== this.line[x]) { grid[y * W + x] = this.out[x]; this.cDirty[x] = 1; more = true; }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!this.cDirty[x]) continue;
        this.cDirty[x] = 0;
        let unk = 0;
        for (let y = 0; y < H; y++) { const v = grid[y * W + x]; this.line[y] = v; if (v === UNK) unk++; }
        if (unk === 0) continue;
        this.work++;
        if (!this.solveLine(H, this.cols[x])) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (this.out[y] !== this.line[y]) { grid[y * W + x] = this.out[y]; this.rDirty[y] = 1; more = true; }
        }
      }
      if (!more) break;
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNK) return 'stuck';
    return 'solved';
  }

  // Count placements of a line (values in this.line) against clue.
  // Returns { total, frac } with frac[c] the share of placements filling c.
  countLine(L, clue) {
    const k = clue.length, line = this.line;
    const eB = this.eB, fB = this.fB, cf = this.cf, cb = this.cb;
    for (let i = 0; i < L; i++) { eB[i + 1] = eB[i] + (line[i] === EMP ? 1 : 0); fB[i + 1] = fB[i] + (line[i] === FIL ? 1 : 0); }
    const W1 = L + 1;
    for (let i = 0; i <= L; i++) cf[i] = (fB[i] === 0) ? 1 : 0;
    for (let j = 1; j <= k; j++) cf[j * W1] = 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1], base = j * W1, prev = (j - 1) * W1;
      for (let i = 1; i <= L; i++) {
        let v = 0;
        if (cf[base + i - 1] !== 0 && line[i - 1] !== FIL) v = cf[base + i - 1];
        const ss = i - len;
        if (ss >= 0 && eB[i] - eB[ss] === 0) {
          if (j === 1) v += cf[ss];
          else if (ss >= 1 && line[ss - 1] !== FIL) v += cf[prev + ss - 1];
        }
        cf[base + i] = v;
      }
    }
    const total = cf[k * W1 + L];
    const W2 = L + 2;
    for (let i = 0; i <= L; i++) cb[k * W2 + i] = (fB[L] - fB[i] === 0) ? 1 : 0;
    for (let j = 0; j < k; j++) cb[j * W2 + L] = 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j], base = j * W2, next = (j + 1) * W2;
      for (let i = L - 1; i >= 0; i--) {
        let v = 0;
        if (line[i] !== FIL && cb[base + i + 1] !== 0) v = cb[base + i + 1];
        const e = i + len;
        if (e <= L && eB[e] - eB[i] === 0) {
          if (j === k - 1) v += cb[k * W2 + e];
          else if (e < L && line[e] !== FIL) v += cb[next + e + 1];
        }
        cb[base + i] = v;
      }
    }
    const frac = new Float64Array(L);
    if (total > 0) {
      for (let j = 0; j < k; j++) {
        const len = clue[j], base = j * W1;
        for (let ss = 0; ss + len <= L; ss++) {
          if (eB[ss + len] - eB[ss] !== 0) continue;
          let left;
          if (j === 0) left = cf[ss];
          else left = (ss >= 1 && line[ss - 1] !== FIL) ? cf[base + ss - 1] : 0;
          if (left === 0) continue;
          const e = ss + len;
          let right;
          if (j === k - 1) right = cb[k * W2 + e];
          else right = (e < L && line[e] !== FIL) ? cb[(j + 1) * W2 + e + 1] : 0;
          if (right === 0) continue;
          const w = left * right / total;
          for (let c = ss; c < e; c++) frac[c] += w;
        }
      }
    }
    return { total, frac };
  }

  // Branch cell: the line with fewest unknown cells; within it, the unknown
  // cell whose fill fraction (over that line's placements) is closest to 1/2.
  chooseBranch(grid) {
    const { W, H } = this;
    let bestIsRow = true, bestIdx = -1, bestUnk = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNK) n++;
      if (n > 0 && n < bestUnk) { bestUnk = n; bestIsRow = true; bestIdx = y; }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (let y = 0; y < H; y++) if (grid[y * W + x] === UNK) n++;
      if (n > 0 && n < bestUnk) { bestUnk = n; bestIsRow = false; bestIdx = x; }
    }
    if (bestIdx < 0) return null;
    let cell = -1, bestScore = Infinity, bestF = 0.5;
    if (bestIsRow) {
      const y = bestIdx;
      for (let x = 0; x < W; x++) this.line[x] = grid[y * W + x];
      const { frac } = this.countLine(W, this.rows[y]);
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNK) {
        const f = frac[x], sc = Math.abs(f - 0.5);
        if (sc < bestScore) { bestScore = sc; cell = y * W + x; bestF = f; }
      }
    } else {
      const x = bestIdx;
      for (let y = 0; y < H; y++) this.line[y] = grid[y * W + x];
      const { frac } = this.countLine(H, this.cols[x]);
      for (let y = 0; y < H; y++) if (grid[y * W + x] === UNK) {
        const f = frac[y], sc = Math.abs(f - 0.5);
        if (sc < bestScore) { bestScore = sc; cell = y * W + x; bestF = f; }
      }
    }
    return { cell, frac: bestF };
  }

  // Probing on grid (changed in place, must already be propagated):
  // trial each unknown cell both ways with propagation; a value that
  // contradicts is ruled out, cells both trials agree on are set.
  // Bounded by workBudget line solves. Returns 'solved' | 'stuck' | 'contradiction'.
  probe(grid, workBudget) {
    const { W, H } = this;
    const startWork = this.work;
    const rd = new Uint8Array(H), cd = new Uint8Array(W);
    for (let pass = 0; pass < 20; pass++) {
      let changed = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (this.work - startWork > workBudget) return 'stuck';
        if (grid[cell] !== UNK) continue;
        const y = (cell / W) | 0, x = cell % W;
        rd.fill(0); cd.fill(0); rd[y] = 1; cd[x] = 1;
        const g = grid.slice(); g[cell] = FIL;
        let st = this.propagate(g, rd, cd);
        if (st === 'solved') { grid.set(g); return 'solved'; }
        if (st === 'contradiction') {
          grid[cell] = EMP; rd.fill(0); cd.fill(0); rd[y] = 1; cd[x] = 1;
          const s2 = this.propagate(grid, rd, cd);
          if (s2 === 'solved') return 'solved';
          if (s2 === 'contradiction') return 'contradiction';
          changed = true; continue;
        }
        rd.fill(0); cd.fill(0); rd[y] = 1; cd[x] = 1;
        const h = grid.slice(); h[cell] = EMP;
        st = this.propagate(h, rd, cd);
        if (st === 'solved') { grid.set(h); return 'solved'; }
        if (st === 'contradiction') {
          grid[cell] = FIL; rd.fill(0); cd.fill(0); rd[y] = 1; cd[x] = 1;
          const s2 = this.propagate(grid, rd, cd);
          if (s2 === 'solved') return 'solved';
          if (s2 === 'contradiction') return 'contradiction';
          changed = true; continue;
        }
        let any = false;
        rd.fill(0); cd.fill(0);
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNK && g[i] !== UNK && g[i] === h[i]) { grid[i] = g[i]; rd[(i / W) | 0] = 1; cd[i % W] = 1; any = true; }
        }
        if (any) {
          const s2 = this.propagate(grid, rd, cd);
          if (s2 === 'solved') return 'solved';
          if (s2 === 'contradiction') return 'contradiction';
          changed = true;
        }
      }
      if (!changed) break;
    }
    return 'stuck';
  }

  // Solve one puzzle. Budgets are deterministic work/node counts.
  // Returns { grid, solved } where grid is the best (most determined) grid
  // found; unsolved grids keep unknown cells (written as empty).
  solve(nodeBudget, probeBudget, workBudget) {
    const W = this.W, H = this.H;
    const self = this;
    const grid0 = new Int8Array(W * H);
    const allR = new Uint8Array(H).fill(1), allC = new Uint8Array(W).fill(1);
    let st = self.propagate(grid0, allR, allC);
    if (st === 'solved') return { grid: grid0, solved: true };
    if (st === 'stuck' && probeBudget > 0) {
      const pr = self.probe(grid0, probeBudget);
      if (pr === 'solved') return { grid: grid0, solved: true };
      if (pr === 'contradiction') return { grid: grid0, solved: false };
    }
    const fallback = grid0.slice();
    let nodes = 0;
    const emptyR = new Uint8Array(H), emptyC = new Uint8Array(W);
    function visit(grid, rD, cD) {
      if (nodes >= nodeBudget || self.work > workBudget) return null;
      nodes++;
      const s2 = self.propagate(grid, rD, cD);
      if (s2 === 'contradiction') return null;
      if (s2 === 'solved') return grid;
      const br = self.chooseBranch(grid);
      if (!br) return null;
      const order = br.frac >= 0.5 ? [FIL, EMP] : [EMP, FIL];
      for (const v of order) {
        if (nodes >= nodeBudget || self.work > workBudget) return null;
        const g = grid.slice(); g[br.cell] = v;
        const rd = new Uint8Array(H), cd = new Uint8Array(W);
        rd[(br.cell / W) | 0] = 1; cd[br.cell % W] = 1;
        const s3 = visit(g, rd, cd);
        if (s3) return s3;
      }
      return null;
    }
    const sol = visit(grid0.slice(), emptyR, emptyC);
    if (sol) return { grid: sol, solved: true };
    return { grid: fallback, solved: false };
  }
}

function verify(p, grid) {
  const lineClue = (cells) => {
    const out = [];
    let run = 0;
    for (const c of cells) {
      if (c === FIL) run++;
      else if (run > 0) { out.push(run); run = 0; }
    }
    if (run > 0) out.push(run);
    return out;
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < p.height; y++) {
    if (!same(lineClue(grid.subarray(y * p.width, (y + 1) * p.width)), p.rows[y])) return false;
  }
  for (let x = 0; x < p.width; x++) {
    const col = [];
    for (let y = 0; y < p.height; y++) col.push(grid[y * p.width + x]);
    if (!same(lineClue(col), p.cols[x])) return false;
  }
  return true;
}

function gridText(p, grid) {
  const out = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FIL ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

function budgets(p) {
  const side = Math.max(p.width, p.height);
  if (side <= 30) return { nodes: 50000, probe: 200000, work: 400000 };
  if (side <= 50) return { nodes: 50000, probe: 150000, work: 400000 };
  return { nodes: 1000, probe: 0, work: 120000 };
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  let dir = join(I, id);
  try { if (!statSync(dir).isDirectory()) continue; } catch { continue; }
  const p = parsePuzzle(readFileSync(join(dir, 'puzzle.txt'), 'utf8'));
  const solver = new Solver(p);
  const b = budgets(p);
  const { grid, solved } = solver.solve(b.nodes, b.probe, b.work);
  if (solved && !verify(p, grid)) throw new Error('solver bug: claimed solution fails verification for ' + id);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(p, grid));
}
