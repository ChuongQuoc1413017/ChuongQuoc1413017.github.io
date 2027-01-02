/* Exact QAOA for Max-Cut at depth p = 1, 2, 3.
   The chance that an edge is cut depends only on its light cone: the nodes within
   distance p. Each edge is therefore simulated on its own small state vector. A node
   at distance r needs no mixer after layer p - r, so later gates on it are skipped.
   Loaded twice: as a page script, and as a Web Worker that does the computing. */
const QAOA = (() => {
  const neighbours = (n, edges) => {
    const adj = Array.from({ length: n }, () => []);
    for (const [i, j] of edges) { adj[i].push(j); adj[j].push(i); }
    return adj;
  };

  // Distance from edge [u, v] to every node within p steps
  function cone(adj, [u, v], p) {
    const dist = new Map([[u, 0], [v, 0]]);
    for (const a of dist.keys()) {
      if (dist.get(a) === p) continue;
      for (const b of adj[a]) if (!dist.has(b)) dist.set(b, dist.get(a) + 1);
    }
    return dist;
  }

  // Everything about one edge that does not depend on the angles
  function prepare(adj, edges, edge, p) {
    const dist = cone(adj, edge, p), nodes = [...dist.keys()], L = nodes.length;
    const at = new Map(nodes.map((v, q) => [v, q]));
    // Flipping every bit changes nothing, so a qubit that has no mixer can be fixed to 0
    const bits = dist.get(nodes[L - 1]) === p ? L - 1 : L, dim = 2 ** bits;
    const layers = [];
    for (let l = 1; l <= p; l++) {
      const live = v => dist.has(v) && dist.get(v) <= p - l;
      const cut = new Uint8Array(dim);
      for (const [i, j] of edges) {
        if (!live(i) && !live(j)) continue;
        const a = at.get(i), b = at.get(j);
        for (let z = 0; z < dim; z++) cut[z] += (z >> a ^ z >> b) & 1;
      }
      layers.push({ cut, mix: nodes.filter(live).length });   // nodes are sorted by distance
    }
    return { bits, dim, layers };
  }

  let re = new Float64Array(0), im = re;
  function run({ bits, dim, layers }, g, b) {
    if (re.length < dim) { re = new Float64Array(dim); im = new Float64Array(dim); }
    re.fill(2 ** (-bits / 2), 0, dim); im.fill(0, 0, dim);
    layers.forEach(({ cut, mix }, l) => {
      const c = [], s = [];
      for (let k = 0; k < 256; k++) { c.push(Math.cos(g[l] * k)); s.push(-Math.sin(g[l] * k)); }
      for (let z = 0; z < dim; z++) {
        const k = cut[z], x = re[z], y = im[z];
        re[z] = x * c[k] - y * s[k]; im[z] = x * s[k] + y * c[k];
      }
      const C = Math.cos(b[l]), S = Math.sin(b[l]);
      for (let q = 0; q < mix; q++) {
        const h = 1 << q;
        for (let t = 0; t < dim; t += 2 * h) for (let z = t; z < t + h; z++) {
          const w = z + h, x0 = re[z], y0 = im[z], x1 = re[w], y1 = im[w];
          re[z] = C * x0 + S * y1; im[z] = C * y0 - S * x1;
          re[w] = C * x1 + S * y0; im[w] = C * y1 - S * x0;
        }
      }
    });
    let pr = 0;                                               // the edge itself is qubits 0 and 1
    for (let z = 0; z < dim; z++) if ((z ^ z >> 1) & 1) pr += re[z] * re[z] + im[z] * im[z];
    return pr;
  }

  function solver(n, edges) {
    const adj = neighbours(n, edges), ready = {};
    return (g, b) => {
      const p = g.length;
      ready[p] ||= edges.map(e => prepare(adj, edges, e, p));
      return ready[p].map(x => run(x, g, b));
    };
  }

  // Cost of simulating every edge at depth 3, or Infinity as soon as it passes the limit
  function work(adj, edges, limit) {
    const mark = new Int32Array(adj.length).fill(-1), list = new Int32Array(adj.length);
    let total = 0;
    for (let k = 0; k < edges.length; k++) {
      let from = 0, size = 2;
      list[0] = edges[k][0]; list[1] = edges[k][1]; mark[list[0]] = mark[list[1]] = k;
      for (let d = 0; d < 3; d++) for (const end = size; from < end; from++)
        for (const b of adj[list[from]]) if (mark[b] !== k) { mark[b] = k; list[size++] = b; }
      total += 2 ** size;
      if (total > limit) return Infinity;
    }
    return total;
  }

  // Random connected graph scattered inside an ellipse, linking nearby nodes, kept only if depth 3 is quick to simulate
  function randomGraph(n, m) {
    for (let tries = 0; ; tries++) {
      const pts = [];
      let gap = 1.15 / Math.sqrt(n);
      while (pts.length < n) {
        let ok = false;
        for (let k = 0; k < 60 && !ok; k++) {
          const x = Math.random() * 1.3, y = Math.random();
          if (((x - 0.65) / 0.65) ** 2 + ((y - 0.5) / 0.5) ** 2 > 1) continue;
          if (pts.every(q => (q.x - x) ** 2 + (q.y - y) ** 2 > gap * gap)) { pts.push({ x, y }); ok = true; }
        }
        if (!ok) gap *= 0.96;
      }
      const pairs = [];
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
        pairs.push([i, j, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)]);
      pairs.sort((a, b) => a[2] - b[2]);
      const root = pts.map((_, i) => i), find = i => root[i] === i ? i : find(root[i]);
      const deg = new Array(n).fill(0), edges = [], rest = [];
      const add = (i, j) => { edges.push([i, j]); deg[i]++; deg[j]++; };
      for (const [i, j] of pairs) {                           // first connect every node
        if (find(i) !== find(j)) { root[find(i)] = find(j); add(i, j); } else rest.push([i, j]);
      }
      for (const [i, j] of rest) if (edges.length < m && deg[i] < 4 && deg[j] < 4) add(i, j);
      const adj = neighbours(n, edges);
      if (edges.length === m && work(adj, edges, 3e6 * (1 + tries / 100)) < Infinity) return { pts, edges, adj };
    }
  }

  // One step of time: a random edge disappears and another appears between two nearby nodes.
  // allowed(i, j) can refuse a new edge. The graph stays connected, keeps its number of edges, and stays quick to simulate at depth 3.
  function evolve({ pts, edges, adj }, allowed = () => true) {
    const n = pts.length, any = m => Math.floor(Math.random() * m);
    const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const clear = (i, j, skip) => {                           // crosses no edge and passes close to no other node
      const a = pts[i], b = pts[j], d2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      return edges.every(([u, v], e) => e === skip || u === i || u === j || v === i || v === j
          || side(a, b, pts[u]) * side(a, b, pts[v]) > 0 || side(pts[u], pts[v], a) * side(pts[u], pts[v], b) > 0)
        && pts.every((q, k) => {
          if (k === i || k === j) return true;
          const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / d2));
          return Math.hypot(q.x - a.x - t * (b.x - a.x), q.y - a.y - t * (b.y - a.y)) > 0.035;
        });
    };
    const limit = Math.max(3.5e6, work(adj, edges, Infinity));          // a costly graph may still change, but not get costlier
    for (let tries = 0; tries < 3000; tries++) {
      const k = any(edges.length), i = any(n), j = any(n), [u, v] = edges[k];
      const deg = x => adj[x].length - (x === u || x === v);
      if (i === j || adj[i].includes(j) || deg(i) > 3 || deg(j) > 3) continue;
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) > 0.34 || !clear(i, j, k) || !allowed(i, j)) continue;
      const next = edges.map((e, x) => x === k ? [i, j] : e), near = neighbours(n, next);
      if (cone(near, next[0], n).size < n) continue;
      if (work(near, next, limit) === Infinity) continue;
      return { graph: { pts, edges: next, adj: near }, k, gone: [u, v] };
    }
    return null;
  }

  // Nelder-Mead search for the largest f(x).c, from the better of the given points. f returns { x, c }, with x kept in [0, max].
  async function maximise(f, points, max, rounds) {
    const tried = [];
    for (const x of points) tried.push(await f(x));
    const from = tried.reduce((a, b) => b.c > a.c ? b : a), n = max.length, S = [from];
    // One extra point along every angle, so that the search can move in all directions
    for (let i = 0; i < n; i++) S.push(await f(from.x.map((v, j) => j !== i ? v : v + 0.08 > max[j] ? v - 0.08 : v + 0.08)));
    for (let it = 0; it < rounds; it++) {
      S.sort((a, b) => b.c - a.c);
      if (S[0].c - S[n].c < 1e-4) break;
      const mid = max.map((_, j) => S.slice(0, n).reduce((s, q) => s + q.x[j], 0) / n);
      const go = t => f(mid.map((m, j) => m + t * (m - S[n].x[j])));
      const r = await go(1);
      if (r.c > S[0].c) { const e = await go(2); S[n] = e.c > r.c ? e : r; }
      else if (r.c > S[n - 1].c) S[n] = r;
      else {
        const k = await go(r.c > S[n].c ? 0.5 : -0.5);
        if (k.c > Math.max(r.c, S[n].c)) S[n] = k;
        else for (let i = 1; i <= n; i++) S[i] = await f(S[i].x.map((v, j) => (v + S[0].x[j]) / 2));
      }
    }
    return S.sort((a, b) => b.c - a.c)[0];
  }
  return { cone, solver, randomGraph, evolve, maximise };
})();

if (typeof WorkerGlobalScope !== 'undefined') {
  let solve;
  onmessage = ({ data }) => {
    if (data.edges) solve = QAOA.solver(data.n, data.edges);
    else postMessage({ id: data.id, probs: solve(data.g, data.b) });
  };
}
if (typeof module !== 'undefined') module.exports = QAOA;
