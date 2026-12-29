// THROWAWAY PHASE 0 PROBE - synthetic data, not product code, not the engine.
// Question: how fast do 2/3/4-cycles grow, and do longer cycles serve more riders than pairs?
// Model: one interval, exclusive berths, riders want berth TYPES only (no bay/adjacency/blocks).
import os from 'node:os';
const T = ['LB', 'MB', 'UB', 'SL', 'SU'], BAY = [0, 1, 2, 0, 1, 2, 3, 4];
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function make(n, optIn, mode, seed) {
  const r = rng(seed), out = [];
  for (let b = 0; b < n; b++) {
    const have = BAY[b % 8]; if (r() > optIn) continue;
    const want = new Set();
    if (mode === 'balanced') { const k = r() < .5 ? 1 : 2; while (want.size < k) { const w = Math.floor(r() * 5); if (w !== have) want.add(w); } }
    else if (have === 0) { if (r() > .15) continue; want.add(r() < .6 ? 2 : 3); }          // few lower holders will move
    else { if (r() < .7) want.add(0); if (r() < .3 && have !== 3) want.add(3); if (r() < .2 && have !== 2) want.add(2); if (!want.size) want.add(0); }
    out.push({ have, want });
  }
  return out;
}
const adjOf = R => R.map((a, i) => R.flatMap((b, j) => i !== j && a.want.has(b.have) ? [j] : []));
function cycles(adj, CAP, keep) {
  const c = [0, 0, 0, 0, 0], list = []; let total = 0, trunc = false;
  const on = new Uint8Array(adj.length), path = [];
  const dfs = (s, u) => { for (const v of adj[u]) { if (total >= CAP) { trunc = true; return; }
    if (v === s) { if (path.length > 1) { c[path.length]++; total++; if (keep) list.push(path.slice()); } }
    else if (v > s && !on[v] && path.length < 4) { on[v] = 1; path.push(v); dfs(s, v); path.pop(); on[v] = 0; } } };
  for (let s = 0; s < adj.length && !trunc; s++) { path.length = 0; path.push(s); on[s] = 1; dfs(s, s); on[s] = 0; }
  return { c, total, trunc, list };
}
// Exact maximum pairwise matching (Edmonds blossom).
function maxPairs(adj) {
  const n = adj.length, S = adj.map(a => new Set(a)), g = adj.map((a, i) => a.filter(j => S[j].has(i)));
  const m = Array(n).fill(-1); let p, base, used, blossom;
  const lca = (a, b) => { const seen = Array(n).fill(false); for (;;) { a = base[a]; seen[a] = true; if (m[a] < 0) break; a = p[m[a]]; } for (;;) { b = base[b]; if (seen[b]) return b; b = p[m[b]]; } };
  const mark = (v, b, ch) => { while (base[v] !== b) { blossom[base[v]] = blossom[base[m[v]]] = true; p[v] = ch; ch = m[v]; v = p[m[v]]; } };
  const find = root => { used = Array(n).fill(false); p = Array(n).fill(-1); base = [...Array(n).keys()]; used[root] = true; const q = [root];
    for (let h = 0; h < q.length; h++) { const v = q[h]; for (const to of g[v]) { if (base[v] === base[to] || m[v] === to) continue;
      if (to === root || (m[to] >= 0 && p[m[to]] >= 0)) { const cb = lca(v, to); blossom = Array(n).fill(false); mark(v, cb, to); mark(to, cb, v);
        for (let i = 0; i < n; i++) if (blossom[base[i]]) { base[i] = cb; if (!used[i]) { used[i] = true; q.push(i); } } }
      else if (p[to] < 0) { p[to] = v; if (m[to] < 0) return to; used[m[to]] = true; q.push(m[to]); } } } return -1; };
  for (let i = 0; i < n; i++) if (m[i] < 0) { let v = find(i); while (v >= 0) { const pv = p[v], pp = m[pv]; m[v] = pv; m[pv] = v; v = pp; } }
  return m.filter(x => x >= 0).length;
}
// Optimum with cycles of ANY length = max circulation over berth types (riders of one have/want class are interchangeable).
function circulation(R) {
  const cls = new Map(); for (const r of R) { const k = r.have + ':' + [...r.want].sort(); cls.set(k, (cls.get(k) || 0) + 1); }
  const N = 5 + cls.size, E = []; const add = (u, v, cap, cost) => { E.push({ u, v, cap, cost, f: 0 }, { u: v, v: u, cap: 0, cost: -cost, f: 0 }); };
  let id = 5; for (const [k, n] of cls) { const [h, w] = k.split(':'); add(+h, id, n, -1); for (const x of w.split(',')) add(id, +x, n, 0); id++; }
  for (;;) { const d = Array(N).fill(0), pe = Array(N).fill(-1); let x = -1;
    for (let i = 0; i < N; i++) { x = -1; E.forEach((e, k) => { if (e.cap > 0 && d[e.u] + e.cost < d[e.v]) { d[e.v] = d[e.u] + e.cost; pe[e.v] = k; x = e.v; } }); }
    if (x < 0) break; for (let i = 0; i < N; i++) x = E[pe[x]].u;
    const cyc = []; for (let v = x; ;) { cyc.push(pe[v]); v = E[pe[v]].u; if (v === x) break; }
    const b = Math.min(...cyc.map(k => E[k].cap)); cyc.forEach(k => { E[k].cap -= b; E[k ^ 1].cap += b; }); }
  const flow = Array.from({ length: 5 }, () => Array(5).fill(0)); let served = 0;
  for (let k = 0; k < E.length; k += 2) if (E[k].u < 5) served += E[k ^ 1].cap;
  const from = {}; for (let k = 0; k < E.length; k += 2) if (E[k].u < 5) from[E[k].v] = E[k].u;
  for (let k = 0; k < E.length; k += 2) if (E[k].u >= 5) flow[from[E[k].u]][E[k].v] += E[k ^ 1].cap;
  // Peel simple type-cycles of length<=4 first; whatever remains needs length 5.
  const peel = max => { let got = true; while (got) { got = false; const path = []; const dfs = u => { path.push(u); for (let v = 0; v < 5; v++) if (flow[u][v] > 0) { if (v === path[0] && path.length > 1) { for (let i = 0; i < path.length; i++) flow[path[i]][path[(i + 1) % path.length]]--; return true; } if (!path.includes(v) && path.length < max && dfs(v)) return true; } path.pop(); return false; }; for (let s = 0; s < 5 && !got; s++) { path.length = 0; if (dfs(s)) got = true; } } };
  peel(4); const left = flow.flat().reduce((a, b) => a + b, 0);
  return { any: served, le4AtLeast: served - left };
}
function greedyShort(R, adj, CAP) { const { list, trunc } = cycles(adj, CAP, true); list.sort((a, b) => a.length - b.length); const u = new Set(); for (const c of list) if (!c.some(x => u.has(x))) c.forEach(x => u.add(x)); return { n: u.size, trunc }; }
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = a => (a.reduce((x, y) => x + y, 0) / a.length);
// Self-check against brute force on tiny cases: node cycle_growth.mjs --selftest
if (process.argv.includes('--selftest')) {
  const brute = (adj, L) => { const { list } = cycles(adj, 1e6, true); const C = list.filter(c => c.length <= L).map(c => [c.reduce((m, x) => m | 1 << x, 0), c.length]); let best = 0;
    const go = (i, used, n) => { best = Math.max(best, n); for (; i < C.length; i++) if (!(C[i][0] & used)) go(i + 1, used | C[i][0], n + C[i][1]); }; go(0, 0, 0); return best; };
  let n = 0, multi = 0; for (let s = 1; n < 1500; s++) { const R = make(12, .7, s % 2 ? 'balanced' : 'lowerSkewed', s).slice(0, 8); const adj = adjOf(R), z = circulation(R), b2 = brute(adj, 2), b4 = brute(adj, 4), b5 = cycles(adj, 1e6, true).total;
    if (b5 > 60) continue; n++; if (b4 > b2) multi++;
    if (maxPairs(adj) !== b2) throw new Error('pair matching differs from brute force, seed ' + s);
    if (z.le4AtLeast > b4 || b4 > z.any) throw new Error('circulation bounds do not bracket brute force, seed ' + s); }
  console.log(`selftest passed: ${n} random cases, ${multi} where 3/4-cycles beat pairs`); process.exit(0);
}
console.log(`node ${process.version} | ${os.cpus()[0].model.trim()} | synthetic preferences`);
console.log('mode,berths,optIn,seeds,riders,cycles2,cycles3,cycles4_median,enumTruncated,enumMs_p95,pairsExact,greedyShortFirst,le4_atLeast,anyLength,circulationMs_p95,seedsMultiwayBeatsPairs');
const CAP = 300000;
for (const mode of ['balanced', 'lowerSkewed']) for (const [n, o, seeds] of [[72, .1, 30], [72, .25, 30], [72, .5, 30], [72, 1, 30], [720, .1, 30], [720, .5, 5]]) {
  const A = { r: [], c2: [], c3: [], c4: [], t: 0, ms: [], p: [], g: [], l: [], a: [], cm: [], w: 0 };
  for (let s = 1; s <= seeds; s++) { const R = make(n, o, mode, 1000 + s), adj = adjOf(R);
    let t = performance.now(); const c = cycles(adj, CAP, false); A.ms.push(performance.now() - t); if (c.trunc) A.t++;
    A.r.push(R.length); A.c2.push(c.c[2]); A.c3.push(c.c[3]); A.c4.push(c.c[4]);
    const p = maxPairs(adj); t = performance.now(); const z = circulation(R); A.cm.push(performance.now() - t); A.p.push(p); A.l.push(z.le4AtLeast); A.a.push(z.any); if (z.le4AtLeast > p) A.w++;
    if (z.any < p) throw new Error('bound violated'); A.g.push(greedyShort(R, adj, CAP).n); }
  console.log([mode, n, o, seeds, mean(A.r).toFixed(1), q(A.c2, .5), q(A.c3, .5), q(A.c4, .5), `${A.t}/${seeds}`, q(A.ms, .95).toFixed(1), mean(A.p).toFixed(1), mean(A.g).toFixed(1), mean(A.l).toFixed(1), mean(A.a).toFixed(1), q(A.cm, .95).toFixed(1), `${A.w}/${seeds}`].join(','));
}
