/* Draws the Max-Cut graph in the hero and drives the QAOA solver in qaoa.js. */
(() => {
  const canvas = document.getElementById('graph');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const note = $('note'), sliders = $('sliders'), pauseBtn = $('b-pause'), bestBtn = $('b-best');
  const idleNote = note.textContent;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 36, M = 52;
  // Good starting angles for sparse graphs at each depth
  const START = {
    1: { g: [0.62], b: [0.39] },
    2: { g: [0.49, 0.90], b: [0.56, 0.29] },
    3: { g: [0.42, 0.80, 0.94], b: [0.61, 0.46, 0.24] }
  };
  const MAX = { g: 1.57, b: 0.78 };
  let p = 1, ang = START[1], graph, probs = null, hover = null;
  let W = 0, H = 0, moving = !reduce, visible = true, raf = 0, clock = 0, last = 0, search = 0;

  /* Solver: a worker where possible, otherwise on the page (e.g. opened as a local file) */
  let worker = null, local = null, seq = 0;
  const waiting = new Map();
  try {
    worker = new Worker('qaoa.js');
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.probs); waiting.delete(data.id); };
    worker.onerror = () => {
      worker = null; local = QAOA.solver(N, graph.edges);
      waiting.forEach(done => done(null)); waiting.clear(); refresh();
    };
  } catch { worker = null; }
  const load = () => {
    if (worker) worker.postMessage({ n: N, edges: graph.edges });
    else local = QAOA.solver(N, graph.edges);
  };
  const solve = (g, b) => new Promise(done => {
    if (!worker) return setTimeout(() => done(local(g, b)));
    waiting.set(++seq, done); worker.postMessage({ id: seq, g, b });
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
    $('s-c').textContent = c.toFixed(1);
    $('s-r').textContent = Math.round(100 * c / M) + '%';
    note.textContent = lit ? lit.text : hover === null ? idleNote
      : `At depth ${p}, this edge is cut with probability ${probs[hover].toFixed(2)}. That depends only on its light cone: the ${coneOf(hover).size} highlighted nodes, out of ${N}.`;
    draw();
  }
  // Named stars: real links that follow their node
  const starBox = $('stars');
  let stars = [], lit = null;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function makeStars() {
    lit = null;
    stars = STARS.map(s => {
      const [text, fact] = s.facts[Math.floor(Math.random() * s.facts.length)];
      const a = document.createElement('a'), label = document.createElement('span');
      a.href = '#' + s.to; a.className = 'star';
      a.setAttribute('aria-label', `${text}. Go to ${s.name}`);
      label.textContent = text; a.append(label);
      const star = { a, label, text: `${s.name}: ${fact} Select the star to go there.`, node: 0 };
      const on = () => { lit = star; hover = null; if (probs) show(); };
      const off = () => { if (lit === star) { lit = null; if (probs) show(); } };
      a.addEventListener('pointerenter', on); a.addEventListener('pointerleave', off);
      a.addEventListener('focus', on); a.addEventListener('blur', off);
      return star;
    });
    starBox.replaceChildren(...stars.map(s => s.a));
    placeStars();
  }
  // Pick random nodes whose labels fit without touching, hiding as little of the graph as possible
  function placeStars() {
    if (!stars.length || !W) return;
    const P = graph.pts.map(home), sizes = stars.map(s => [s.label.offsetWidth, s.label.offsetHeight]);
    const hit = (a, b, gap) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
    let best = null;
    for (let t = 0; t < 400; t++) {
      const order = shuffle(P.map((_, i) => i)), used = new Set(), boxes = [], plan = [];
      let cost = 0;
      stars.forEach((_, k) => {
        const [w, h] = sizes[k];
        for (const i of order) {
          if (used.has(i)) continue;
          const [x, y] = P[i];
          for (const side of shuffle(['right', 'left', 'top', 'bottom'])) {
            const box = side === 'right' ? [x + 10, y - h / 2, x + 10 + w, y + h / 2]
              : side === 'left' ? [x - 10 - w, y - h / 2, x - 10, y + h / 2]
              : side === 'top' ? [x - w / 2, y - 10 - h, x + w / 2, y - 10]
              : [x - w / 2, y + 10, x + w / 2, y + 10 + h];
            if (box[0] < 0 || box[1] < 0 || box[2] > W || box[3] > H) continue;
            const dot = [x - 12, y - 12, x + 12, y + 12];
            if (boxes.some(b => hit(box, b, 6) || hit(dot, b, 4))) continue;
            used.add(i); boxes.push(box, dot); plan.push([i, side]);
            cost += P.filter(([a, b], j) => j !== i && hit([a, b, a, b], box, 5)).length * 3;
            cost += graph.edges.filter(([a, b]) => [0.2, 0.35, 0.5, 0.65, 0.8].some(f => {
              const ex = P[a][0] + (P[b][0] - P[a][0]) * f, ey = P[a][1] + (P[b][1] - P[a][1]) * f;
              return hit([ex, ey, ex, ey], box, 0);
            })).length;
            return;
          }
        }
        cost += 1000; plan.push(null);
      });
      if (!best || cost < best.cost) best = { cost, plan };
    }
    stars.forEach((s, k) => {
      const p = best.plan[k];
      s.a.hidden = !p;
      if (p) { s.node = p[0]; s.a.dataset.side = p[1]; }
    });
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
      for (let it = 0; it < 60 * p; it++) {
        S.sort((a, b) => b.c - a.c);
        if (S[0].c - S[n].c < 1e-4) break;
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
    hover = null; probs = null; load(); makeStars(); refresh();
  }

  /* Drawing */
  function size() {
    const r = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }
  const home = q => {
    const m = 16, h = Math.min(H - 2 * m, (W - 2 * m) * 0.78), top = (H - h) / 2;
    return [m + q.x / 1.3 * (W - 2 * m), top + q.y * h];
  };
  const pos = q => {
    const [x, y] = home(q);
    return [x + Math.cos(clock * q.s + q.a) * 4, y + Math.sin(clock * q.s * 0.8 + q.a) * 4];
  };
  // A four-pointed star with a soft glow
  function sparkle(x, y, r) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
    glow.addColorStop(0, 'rgba(255,226,209,.55)'); glow.addColorStop(1, 'rgba(255,226,209,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, d = k % 2 ? r * 0.32 : r;
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.fill();
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  function draw() {
    if (!graph) return;
    const P = graph.pts.map(pos);
    ctx.clearRect(0, 0, W, H);
    const cone = hover !== null && coneOf(hover);
    graph.edges.forEach(([i, j], k) => {
      const t = probs ? Math.max(0, Math.min(1, (probs[k] - 0.45) / 0.45)) : 0;
      const lit = !cone || Math.min(cone.get(i) ?? 9, cone.get(j) ?? 9) < p;
      ctx.strokeStyle = `rgba(${mix([92, 100, 176], [255, 199, 179], t)},${lit ? 1 : 0.35})`;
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
    for (const s of stars) {
      if (s.a.hidden) continue;
      const [x, y] = P[s.node];
      sparkle(x, y, s === lit ? 15 : 10.5 + Math.sin(clock * 2 + s.node) * 1.2);
      s.a.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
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
  new ResizeObserver(() => { const w = W; size(); if (graph && w !== W) placeStars(); draw(); }).observe(canvas);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; play(); }).observe(canvas);

  document.fonts?.ready.then(() => { placeStars(); draw(); });

  const picked = document.querySelector('input[name=depth]:checked');
  p = picked ? +picked.value : 1; ang = copyOf(START[p]);
  buildSliders(); size(); newGraph(); label(); play();
})();
