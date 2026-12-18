/* Depth-1 QAOA for Max-Cut on a random graph, evaluated exactly with the
   closed-form edge expectation of Wang, Hadfield, Jiang and Rieffel,
   Phys. Rev. A 97, 022304 (2018). */
(() => {
  const canvas = document.getElementById('graph');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const gIn = $('i-g'), bIn = $('i-b'), note = $('note'), pauseBtn = $('b-pause');
  const idleNote = note.textContent;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 18;
  let nodes = [], edges = [], adj = [], W = 0, H = 0;
  let hover = null, moving = !reduce, visible = true, raf = 0, tween = 0, clock = 0, last = 0;

  // Probability that edge (u,v) is cut. d, e: other neighbours of u, v; f: common ones.
  function cutProb(d, e, f, g, b) {
    const c = Math.cos(g);
    return 0.5 + 0.25 * Math.sin(4 * b) * Math.sin(g) * (c ** d + c ** e)
      - 0.25 * Math.sin(2 * b) ** 2 * c ** (d + e - 2 * f) * (1 - Math.cos(2 * g) ** f);
  }
  const total = (g, b) => edges.reduce((s, x) => s + cutProb(x.d, x.e, x.f, g, b), 0);
  const coneOf = x => new Set([x.i, x.j, ...adj[x.i], ...adj[x.j]]);

  function build() {
    nodes = [];
    let gap = 0.24;
    while (nodes.length < N) {            // spread points out, relaxing the gap if stuck
      let placed = false;
      for (let k = 0; k < 60 && !placed; k++) {
        const x = Math.random() * 1.3, y = Math.random();
        if (nodes.every(q => Math.hypot(q.x - x, q.y - y) > gap)) {
          nodes.push({ x, y, a: Math.random() * 6.28, s: 0.5 + Math.random() * 0.5 });
          placed = true;
        }
      }
      if (!placed) gap *= 0.95;
    }
    const dist = (i, j) => Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    adj = nodes.map(() => new Set());
    const link = (i, j) => { adj[i].add(j); adj[j].add(i); };
    const inTree = new Set([0]);          // a spanning tree keeps the graph connected
    while (inTree.size < N) {
      let best = null;
      for (const i of inTree) for (let j = 0; j < N; j++)
        if (!inTree.has(j) && (!best || dist(i, j) < best[2])) best = [i, j, dist(i, j)];
      link(best[0], best[1]); inTree.add(best[1]);
    }
    const pairs = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++)
      if (!adj[i].has(j)) pairs.push([i, j, dist(i, j)]);
    pairs.sort((p, q) => p[2] - q[2]);
    let extra = 11;
    for (const [i, j] of pairs) {
      if (!extra) break;
      if (adj[i].size < 4 && adj[j].size < 4) { link(i, j); extra--; }
    }
    edges = [];
    for (let i = 0; i < N; i++) for (const j of adj[i]) if (j > i) {
      const f = [...adj[i]].filter(k => adj[j].has(k)).length;
      edges.push({ i, j, d: adj[i].size - 1, e: adj[j].size - 1, f });
    }
    hover = null;
  }

  function size() {
    const r = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }
  const pos = q => {
    const m = 22;
    return [m + q.x / 1.3 * (W - 2 * m) + Math.cos(clock * q.s + q.a) * 7,
            m + q.y * (H - 2 * m) + Math.sin(clock * q.s * 0.8 + q.a) * 7];
  };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  function draw() {
    const g = +gIn.value, b = +bIn.value, P = nodes.map(pos);
    ctx.clearRect(0, 0, W, H);
    const cone = hover && coneOf(hover);
    for (const x of edges) {
      const p = cutProb(x.d, x.e, x.f, g, b), t = Math.max(0, Math.min(1, (p - 0.4) / 0.4));
      const lit = !hover || [x.i, x.j].some(v => v === hover.i || v === hover.j);
      ctx.strokeStyle = `rgba(${mix([62, 106, 116], [242, 173, 120], t)},${lit ? 1 : 0.22})`;
      ctx.lineWidth = x === hover ? 5 : 1 + t * 2.4;
      ctx.beginPath(); ctx.moveTo(...P[x.i]); ctx.lineTo(...P[x.j]); ctx.stroke();
    }
    P.forEach(([x, y], i) => {
      const end = hover && (i === hover.i || i === hover.j);
      ctx.globalAlpha = !hover || cone.has(i) ? 1 : 0.3;
      ctx.fillStyle = end ? '#f2ad78' : '#86cbc6';
      ctx.beginPath(); ctx.arc(x, y, end ? 7 : 4.5, 0, 6.29); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function update() {
    const g = +gIn.value, b = +bIn.value, c = total(g, b);
    $('o-g').textContent = g.toFixed(2); $('o-b').textContent = b.toFixed(2);
    $('s-n').textContent = N; $('s-m').textContent = edges.length;
    $('s-c').textContent = c.toFixed(1);
    $('s-r').textContent = Math.round(100 * c / edges.length) + '%';
    note.textContent = hover
      ? `This edge is cut with probability ${cutProb(hover.d, hover.e, hover.f, g, b).toFixed(2)}. That depends only on its light cone: the ${coneOf(hover).size} highlighted nodes, out of ${N} in the graph.`
      : idleNote;
    draw();
  }

  function loop(t) {
    raf = 0;
    if (!moving || !visible) return;
    clock += Math.max(0, Math.min(0.05, (t - last) / 1000)) * 0.7; last = t;
    draw();
    raf = requestAnimationFrame(loop);
  }
  function play() { if (moving && visible && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }

  function best() {
    let m = [-1, 0, 0];
    for (let g = 0; g <= 1.57; g += 0.01) for (let b = 0; b <= 0.78; b += 0.01) {
      const c = total(g, b); if (c > m[0]) m = [c, g, b];
    }
    const g0 = +gIn.value, b0 = +bIn.value, t0 = performance.now(), id = ++tween;
    const set = k => { gIn.value = g0 + (m[1] - g0) * k; bIn.value = b0 + (m[2] - b0) * k; update(); };
    if (reduce) return set(1);
    (function step() {
      if (id !== tween) return;
      const k = Math.min(1, (performance.now() - t0) / 900);
      set(1 - (1 - k) ** 3);
      if (k < 1) requestAnimationFrame(step);
    })();
  }

  function pick(ev) {
    const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const P = nodes.map(pos); let near = null, dmin = 26;
    for (const x of edges) {
      const [ax, ay] = P[x.i], [bx, by] = P[x.j], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(mx - ax - t * dx, my - ay - t * dy);
      if (d < dmin) { dmin = d; near = x; }
    }
    if (near !== hover) { hover = near; update(); }
  }

  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerdown', pick);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = null; update(); } });
  [gIn, bIn].forEach(i => i.addEventListener('input', () => { tween++; update(); }));
  $('b-best').addEventListener('click', best);
  $('b-new').addEventListener('click', () => { tween++; build(); update(); });
  const label = () => { pauseBtn.textContent = moving ? 'Pause motion' : 'Resume motion'; };
  pauseBtn.addEventListener('click', () => { moving = !moving; label(); play(); });
  new ResizeObserver(() => { size(); draw(); }).observe(canvas);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; play(); }).observe(canvas);

  build(); size(); update(); label(); play();
})();
