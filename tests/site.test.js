// Run with: node --test tests/*.test.js   (needs only Node.js)
const test = require('node:test'), assert = require('node:assert');
const { readFileSync } = require('node:fs'), { join } = require('node:path');
const QAOA = require('../qaoa.js');
const read = f => readFileSync(join(__dirname, '..', f), 'utf8');
const html = read('index.html'), MAX = { g: 1.57, b: 0.78 };
const sum = a => a.reduce((s, x) => s + x, 0), any = m => Math.floor(Math.random() * m);

// Independent check: the whole state vector, without light cones
function full(n, edges, g, b) {
  const D = 1 << n;
  let re = new Float64Array(D).fill(1 / Math.sqrt(D)), im = new Float64Array(D);
  g.forEach((gamma, l) => {
    for (let z = 0; z < D; z++) {
      const a = -gamma * edges.filter(([i, j]) => (z >> i ^ z >> j) & 1).length, x = re[z], y = im[z];
      re[z] = x * Math.cos(a) - y * Math.sin(a); im[z] = x * Math.sin(a) + y * Math.cos(a);
    }
    const C = Math.cos(b[l]), S = Math.sin(b[l]);
    for (let q = 0; q < n; q++) {
      const r = re.map((v, z) => C * v + S * im[z ^ 1 << q]), m = im.map((v, z) => C * v - S * re[z ^ 1 << q]);
      re = r; im = m;
    }
  });
  assert.ok(Math.abs(sum(re.map((v, z) => v * v + im[z] * im[z])) - 1) < 1e-10, 'the state stays normalised');
  return edges.map(([i, j]) => re.reduce((s, v, z) => s + ((z >> i ^ z >> j) & 1) * (v * v + im[z] * im[z]), 0));
}

test('cut probabilities match a full simulation at depths 1 to 3', () => {
  for (let t = 0; t < 24; t++) {
    const n = 2 + t % 8, edges = [];
    for (let i = 1; i < n; i++) edges.push([any(i), i]);
    for (let k = 0; k < n; k++) {
      const i = any(n), j = any(n);
      if (i !== j && !edges.some(e => e.includes(i) && e.includes(j))) edges.push([i, j]);
    }
    for (const p of [1, 2, 3]) {
      const g = Array.from({ length: p }, () => Math.random() * MAX.g), b = Array.from({ length: p }, () => Math.random() * MAX.b);
      const exact = full(n, edges, g, b);
      QAOA.solver(n, edges)(g, b).forEach((v, k) => assert.ok(Math.abs(v - exact[k]) < 1e-10));
    }
  }
});

test('graphs keep 36 nodes and 52 different edges, and stay connected, as they evolve', () => {
  const check = ({ edges, adj }) => {
    assert.equal(new Set(edges.map(e => [...e].sort((a, b) => a - b).join())).size, 52);
    assert.ok(edges.length === 52 && edges.every(([i, j]) => i !== j));
    assert.equal(QAOA.cone(adj, edges[0], 36).size, 36);
  };
  for (let t = 0; t < 10; t++) {
    let graph = QAOA.randomGraph(36, 52); check(graph);
    for (let k = 0; k < 40; k++) { const r = QAOA.evolve(graph); if (r) { graph = r.graph; check(graph); } }
  }
});

// "Find best angles" once left the last mixer angle where it was when started from the default angles
test('the search reaches the best angles found by a fine grid at depth 1', async () => {
  const start = [0.62, 0.39], max = [MAX.g, MAX.b];
  for (let t = 0; t < 5; t++) {
    const solve = QAOA.solver(36, QAOA.randomGraph(36, 52).edges);
    const f = async x => { const y = x.map((v, i) => Math.max(0, Math.min(max[i], v))); return { x: y, c: sum(solve([y[0]], [y[1]])) }; };
    let grid = 0;
    for (let g = 0; g <= MAX.g; g += 0.02) for (let b = 0; b <= MAX.b; b += 0.02) grid = Math.max(grid, sum(solve([g], [b])));
    for (const from of [start, [0, 0], max]) {
      const best = await QAOA.maximise(f, [from, start], max, 60);
      assert.ok(best.c > grid - 0.005, `${best.c} is below ${grid}`);
      assert.notEqual(best.x[1], start[1]);
    }
  }
});

test('links inside the page lead somewhere, and no id is used twice', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), id);
  const STARS = new Function(read('stars.js') + '; return STARS;')();
  for (const s of STARS) assert.ok(ids.includes(s.to) && s.facts.length, s.to);
});

test('every citation on the page is in publications.bib', () => {
  const bib = read('publications.bib').replace(/\r/g, '');
  const cites = [...html.matchAll(/<pre>([^]*?)<\/pre>/g)].map(m => m[1].replace(/&amp;/g, '&').trim());
  assert.equal(cites.length, bib.match(/^@/gm).length);
  for (const c of cites) assert.ok(bib.includes(c), c.split('\n')[0]);
});

test('every style and script link has the same version', () => {
  const v = [...(html + read('404.html')).matchAll(/ (?:href|src)="\/?(?:style\.css|\w+\.js)(\?v=\d+)?"/g)].map(m => m[1]);
  assert.ok(v[0]); assert.equal(new Set(v).size, 1);
});
