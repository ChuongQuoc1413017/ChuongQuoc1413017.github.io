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
  const DIM = [74, 96, 158], CYAN = [163, 224, 242], RING = 10, GAP = 19;   // colours of the links; size of a named node and its label gap
  let p = 1, ang = START[1], graph, probs = null, hover = null;
  let W = 0, H = 0, moving = !reduce, visible = true, raf = 0, clock = 0, last = 0, search = 0;
  // Glow follows the probabilities smoothly; age and born grow a new graph outwards from one star
  let glow = new Float64Array(M), age = 99, born = [], pulses = [], flash = new Float64Array(N), nextPulse = 0;
  const BIRTH = 0.2;
  // Time evolution: every STEP seconds SWAPS edges are replaced, and QAOA is solved again
  const STEP = 2.2, SWAPS = 2, KEEP = 40;
  let since = Array(M).fill(-99), ghosts = [], nextStep = 0, heldAt = 0, steps = 0, trendUntil = 0, trend = [], fresh = true, slideAt = -99;

  /* Solver: a worker where possible, otherwise on the page (e.g. opened as a local file) */
  let worker = null, local = null, seq = 0;
  const waiting = new Map();
  try {
    worker = new Worker(document.querySelector('script[src^="qaoa.js"]').src);   // same version as the page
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
      if (r && of === graph && depth === p) { probs = r; record(); show(); } else stale = stale || !r;
    } while (stale);
    busy = false;
  }

  // History for the small chart: a new point per time step; changing the angles moves the latest point
  function record() {
    trendUntil = age + 1.5;
    const c = sum(probs);
    if (fresh || !trend.length) { trend.push(c); if (trend.length > KEEP + 1) trend.shift(); slideAt = age; fresh = false; }
    else trend[trend.length - 1] = c;
    $('step').textContent = 'step ' + steps;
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
  starBox.style.setProperty('--gap', GAP + 'px');              // the styles draw names exactly where placeStars expects them
  let stars = [], lit = null, labels = [];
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
    const tag = document.querySelector('.map__name');
    const name = [tag.offsetLeft, tag.offsetTop, tag.offsetLeft + tag.offsetWidth, tag.offsetTop + tag.offsetHeight];
    // Every possible place for a name, with what it would hide, is worked out once; then many random combinations are compared
    const SIDES = ['right', 'left', 'top', 'bottom'], seen = new Map();
    const marks = graph.edges.flatMap(([a, b], e) => [0.2, 0.35, 0.5, 0.65, 0.8].map(f => [P[a][0] + (P[b][0] - P[a][0]) * f, P[a][1] + (P[b][1] - P[a][1]) * f, e]));
    const spot = (k, i, side) => {
      const key = (k * N + i) * 4 + side;
      if (seen.has(key)) return seen.get(key);
      const [w, h] = sizes[k], [x, y] = P[i], dot = [x - 17, y - 17, x + 17, y + 17];
      const box = [[x + GAP, y - h / 2], [x - GAP - w, y - h / 2], [x - w / 2, y - GAP - h], [x - w / 2, y + GAP]][side];
      box.push(box[0] + w, box[1] + h);
      let r = null;
      if (box[0] >= 0 && box[1] >= 0 && box[2] <= W && box[3] <= H && !hit(box, name, 6) && !hit(dot, name, 3)) {
        const nodes = P.filter(([a, b], j) => j !== i && hit([a, b, a, b], box, 5)).length;
        const edges = new Set(marks.filter(([a, b]) => hit([a, b, a, b], box, 0)).map(m => m[2])).size;
        r = { box, dot, cost: nodes * 3 + edges };
      }
      seen.set(key, r);
      return r;
    };
    let best = null;
    const order = P.map((_, i) => i), turn = [0, 1, 2, 3];
    for (let t = 0; t < 400 || (best.cost >= 1000 && t < 6000); t++) {      // longer only while some name finds no room
      const used = new Set(), boxes = [], plan = [];
      let cost = 0;
      shuffle(order);
      stars.forEach((_, k) => {
        for (const i of order) {
          if (used.has(i)) continue;
          for (const side of shuffle(turn)) {
            const s = spot(k, i, side);
            if (!s || boxes.some(b => hit(s.box, b, 9) || hit(s.dot, b, 6))) continue;
            used.add(i); boxes.push(s.box, s.dot); plan.push([i, SIDES[side]]); cost += s.cost;
            return;
          }
        }
        cost += 1000; plan.push(null);
      });
      if (!best || cost < best.cost) best = { cost, plan, labels: boxes.filter((_, i) => i % 2 === 0) };
    }
    labels = best.labels;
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
      const sub = p > 1 ? SUB[l] : '', full = (k === 'g' ? 'Cost γ' : 'Mixer β') + sub;
      name.textContent = p > 1 ? (k === 'g' ? 'γ' : 'β') + sub : full;
      label.title = full; inp.setAttribute('aria-label', full);
      Object.assign(inp, { type: 'range', min: 0, max: MAX[k], step: 0.01 });
      inp.dataset.k = k; inp.dataset.l = l;
      inp.addEventListener('input', () => { stopSearch(); ang[k][l] = +inp.value; out.textContent = (+inp.value).toFixed(2); refresh(); });
      label.append(name, inp, out); sliders.append(label);
    }
    syncSliders();
  }
  function syncSliders() {
    sliders.querySelectorAll('input').forEach(i => {
      const v = ang[i.dataset.k][i.dataset.l];
      i.value = v; i.nextSibling.textContent = v.toFixed(2);
    });
  }
  const copyOf = a => ({ g: [...a.g], b: [...a.b] });
  function setDepth(d) { stopSearch(); p = d; ang = copyOf(START[d]); probs = null; buildSliders(); drawCircuit(); refresh(); }

  // The QAOA circuit at this depth, on three of the qubits: H on each, then p rounds of cost and mixer gates
  function drawCircuit() {
    const Y = [20, 62, 104], start = 102, room = 300 / p, sub = i => p > 1 ? SUB[i] : '';
    const box = (x, y, t, c) => `<g class="${c}"><rect x="${x - 15}" y="${y - 14}" width="30" height="28" rx="9"/><text x="${x}" y="${y + 5}">${t}</text></g>`;
    let s = Y.map(y => `<path class="wire" d="M34 ${y}H446"/><text class="ket" x="14" y="${y + 5}">|0⟩</text>${box(66, y, 'H', 'gate')}`).join('');
    for (let l = 0; l < p; l++) {
      const x = start + room * l + Math.min(18, room * 0.17), step = Math.min(78, room * 0.33), m = x + step + Math.min(84, room * 0.37);
      [[0, 1, x], [1, 2, x + step]].forEach(([a, b, c]) => {
        s += `<g class="zz"><path d="M${c} ${Y[a]}V${Y[b]}"/><circle cx="${c}" cy="${Y[a]}" r="3.6"/><circle cx="${c}" cy="${Y[b]}" r="3.6"/><rect x="${c - 11}" y="${(Y[a] + Y[b]) / 2 - 9}" width="22" height="18" rx="9"/><text x="${c}" y="${(Y[a] + Y[b]) / 2 + 4}">γ${sub(l)}</text></g>`;
      });
      s += Y.map(y => box(m, y, 'β' + sub(l), 'gate mixer')).join('');
    }
    s += Y.map(y => `<g class="gate"><rect x="415" y="${y - 14}" width="30" height="28" rx="9"/><path d="M422 ${y + 5}a8 8 0 0 1 16 0M430 ${y + 5}l5.5 -9"/></g>`).join('');
    $('circuit').innerHTML = s;
    $('circuit-note').textContent = `The QAOA circuit at depth ${p}, shown on 3 of its ${N} qubits`;
  }

  function stopSearch() { search++; bestBtn.textContent = 'Find best angles'; }

  // Search over all 2p angles, showing each improvement as it is found
  async function findBest() {
    if (bestBtn.textContent === 'Stop search') return stopSearch();
    const id = ++search;
    bestBtn.textContent = 'Stop search';
    const split = x => ({ g: x.slice(0, p), b: x.slice(p) });
    let top = -1;
    const f = async x => {
      const y = x.map((v, i) => Math.max(0, Math.min(i < p ? MAX.g : MAX.b, v))), a = split(y);
      const r = await solve(a.g, a.b);
      if (id !== search || !r) throw 0;
      const c = sum(r);
      if (c > top) { top = c; ang = a; probs = r; syncSliders(); record(); show(); }
      return { x: y, c };
    };
    try {
      const start = START[p], max = [...start.g.map(() => MAX.g), ...start.b.map(() => MAX.b)];
      await QAOA.maximise(f, [[...ang.g, ...ang.b], [...start.g, ...start.b]], max, 60 * p);
      stopSearch();
    } catch (e) { if (id === search) stopSearch(); if (e !== 0) throw e; }
  }

  function newGraph() {
    stopSearch();
    graph = QAOA.randomGraph(N, M);
    graph.pts.forEach(q => { q.a = Math.random() * 6.28; q.s = 0.5 + Math.random() * 0.5; });
    hover = null; probs = null; steps = 0; trend = []; fresh = true; load(); makeStars(); grow(); draw(); refresh();
  }

  // Nodes appear in order of their distance from one named star, as a light cone spreads
  function grow() {
    born = Array(N).fill(Infinity); born[stars[0].node] = 0;
    for (let q = [stars[0].node]; q.length;) {
      const i = q.shift();
      graph.edges.forEach(([a, b]) => {
        const j = a === i ? b : b === i ? a : -1;
        if (j >= 0 && born[j] === Infinity) { born[j] = born[i] + BIRTH; q.push(j); }
      });
    }
    age = moving ? 0 : 99; trendUntil = age + 1.5; glow.fill(0); flash.fill(0); pulses = []; nextPulse = Math.max(...born) + 0.8;
    since.fill(-99); ghosts = []; slideAt = -99; nextStep = Math.max(...born) + 2.5;
    stars.forEach(s => {
      if (moving) s.label.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: born[s.node] * 1000 + 250, fill: 'backwards' });
    });
  }
  function evolve() {
    nextStep = age + STEP;
    // Wait while angles are being searched, results are pending, or someone is reading a light cone
    if (busy || !probs || bestBtn.textContent === 'Stop search' || (hover !== null && age - heldAt < 8)) return;
    let changed = false;
    const P = graph.pts.map(home);
    const allowed = (i, j) => {                               // new edges keep off the star names
      for (let f = 0; f <= 1; f += 0.05) {
        const x = P[i][0] + (P[j][0] - P[i][0]) * f, y = P[i][1] + (P[j][1] - P[i][1]) * f;
        if (labels.some(b => x > b[0] - 2 && x < b[2] + 2 && y > b[1] && y < b[3])) return false;
      }
      return true;
    };
    for (let i = 0; i < SWAPS; i++) {
      const r = QAOA.evolve(graph, allowed);
      if (!r) break;
      const [a, b] = r.gone;
      if (since[r.k] < age) ghosts.push({ a, b, glow: glow[r.k], t: 0 });
      pulses = pulses.filter(q => !(q.from === a && q.to === b || q.from === b && q.to === a));
      graph = r.graph; since[r.k] = age; glow[r.k] = 0;
      probs = probs.map((v, k) => k === r.k ? 0 : v);
      if (hover === r.k) hover = null;
      changed = true;
    }
    if (changed) { steps++; fresh = true; load(); refresh(); }
  }
  // One step of the moving parts: edge glow, and light travelling along edges that are likely to be cut
  function step(dt) {
    age += dt;
    if (probs) glow.forEach((v, k) => { glow[k] = v + (probs[k] - v) * Math.min(1, dt * 7); });
    flash.forEach((v, i) => { flash[i] = Math.max(0, v - dt * 1.6); });
    pulses = pulses.filter(q => {
      q.t += dt / 0.9;
      if (q.t >= 1) flash[q.to] = 1;
      return q.t < 1;
    });
    ghosts = ghosts.filter(q => (q.t += dt / 1.1) < 1);
    if (age > nextStep) evolve();
    if (probs && age > nextPulse) {
      nextPulse = age + 0.28;
      const k = Math.floor(Math.random() * M);
      if (Math.random() < probs[k] ** 2) {
        const [a, b] = Math.random() < 0.5 ? graph.edges[k] : [...graph.edges[k]].reverse();
        pulses.push({ from: a, to: b, t: 0 });
      }
    }
  }

  /* Drawing */
  function size() {
    const r = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; trendUntil = age + 1.5;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const c = chart.getBoundingClientRect(); CW = c.width; CH = c.height;
    chart.width = Math.round(CW * k); chart.height = Math.round(CH * k); cx.setTransform(k, 0, 0, k, 0, 0);
  }
  const home = q => {
    const m = 16, h = Math.min(H - 2 * m, (W - 2 * m) * 0.78), top = (H - h) / 2;
    return [m + q.x / 1.3 * (W - 2 * m), top + q.y * h];
  };
  const pos = q => {
    const [x, y] = home(q);
    return [x + Math.cos(clock * q.s + q.a) * 4, y + Math.sin(clock * q.s * 0.8 + q.a) * 4];
  };
  // The glow around named nodes, drawn once in each colour
  const halo = c => {
    const s = document.createElement('canvas'), h = s.getContext('2d'); s.width = s.height = 96;
    const g = h.createRadialGradient(48, 48, 16, 48, 48, 48);
    g.addColorStop(0, `rgba(${c},.3)`); g.addColorStop(1, `rgba(${c},0)`);
    h.fillStyle = g; h.fillRect(0, 0, 96, 96); return s;
  };
  const HALO = [halo(CYAN), halo('255,227,163')];
  // A named node: a glowing ring with a four-pointed star inside
  function beacon(x, y, r, on) {
    const c = on ? '255,227,163' : CYAN;
    ctx.drawImage(HALO[on ? 1 : 0], x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
    ctx.fillStyle = on ? '#ffe3a3' : '#1a2858'; ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? '#0b1433' : '#fff'; r *= 0.72; ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, d = k % 2 ? r * 0.42 : r;
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.fill();
  }
  // Waves spreading from two named stars; where they cross, they interfere
  function waves(P) {
    const from = lit ? [lit] : stars.filter(s => !s.a.hidden).slice(0, 2), gap = 26, reach = Math.min(W, H) * 0.62;
    ctx.lineWidth = 1;
    for (const s of from) {
      if (age < born[s.node]) continue;
      const [x, y] = P[s.node];
      for (let r = (clock * 11) % gap + 12; r < reach; r += gap) {
        ctx.strokeStyle = `rgba(${CYAN},${0.15 * (1 - r / reach)})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.stroke();
      }
    }
  }
  // A small electron circling a named node on a tilted orbit
  function orbit(x, y, k, on) {
    const tilt = k * 2.4, t = clock * 1.5 + k * 1.7, u = Math.cos(t) * 18, v = Math.sin(t) * 6.5;
    ctx.strokeStyle = on ? 'rgba(255,227,163,.6)' : `rgba(${CYAN},.42)`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x, y, 18, 6.5, tilt, 0, 6.29); ctx.stroke();
    ctx.fillStyle = on ? '#ffe3a3' : '#fff'; ctx.beginPath();
    ctx.arc(x + u * Math.cos(tilt) - v * Math.sin(tilt), y + u * Math.sin(tilt) + v * Math.cos(tilt), 1.9, 0, 6.29); ctx.fill();
  }
  // The scanner that circles the chosen node: three turning arcs
  function reticle(x, y) {
    ctx.strokeStyle = 'rgba(255,227,163,.85)'; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const a = clock * 1.6 + k * 2.094;
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 23, a, a + 1.15); ctx.stroke();
    }
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  function draw() {
    if (!graph) return;
    if (!moving || age < trendUntil) drawTrend();             // the small chart only while it moves
    const P = graph.pts.map(pos);
    ctx.clearRect(0, 0, W, H); ctx.lineCap = 'round';
    const cone = hover !== null && coneOf(hover);
    if (!cone) waves(P);
    graph.edges.forEach(([i, j], k) => {
      const from = born[i] <= born[j] ? i : j, to = from === i ? j : i;
      const part = Math.max(0, Math.min(1, (age - born[from]) / (BIRTH * 1.6), (age - since[k]) / 0.9));
      if (!part) return;
      const t = probs ? Math.max(0, Math.min(1, ((moving ? glow[k] : probs[k]) - 0.45) / 0.45)) : 0;
      const lit = !cone || Math.min(cone.get(i) ?? 9, cone.get(j) ?? 9) < p;
      ctx.beginPath(); ctx.moveTo(...P[from]);
      ctx.lineTo(P[from][0] + (P[to][0] - P[from][0]) * part, P[from][1] + (P[to][1] - P[from][1]) * part);
      // A wide faint line under a thin bright one makes likely cuts glow
      if (t > 0.1 && lit) { ctx.strokeStyle = `rgba(${CYAN},${t * 0.13})`; ctx.lineWidth = 6 + t * 7; ctx.stroke(); }
      ctx.strokeStyle = k === hover ? '#ffe3a3' : `rgba(${mix(DIM, CYAN, t)},${lit ? 1 : 0.35})`;
      ctx.lineWidth = k === hover ? 4 : 1.1 + t * 1.3; ctx.stroke();
    });
    // Edges that have just disappeared shrink towards their middle; the tips of new ones shine
    for (const { a, b, glow: g, t } of ghosts) {
      const u = t / 2, at = f => [P[a][0] + (P[b][0] - P[a][0]) * f, P[a][1] + (P[b][1] - P[a][1]) * f];
      ctx.strokeStyle = `rgba(${mix(DIM, CYAN, Math.max(0, Math.min(1, (g - 0.45) / 0.45)))},${(1 - t) * (cone ? 0.35 : 1)})`;
      ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(...at(u)); ctx.lineTo(...at(1 - u)); ctx.stroke();
    }
    graph.edges.forEach(([i, j], k) => {
      const f = (age - since[k]) / 0.9;
      if (f <= 0 || f >= 1) return;
      const from = born[i] <= born[j] ? i : j, to = from === i ? j : i;
      ctx.fillStyle = '#fff'; ctx.beginPath();
      ctx.arc(P[from][0] + (P[to][0] - P[from][0]) * f, P[from][1] + (P[to][1] - P[from][1]) * f, 2.8, 0, 6.29); ctx.fill();
    });
    if (!cone) for (const q of pulses) {
      const [ax, ay] = P[q.from], [bx, by] = P[q.to], u = Math.max(0, q.t - 0.3);
      const x = ax + (bx - ax) * q.t, y = ay + (by - ay) * q.t;
      ctx.strokeStyle = 'rgba(255,227,163,.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ax + (bx - ax) * u, ay + (by - ay) * u); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = '#fff4d9'; ctx.beginPath(); ctx.arc(x, y, 2.8, 0, 6.29); ctx.fill();
    }
    P.forEach(([x, y], i) => {
      const grown = Math.max(0, Math.min(1, (age - born[i]) / 0.35));
      if (!grown) return;
      const end = cone && cone.get(i) === 0;
      ctx.globalAlpha = !cone || cone.has(i) ? 1 : 0.3;
      ctx.fillStyle = end ? '#ffe3a3' : cone && cone.has(i) ? '#a3e0f2' : flash[i] ? `rgb(${mix([26, 40, 88], CYAN, flash[i])})` : '#1a2858';
      ctx.strokeStyle = end ? '#ffe3a3' : '#a3e0f2'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, end ? 6.5 : 5 * grown, 0, 6.29); ctx.fill(); ctx.stroke();
      if (!end && grown === 1 && !(cone && cone.has(i))) {       // the phase of each qubit, like a clock hand
        const a = clock * (0.8 + graph.pts[i].s) + graph.pts[i].a;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6); ctx.stroke();
      }
      if (flash[i] && !cone) {
        ctx.strokeStyle = `rgba(${CYAN},${flash[i] * 0.8})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 5 + (1 - flash[i]) * 13, 0, 6.29); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    for (const s of stars) {
      if (s.a.hidden) continue;
      const [x, y] = P[s.node];
      const grown = Math.max(0, Math.min(1, (age - born[s.node]) / 0.5));
      ctx.globalAlpha = !cone || cone.has(s.node) ? 1 : 0.35;
      if (grown) beacon(x, y, grown * (RING + Math.sin(clock * 2 + s.node) * 0.7 + flash[s.node] * 2), s === lit);
      if (grown === 1) orbit(x, y, stars.indexOf(s), s === lit);
      if (s === lit && grown === 1) reticle(x, y);
      s.a.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    ctx.globalAlpha = 1;
  }

  /* Chart of the expected cut over the last time steps */
  const chart = $('trend'), cx = chart.getContext('2d');
  let CW = 0, CH = 0, lo = null, hi = null;
  function drawTrend() {
    cx.clearRect(0, 0, CW, CH);
    if (!trend.length) { lo = hi = null; return; }
    let a = Math.min(...trend), b = Math.max(...trend);
    const pad = Math.max(0, 1.5 - (b - a)) / 2; a -= pad; b += pad;
    const ease = moving && lo !== null ? 0.12 : 1;
    lo = lo === null ? a : lo + (a - lo) * ease; hi = hi === null ? b : hi + (b - hi) * ease;
    const right = CW - 34, dx = (right - 6) / (KEEP - 1), top = 6, bottom = CH - 6;
    const shift = moving && trend.length > 1 ? 1 - Math.min(1, Math.max(0, (age - slideAt) / 0.6)) : 0;
    const y = v => bottom - (v - lo) / (hi - lo) * (bottom - top);
    const x = i => right - (trend.length - 1 - i - shift) * dx;
    cx.font = '500 11px Quicksand, sans-serif'; cx.fillStyle = '#c9d6f0'; cx.textBaseline = 'middle'; cx.textAlign = 'right';
    cx.fillText(hi.toFixed(1), CW, top); cx.fillText(lo.toFixed(1), CW, bottom);
    cx.strokeStyle = '#2c4479'; cx.lineWidth = 1;
    for (const h of [top, bottom]) { cx.beginPath(); cx.moveTo(0, h); cx.lineTo(right, h); cx.stroke(); }
    cx.save(); cx.beginPath(); cx.rect(0, 0, right + 6, CH); cx.clip();
    cx.strokeStyle = '#a3e0f2'; cx.lineWidth = 2; cx.lineJoin = 'round'; cx.beginPath();
    trend.forEach((v, i) => cx.lineTo(x(i), y(v))); cx.stroke();
    // While the line slides, the bright end travels along the newest piece
    const n = trend.length - 1, from = trend[Math.max(0, n - 1)];
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(right, y(trend[n] + (from - trend[n]) * shift), 3.5, 0, 6.29); cx.fill();
    cx.restore();
  }

  function loop(t) {
    raf = 0;
    if (!moving || !visible) return;
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t;
    clock += dt * 0.7; step(dt); draw();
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
    if (near !== hover) { hover = near; heldAt = age; if (probs) show(); }
  }

  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerdown', pick);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = null; if (probs) show(); } });
  document.querySelectorAll('input[name=depth]').forEach(i => i.addEventListener('change', () => setDepth(+i.value)));
  bestBtn.addEventListener('click', findBest);
  $('b-new').addEventListener('click', newGraph);
  // The same button stops everything that moves on the page (see motion.js)
  const label = () => {
    pauseBtn.textContent = moving ? 'Pause motion' : 'Resume motion';
    document.documentElement.classList.toggle('still', !moving);
    dispatchEvent(new Event('motion'));
  };
  pauseBtn.addEventListener('click', () => { moving = !moving; age = Math.max(age, 99); ghosts = []; pulses = []; label(); draw(); play(); });
  new ResizeObserver(() => { const w = W; size(); if (graph && w !== W) placeStars(); draw(); }).observe(canvas);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; play(); }).observe(canvas);

  document.fonts?.ready.then(() => { placeStars(); draw(); });

  const picked = document.querySelector('input[name=depth]:checked');
  p = picked ? +picked.value : 1; ang = copyOf(START[p]);
  buildSliders(); drawCircuit(); size(); newGraph(); label(); play();
})();
