/* Draws the Max-Cut graph in the hero and drives the QAOA solver in qaoa.js. */
(() => {
  const canvas = document.getElementById('graph');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const note = $('note'), sliders = $('sliders'), pauseBtn = $('b-pause'), bestBtn = $('b-best');
  const idleNote = note.textContent;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 36, M = 108;
  // Good starting angles for a graph this dense at each depth
  const START = {
    1: { g: [0.38], b: [0.30] },
    2: { g: [0.30, 0.71], b: [0.37, 0.20] },
    3: { g: [0.27, 0.58, 0.74], b: [0.41, 0.27, 0.17] }
  };
  const MAX = { g: 1.57, b: 0.78 };
  let p = 1, ang = START[1], graph, probs = null, hover = null;
  let W = 0, H = 0, moving = !reduce, visible = true, raf = 0, clock = 0, last = 0, search = 0;

  /* Solver: a worker where possible, otherwise on the page (e.g. opened as a local file) */
  let pool = [], local = null, seq = 0;
  const waiting = new Map();
  const dropPool = () => {
    pool.forEach(w => w.terminate()); pool = [];
    local = QAOA.solver(N, graph.edges);
    const open = [...waiting.values()]; waiting.clear();
    open.forEach(job => job.done(null));
  };
  try {
    const parts = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    for (let part = 0; part < parts; part++) {
      const w = new Worker('qaoa.js');
      w.onmessage = ({ data }) => {
        const job = waiting.get(data.id);
        if (!job) return;
        data.probs.forEach((x, k) => { job.probs[k * parts + part] = x; });
        if (--job.left === 0) { waiting.delete(data.id); job.done(job.probs); }
      };
      w.onerror = dropPool;
      pool.push(w);
    }
  } catch { pool = []; }
  const load = () => {
    if (pool.length) pool.forEach((w, part) => w.postMessage({ n: N, edges: graph.edges, part, parts: pool.length }));
    else local = QAOA.solver(N, graph.edges);
  };
  const solve = (g, b) => new Promise(done => {
    if (!pool.length) return setTimeout(() => done(local(g, b)));
    waiting.set(++seq, { done, left: pool.length, probs: new Array(M) });
    pool.forEach(w => w.postMessage({ id: seq, g, b }));
  });

  // Recompute for the current angles; while one request runs, only the latest change is kept
  let busy = false, stale = false;
  async function refresh() {
    if (busy) { stale = true; return; }
    busy = true;
    do {
      stale = false;
      const of = graph, depth = p, r = await solve([...ang.g], [...ang.b]);
      if (r && of === graph && depth === p) { probs = r; show(); } else stale = stale || !r;
    } while (stale);
    busy = false;
  }

  const sum = a => a.reduce((s, x) => s + x, 0);
  function show() {
    const c = sum(probs);
    $('s-n').textContent = N; $('s-m').textContent = M;
    $('s-c').textContent = (p > 1 ? '≈ ' : '') + c.toFixed(1);
    $('s-r').textContent = (p > 1 ? '≈ ' : '') + Math.round(100 * c / M) + '%';
    note.textContent = hover === null ? idleNote
      : `At depth ${p}, this edge is cut with probability ${p > 1 ? 'about ' : ''}${probs[hover].toFixed(2)}. That depends only on its light cone: the ${coneOf(hover).size} highlighted nodes, out of ${N}.`;
    draw();
  }
  const coneOf = k => QAOA.cone(graph.adj, graph.edges[k], p);

  /* Controls */
  const SUB = ['₁', '₂', '₃'];
  function buildSliders() {
    sliders.replaceChildren(); sliders.dataset.p = p;
    for (let l = 0; l < p; l++) for (const k of ['g', 'b']) {
      const label = document.createElement('label'), name = document.createElement('span');
      const out = document.createElement('output'), inp = document.createElement('input');
      name.textContent = (k === 'g' ? 'Cost γ' : 'Mixer β') + (p > 1 ? SUB[l] : '');
      Object.assign(inp, { type: 'range', min: 0, max: MAX[k], step: 0.01 });
      inp.dataset.k = k; inp.dataset.l = l;
      inp.addEventListener('input', () => { stopSearch(); ang[k][l] = +inp.value; out.textContent = (+inp.value).toFixed(2); refresh(); });
      label.append(name, out, inp); sliders.append(label);
    }
    syncSliders();
  }
  function syncSliders() {
    sliders.querySelectorAll('input').forEach(i => {
      const v = ang[i.dataset.k][i.dataset.l];
      i.value = v; i.previousSibling.textContent = v.toFixed(2);
    });
  }
  const copyOf = a => ({ g: [...a.g], b: [...a.b] });
  function setDepth(d) { stopSearch(); p = d; ang = copyOf(START[d]); probs = null; buildSliders(); refresh(); }

  function stopSearch() { search++; bestBtn.textContent = 'Find best angles'; }

  // Nelder-Mead search over all 2p angles, showing each improvement as it is found
  async function findBest() {
    if (bestBtn.textContent === 'Stop search') return stopSearch();
    const id = ++search, n = 2 * p;
    bestBtn.textContent = 'Stop search';
    const split = x => ({ g: x.slice(0, p), b: x.slice(p) });
    let top = -1;
    const f = async x => {
      const y = x.map((v, i) => Math.max(0, Math.min(i < p ? MAX.g : MAX.b, v))), a = split(y);
      const r = await solve(a.g, a.b);
      if (id !== search || !r) throw 0;
      const c = sum(r);
      if (c > top) { top = c; ang = a; probs = r; syncSliders(); show(); }
      return { x: y, c };
    };
    try {
      const s0 = [...START[p].g, ...START[p].b];
      const S = [await f([...ang.g, ...ang.b]), await f(s0)];
      for (let i = 0; S.length < n + 1; i++) S.push(await f(s0.map((v, j) => v + (j === i ? 0.08 : 0))));
      for (let it = 0; it < 40 * p; it++) {
        S.sort((a, b) => b.c - a.c);
        if (S[0].c - S[n].c < (p > 1 ? 0.02 : 1e-4)) break;
        const mid = S[0].x.map((_, j) => sum(S.slice(0, n).map(s => s.x[j])) / n);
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
      stopSearch();
    } catch (e) { if (e !== 0) throw e; }
  }

  function newGraph() {
    stopSearch();
    graph = QAOA.randomGraph(N, M);
    graph.pts.forEach(q => { q.a = Math.random() * 6.28; q.s = 0.5 + Math.random() * 0.5; });
    hover = null; probs = null; load(); refresh();
  }

  /* Drawing */
  function size() {
    const r = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }
  const pos = q => {
    const m = 16;
    return [m + q.x / 1.3 * (W - 2 * m) + Math.cos(clock * q.s + q.a) * 3,
            m + q.y * (H - 2 * m) + Math.sin(clock * q.s * 0.8 + q.a) * 3];
  };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  function draw() {
    if (!graph) return;
    const P = graph.pts.map(pos);
    ctx.clearRect(0, 0, W, H);
    const cone = hover !== null && coneOf(hover);
    graph.edges.forEach(([i, j], k) => {
      const t = probs ? Math.max(0, Math.min(1, (probs[k] - 0.4) / 0.4)) : 0;
      const lit = !cone || Math.min(cone.get(i) ?? 9, cone.get(j) ?? 9) < p;
      ctx.strokeStyle = `rgba(${mix([96, 106, 184], [255, 199, 179], t)},${lit ? 1 : 0.35})`;
      ctx.lineWidth = k === hover ? 5 : 1.2 + t * 2;
      ctx.beginPath(); ctx.moveTo(...P[i]); ctx.lineTo(...P[j]); ctx.stroke();
    });
    P.forEach(([x, y], i) => {
      const end = cone && cone.get(i) === 0;
      ctx.globalAlpha = !cone || cone.has(i) ? 1 : 0.3;
      ctx.fillStyle = end ? '#ffffff' : '#f9bfcb';
      ctx.beginPath(); ctx.arc(x, y, end ? 7 : 4.2, 0, 6.29); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function loop(t) {
    raf = 0;
    if (!moving || !visible) return;
    clock += Math.max(0, Math.min(0.05, (t - last) / 1000)) * 0.7; last = t;
    draw();
    raf = requestAnimationFrame(loop);
  }
  function play() { if (moving && visible && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }

  function pick(ev) {
    const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const P = graph.pts.map(pos); let near = null, dmin = 22;
    graph.edges.forEach(([i, j], k) => {
      const [ax, ay] = P[i], [bx, by] = P[j], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(mx - ax - t * dx, my - ay - t * dy);
      if (d < dmin) { dmin = d; near = k; }
    });
    if (near !== hover) { hover = near; if (probs) show(); }
  }

  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerdown', pick);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = null; if (probs) show(); } });
  document.querySelectorAll('input[name=depth]').forEach(i => i.addEventListener('change', () => setDepth(+i.value)));
  bestBtn.addEventListener('click', findBest);
  $('b-new').addEventListener('click', newGraph);
  const label = () => { pauseBtn.textContent = moving ? 'Pause motion' : 'Resume motion'; };
  pauseBtn.addEventListener('click', () => { moving = !moving; label(); play(); });
  new ResizeObserver(() => { size(); draw(); }).observe(canvas);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; play(); }).observe(canvas);

  const picked = document.querySelector('input[name=depth]:checked');
  p = picked ? +picked.value : 1; ang = copyOf(START[p]);
  buildSliders(); size(); newGraph(); label(); play();
})();
