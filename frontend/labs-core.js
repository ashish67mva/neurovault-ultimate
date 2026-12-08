/* NeuroVault labs core: pure algorithms shared by pathfinding.html and kalman.html, and unit-tested in Node.
   Path planning: binary-heap A* family (A*, Dijkstra, greedy, weighted A*, Theta*) with terrain costs.
   Tracking: per-axis Kalman filter (constant velocity or constant acceleration) with dropout handling and chi-square gating. */
(function (root) {
  const mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* ---------- binary min-heap on (f, h) ---------- */
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    less(i, j) { const x = this.a[i], y = this.a[j]; return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]); }
    push(f, h, n) {
      const a = this.a; a.push([f, h, n]); let i = a.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; [a[i], a[p]] = [a[p], a[i]]; i = p; }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && this.less(l, m)) m = l; if (r < a.length && this.less(r, m)) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } }
      return top;
    }
  }

  /* ---------- grid search ---------- */
  const HEUR = {
    manhattan: (dx, dy) => dx + dy,
    euclid: (dx, dy) => Math.hypot(dx, dy),
    octile: (dx, dy) => Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
  };
  /* line of sight on a grid (supercover walk); walls = W[i] != 0 */
  function los(W, CO, a, b) {
    let x0 = a % CO, y0 = a / CO | 0; const x1 = b % CO, y1 = b / CO | 0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, n = dx + dy;
    for (; ;) {
      if (W[y0 * CO + x0]) return false;
      if (x0 === x1 && y0 === y1) return true;
      const e2 = 2 * err;
      if (e2 === 0 && dx === dy) { if (W[y0 * CO + x0 + sx] && W[(y0 + sy) * CO + x0]) return false; }
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
      if (n-- < 0) return false;
    }
  }
  class Search {
    /* o: {alg:'astar'|'dijkstra'|'greedy'|'wastar'|'theta', diag, heur, w, cost (Float32Array terrain multiplier >=1)} */
    constructor(W, CO, RO, s, e, o = {}) {
      this.W = W; this.CO = CO; this.RO = RO; this.s = s; this.e = e;
      this.alg = o.alg || 'astar'; this.diag = !!o.diag; this.w = this.alg === 'wastar' ? (o.w || 2) : 1;
      this.heur = HEUR[o.heur || (this.diag ? 'octile' : 'manhattan')]; this.cost = o.cost || null;
      const N = CO * RO; this.g = new Float32Array(N).fill(Infinity); this.par = new Int32Array(N).fill(-1); this.closed = new Uint8Array(N);
      this.open = new Heap(); this.expanded = 0; this.done = false; this.found = false; this.path = []; this.order = [];
      this.g[s] = 0; this.open.push(this.f(s), 0, s);
    }
    h(i) { return this.heur(Math.abs(i % this.CO - this.e % this.CO), Math.abs((i / this.CO | 0) - (this.e / this.CO | 0))); }
    f(i) { if (this.alg === 'dijkstra') return this.g[i]; if (this.alg === 'greedy') return this.h(i); return this.g[i] + this.w * this.h(i); }
    step() {
      if (this.done) return false;
      let cur = -1;
      while (this.open.size) { const [, , n] = this.open.pop(); if (!this.closed[n]) { cur = n; break; } }
      if (cur < 0) { this.done = true; return false; }
      this.closed[cur] = 1; this.expanded++; this.order.push(cur);
      if (cur === this.e) { this.done = this.found = true; for (let i = cur; i >= 0; i = this.par[i]) this.path.push(i); this.path.reverse(); return false; }
      const { CO, RO, W } = this, cx = cur % CO, cy = cur / CO | 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue; if (!this.diag && dx && dy) continue;
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= CO || ny >= RO) continue;
        const n = ny * CO + nx; if (W[n] || this.closed[n]) continue;
        if (dx && dy && (W[cy * CO + cx + dx] || W[(cy + dy) * CO + cx])) continue;      // no corner cutting
        let ng = this.g[cur] + (dx && dy ? Math.SQRT2 : 1) * (this.cost ? this.cost[n] : 1), par = cur;
        if (this.alg === 'theta' && this.par[cur] >= 0 && los(W, CO, this.par[cur], n)) {
          const p = this.par[cur], d = Math.hypot(n % CO - p % CO, (n / CO | 0) - (p / CO | 0)), tg = this.g[p] + d * (this.cost ? this.cost[n] : 1);
          if (tg < ng) { ng = tg; par = p; }
        }
        if (ng < this.g[n]) { this.g[n] = ng; this.par[n] = par; this.open.push(this.f(n), this.h(n), n); }
      }
      return true;
    }
    run(limit = 1e7) { while (limit-- > 0 && this.step()); return this; }
    get cost_() { return this.found ? this.g[this.e] : Infinity; }
  }
  const pathLength = (p, CO) => p.reduce((s, c, i) => i ? s + Math.hypot(c % CO - p[i - 1] % CO, (c / CO | 0) - (p[i - 1] / CO | 0)) : 0, 0);
  /* greedy string-pulling: drop waypoints while line of sight holds */
  function smooth(path, W, CO) {
    if (path.length < 3) return path.slice();
    const out = [path[0]]; let a = 0;
    for (let b = 2; b < path.length; b++) if (!los(W, CO, path[a], path[b])) { out.push(path[b - 1]); a = b - 1; }
    out.push(path[path.length - 1]); return out;
  }
  /* recursive-backtracker maze on odd coordinates; always connected */
  function maze(CO, RO, rng = Math.random) {
    const W = new Uint8Array(CO * RO).fill(1), id = (x, y) => y * CO + x, st = [[1, 1]]; W[id(1, 1)] = 0;
    while (st.length) {
      const [x, y] = st[st.length - 1], nb = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => [x + a, y + b, a / 2, b / 2]).filter(([a, b]) => a > 0 && b > 0 && a < CO - 1 && b < RO - 1 && W[id(a, b)]);
      if (!nb.length) { st.pop(); continue; }
      const [nx, ny, hx, hy] = nb[Math.floor(rng() * nb.length)]; W[id(x + hx, y + hy)] = 0; W[id(nx, ny)] = 0; st.push([nx, ny]);
    }
    for (let i = 0; i < CO * RO * .04; i++) { const x = 1 + Math.floor(rng() * (CO - 2)), y = 1 + Math.floor(rng() * (RO - 2)); W[id(x, y)] = 0; }   // a few loops so algorithms differ
    return W;
  }

  /* ---------- Kalman filter, one axis, order 2 (p,v) or 3 (p,v,a) ---------- */
  const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const tr = A => A[0].map((_, j) => A.map(r => r[j]));
  class KF1D {
    constructor(order = 2, p0 = 0) {
      this.n = order; this.x = new Array(order).fill(0); this.x[0] = p0;
      this.P = Array.from({ length: order }, (_, i) => Array.from({ length: order }, (_, j) => i === j ? (i === 0 ? 100 : 1e3) : 0));
      this.nis = 0; this.rejected = 0; this.updates = 0;
    }
    F() { return this.n === 2 ? [[1, 1], [0, 1]] : [[1, 1, .5], [0, 1, 1], [0, 0, 1]]; }
    Q(q) {   // continuous white-noise acceleration (n=2) / jerk (n=3), dt = 1
      return this.n === 2 ? [[q / 4, q / 2], [q / 2, q]] : [[q / 20, q / 8, q / 6], [q / 8, q / 3, q / 2], [q / 6, q / 2, q]];
    }
    predict(q) {
      const F = this.F(), Q = this.Q(q);
      this.x = F.map(r => r.reduce((s, v, k) => s + v * this.x[k], 0));
      const FP = mm(F, this.P), FPFt = mm(FP, tr(F)); this.P = FPFt.map((r, i) => r.map((v, j) => v + Q[i][j]));
      return this.x[0];
    }
    /* z: measurement or null (dropout); R: variance; gate: chi-square 1-dof threshold (0 = off) */
    update(z, R, gate = 0) {
      if (z === null) return false;
      const y = z - this.x[0], S = this.P[0][0] + R; this.nis = y * y / S;
      if (gate && this.nis > gate) { this.rejected++; return false; }
      const K = this.P.map(r => r[0] / S); this.x = this.x.map((v, i) => v + K[i] * y);
      this.P = this.P.map((r, i) => r.map((v, j) => v - K[i] * this.P[0][j])); this.updates++; return true;
    }
    get sigma() { return Math.sqrt(Math.max(0, this.P[0][0])); }
  }
  /* trivial baselines for comparison */
  class MovingAverage { constructor(n = 8) { this.n = n; this.b = []; } push(v) { this.b.push(v); if (this.b.length > this.n) this.b.shift(); return this.b.reduce((a, c) => a + c, 0) / this.b.length; } }

  const api = { mulberry32, Heap, Search, los, smooth, pathLength, maze, KF1D, MovingAverage, HEUR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NVLabs = api;
})(typeof window !== 'undefined' ? window : globalThis);
