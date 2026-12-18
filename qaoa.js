/* QAOA for Max-Cut at depth p = 1, 2, 3.
   The chance that an edge is cut depends only on its light cone: the nodes within
   distance p. Each edge is therefore simulated on its own small state vector. A node
   at distance r needs no mixer after layer p - r, so later gates on it are skipped.
   Small cones are simulated exactly. In larger ones only the nearest nodes stay quantum,
   and the others become random classical bits, averaged over a fixed set of samples.
   That is unbiased for nodes at distance p; for closer nodes it is an approximation,
   where the bit flips with probability sin^2(beta) at each mixer.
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

  const EXACT = 16, KEEP = { 2: 14, 3: 14 }, SAMPLES = { 2: 64, 3: 12 };

  // Everything about one edge that does not depend on the angles
  function prepare(adj, edges, edge, p, opt) {
    const dist = cone(adj, edge, p);
    let nodes = [...dist.keys()];
    const exact = nodes.length <= EXACT;
    if (!exact) {
      const inward = v => adj[v].filter(w => dist.get(w) < dist.get(v)).length;
      nodes = nodes.filter(v => dist.get(v) < p)
        .sort((a, b) => dist.get(a) - dist.get(b) || inward(b) - inward(a)).slice(0, opt.keep[p]);
    }
    const bits = nodes.length, dim = 2 ** bits, at = new Map(nodes.map((v, q) => [v, q]));
    const rest = [...dist.keys()].filter(v => !at.has(v)), samples = exact ? 1 : opt.samples[p];
    const layers = [];
    for (let l = 1; l <= p; l++) {
      const live = v => dist.has(v) && dist.get(v) <= p - l;
      const cut = new Uint8Array(dim), links = [];
      for (const [i, j] of edges) {
        if (!live(i) && !live(j)) continue;
        const a = at.get(i), b = at.get(j);
        if (a !== undefined && b !== undefined) for (let z = 0; z < dim; z++) cut[z] += (z >> a ^ z >> b) & 1;
        else if (a !== undefined) links.push([a, rest.indexOf(j)]);
        else if (b !== undefined) links.push([b, rest.indexOf(i)]);
      }
      layers.push({ cut, links, mix: nodes.filter(live).length });   // nodes are sorted by distance
    }
    let seed = edge[0] * 977 + edge[1] + 1;                   // fixed samples keep the sliders smooth
    const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((seed ^ seed >>> 13) >>> 0) / 2 ** 32; };
    const draws = Float32Array.from({ length: samples * rest.length * p }, rnd);
    return { bits, dim, layers, rest: rest.length, samples, draws };
  }

  let re = new Float64Array(0), im = re, field = new Int8Array(0);
  function run({ bits, dim, layers, rest, samples, draws }, g, b) {
    if (re.length < dim) { re = new Float64Array(dim); im = new Float64Array(dim); field = new Int8Array(dim); }
    const tables = g.map(x => {
      const c = new Float64Array(512), s = new Float64Array(512);
      for (let k = 0; k < 512; k++) { c[k] = Math.cos(x * (k - 128)); s[k] = -Math.sin(x * (k - 128)); }
      return [c, s];
    });
    let pr = 0, d = 0;
    const bit = new Uint8Array(rest), pull = new Int8Array(bits);
    for (let n = 0; n < samples; n++) {
      re.fill(2 ** (-bits / 2), 0, dim); im.fill(0, 0, dim);
      layers.forEach(({ cut, links, mix }, l) => {
        const flip = l ? Math.sin(b[l - 1]) ** 2 : 0.5;
        for (let w = 0; w < rest; w++) if (draws[d++] < flip) bit[w] ^= 1;
        pull.fill(0);
        for (const [q, w] of links) pull[q] += bit[w] ? -1 : 1;
        field[0] = 0;
        for (let q = 0; q < bits; q++) for (let z = 0, h = 1 << q; z < h; z++) field[z + h] = field[z] + pull[q];
        const [c, s] = tables[l];
        for (let z = 0; z < dim; z++) {
          const k = cut[z] + field[z] + 128, x = re[z], y = im[z];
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
      for (let z = 0; z < dim; z++) if ((z ^ z >> 1) & 1) pr += re[z] * re[z] + im[z] * im[z];  // the edge is qubits 0 and 1
    }
    return pr / samples;
  }

  // With several workers, worker number `part` of `parts` handles every parts-th edge
  function solver(n, edges, part = 0, parts = 1, opt = { keep: KEEP, samples: SAMPLES }) {
    const adj = neighbours(n, edges), ready = {};
    return (g, b) => {
      const p = g.length;
      ready[p] ||= edges.filter((_, k) => k % parts === part).map(e => prepare(adj, edges, e, p, opt));
      return ready[p].map(x => run(x, g, b));
    };
  }

  // Random connected graph that links nearby points
  function randomGraph(n, m) {
    for (;;) {
      const pts = []; let gap = 1.2 / Math.sqrt(n);
      while (pts.length < n) {
        let ok = false;
        for (let k = 0; k < 60 && !ok; k++) {
          const x = Math.random() * 1.3, y = Math.random();
          if (pts.every(q => Math.hypot(q.x - x, q.y - y) > gap)) { pts.push({ x, y }); ok = true; }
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
      for (const [i, j] of pairs) {                           // spanning tree first
        if (find(i) !== find(j)) { root[find(i)] = find(j); add(i, j); } else rest.push([i, j]);
      }
      for (const [i, j] of rest) if (edges.length < m && deg[i] < 8 && deg[j] < 8) add(i, j);
      if (edges.length === m) return { pts, edges, adj: neighbours(n, edges) };
    }
  }
  return { cone, solver, randomGraph };
})();

if (typeof WorkerGlobalScope !== 'undefined') {
  let solve;
  onmessage = ({ data }) => {
    if (data.edges) solve = QAOA.solver(data.n, data.edges, data.part, data.parts);
    else postMessage({ id: data.id, probs: solve(data.g, data.b) });
  };
}
if (typeof module !== 'undefined') module.exports = QAOA;
