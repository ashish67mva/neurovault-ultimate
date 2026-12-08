// node tests/labs.test.js : unit tests for frontend/labs-core.js
const assert = require('assert'), L = require('../frontend/labs-core.js');
const CO = 40, RO = 24, id = (x, y) => y * CO + x;
function randomGrid(seed, density = .25) { const r = L.mulberry32(seed), W = new Uint8Array(CO * RO); for (let i = 0; i < W.length; i++) W[i] = r() < density ? 1 : 0; W[id(1, 1)] = W[id(CO - 2, RO - 2)] = 0; return W; }
const S = id(1, 1), E = id(CO - 2, RO - 2);
let n = 0; const ok = (name, f) => { f(); n++; console.log('  ✓', name); };

ok('heap pops in (f,h) order', () => { const h = new L.Heap(); [5, 1, 4, 2, 3].forEach(v => h.push(v, 0, v)); assert.deepStrictEqual([0, 1, 2, 3, 4].map(() => h.pop()[2]), [1, 2, 3, 4, 5]); });

ok('A* cost equals Dijkstra cost and explores fewer nodes (30 random grids, 4- and 8-connected)', () => {
  let fewer = 0, tested = 0;
  for (let seed = 1; seed <= 30; seed++) for (const diag of [false, true]) {
    const W = randomGrid(seed), d = new L.Search(W, CO, RO, S, E, { alg: 'dijkstra', diag }).run(), a = new L.Search(W, CO, RO, S, E, { alg: 'astar', diag }).run();
    assert.strictEqual(d.found, a.found); if (!d.found) continue; tested++;
    assert.ok(Math.abs(d.cost_ - a.cost_) < 1e-3, `seed ${seed} diag ${diag}: ${d.cost_} vs ${a.cost_}`);
    if (a.expanded <= d.expanded) fewer++;
  }
  assert.ok(tested > 30 && fewer === tested, `A* explored more than Dijkstra somewhere (${fewer}/${tested})`);
});

ok('weighted A* cost is within w x optimal, and greedy always finds a path when one exists', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const W = randomGrid(seed), opt = new L.Search(W, CO, RO, S, E, { alg: 'astar', diag: true }).run(),
      wa = new L.Search(W, CO, RO, S, E, { alg: 'wastar', w: 3, diag: true }).run(), gr = new L.Search(W, CO, RO, S, E, { alg: 'greedy', diag: true }).run();
    assert.strictEqual(opt.found, gr.found); if (opt.found) assert.ok(wa.cost_ <= 3 * opt.cost_ + 1e-3 && wa.cost_ >= opt.cost_ - 1e-3);
  }
});

ok('no-path is detected', () => { const W = new Uint8Array(CO * RO); for (let y = 0; y < RO; y++) W[id(20, y)] = 1; const s = new L.Search(W, CO, RO, S, E, {}).run(); assert.ok(s.done && !s.found); });

ok('terrain cost steers the path around mud', () => {
  const W = new Uint8Array(CO * RO), cost = new Float32Array(CO * RO).fill(1);
  for (let y = 0; y < RO - 4; y++) for (let x = 17; x <= 22; x++) cost[id(x, y)] = 9;   // 6-wide mud band with a gap at the bottom
  const a = new L.Search(W, CO, RO, id(2, 2), id(37, 2), { alg: 'astar', cost }).run();
  assert.ok(a.found && a.path.some(c => c / CO >> 0 >= RO - 4), 'path should detour through the gap');
});

ok('Theta* paths are never longer than A* (Euclidean) and every segment has line of sight', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const W = randomGrid(seed, .2), a = new L.Search(W, CO, RO, S, E, { alg: 'astar', diag: true }).run(), t = new L.Search(W, CO, RO, S, E, { alg: 'theta', diag: true }).run();
    if (!a.found) continue; assert.ok(t.found);
    assert.ok(L.pathLength(t.path, CO) <= L.pathLength(a.path, CO) + 1e-3, `seed ${seed}`);
    for (let i = 1; i < t.path.length; i++) assert.ok(L.los(W, CO, t.path[i - 1], t.path[i]), `LOS broken seed ${seed}`);
  }
});

ok('smoothing keeps endpoints, never lengthens the path and keeps line of sight', () => {
  const W = randomGrid(7, .2), a = new L.Search(W, CO, RO, S, E, { alg: 'astar', diag: false }).run(), p = L.smooth(a.path, W, CO);
  assert.strictEqual(p[0], S); assert.strictEqual(p[p.length - 1], E); assert.ok(L.pathLength(p, CO) <= L.pathLength(a.path, CO) + 1e-3);
  for (let i = 1; i < p.length; i++) assert.ok(L.los(W, CO, p[i - 1], p[i]));
});

ok('generated mazes are always solvable corner to corner', () => {
  for (let seed = 1; seed <= 25; seed++) { const W = L.maze(CO, RO, L.mulberry32(seed)), g = id(CO - 3, RO - 3); assert.ok(!W[S] && !W[g]); assert.ok(new L.Search(W, CO, RO, S, g, {}).run().found, 'maze ' + seed); }
});

/* ---------- Kalman ---------- */
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2831853 * r());
function track(order, truth, sigma, q, o = {}) {
  const r = L.mulberry32(o.seed || 5), kf = new L.KF1D(order, truth(0)); let se = 0, sr = 0, N = 0;
  for (let t = 1; t <= 400; t++) {
    const x = truth(t); let z = x + gauss(r) * sigma; if (o.drop && r() < o.drop) z = null; if (o.out && r() < o.out) z = x + 300;
    kf.predict(q); kf.update(z, sigma * sigma, o.gate || 0);
    if (t > 40) { se += (kf.x[0] - x) ** 2; if (z !== null) sr += (z - x) ** 2; N++; }
  }
  return { kf, rmse: Math.sqrt(se / N), raw: Math.sqrt(sr / N) };
}
ok('Kalman beats raw sensor on a constant-velocity target by > 40 %', () => { const a = track(2, t => 3 * t, 20, .01); assert.ok(a.rmse < a.raw * .6, `${a.rmse} vs ${a.raw}`); });
ok('constant-acceleration model beats constant-velocity on an accelerating target', () => {
  const f = t => .05 * t * t, cv = track(2, f, 10, .01), ca = track(3, f, 10, .0005); assert.ok(ca.rmse < cv.rmse, `${ca.rmse} vs ${cv.rmse}`);
});
ok('filter coasts through 30 % dropouts and stays accurate', () => { const a = track(2, t => 2 * t, 15, .01, { drop: .3 }); assert.ok(a.rmse < 15, a.rmse); });
ok('chi-square gating rejects gross outliers', () => {
  const gated = track(2, t => 2 * t, 10, .01, { out: .05, gate: 9 }), open = track(2, t => 2 * t, 10, .01, { out: .05 });
  assert.ok(gated.kf.rejected > 5 && gated.rmse < open.rmse * .5, `${gated.rmse} vs ${open.rmse}`);
});
ok('covariance stays symmetric and positive', () => { const k = track(3, t => t, 10, .01).kf; assert.ok(k.P[0][0] > 0 && Math.abs(k.P[0][1] - k.P[1][0]) < 1e-6 && k.sigma < 10); });
console.log(`ALL LAB TESTS PASSED (${n})`);
