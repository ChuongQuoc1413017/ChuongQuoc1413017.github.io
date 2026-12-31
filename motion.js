/* Movement around the page: the sky, the margin constellations, scroll effects.
   Everything stops with the "Pause motion" button and stays off when the device asks for reduced motion. */
(() => {
  const root = document.documentElement;
  const still = () => root.classList.contains('still');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Sky: twinkling stars at three distances, faint links between near neighbours, and a shooting star now and then */
  const sky = document.createElement('canvas'), ctx = sky.getContext('2d');
  sky.id = 'sky'; sky.setAttribute('aria-hidden', 'true');
  document.body.prepend(sky); root.classList.add('has-sky');
  let W = 0, H = 0, stars = [], comets = [], t = 0, last = 0, raf = 0, next = 2.5;
  let mx = 0, my = 0, px = 0, py = 0;
  const TINT = ['#ffffff', '#ffffff', '#b5ecff', '#ffd9c9'], REACH = 130;
  function size() {
    const k = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
    // Phones resize when the address bar hides: keep the same stars unless the width changes
    if (w !== W || !stars.length) stars = Array.from({ length: Math.min(260, Math.round(w * h / 6500)) }, () => {
      const far = Math.random();
      return { x: Math.random(), y: Math.random(), z: far < .6 ? .04 : far < .9 ? .1 : .2, r: (far < .6 ? .6 : far < .9 ? .9 : 1.3) + Math.random() * .3,
        o: .25 + Math.random() * .4, f: .5 + Math.random() * 1.8, a: Math.random() * 6.28, c: TINT[Math.floor(Math.random() * 4)] };
    });
    W = w; H = h; sky.width = Math.round(w * k); sky.height = Math.round(h * k);
    ctx.setTransform(k, 0, 0, k, 0, 0); paint();
  }
  const wrap = (v, m) => ((v % m) + m) % m;
  function paint() {
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      const x = wrap(s.x * W + px * s.z * 90, W), y = wrap(s.y * H + py * s.z * 90 - (still() ? 0 : scrollY * s.z), H);
      ctx.globalAlpha = s.o * (.62 + .38 * Math.sin(t * s.f + s.a));
      ctx.fillStyle = s.c; ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.29); ctx.fill();
      s.px = x; s.py = y;
    }
    // Only stars at the same middle distance are linked, so links never stretch while scrolling
    ctx.strokeStyle = '#6fe8f8'; ctx.lineWidth = 1;
    const mid = stars.filter(s => s.z === .1);
    mid.forEach((a, i) => {
      for (let j = i + 1; j < mid.length; j++) {
        const b = mid[j], d = Math.hypot(a.px - b.px, a.py - b.py);
        if (d > REACH) continue;
        ctx.globalAlpha = .16 * (1 - d / REACH);
        ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); ctx.stroke();
      }
    });
    ctx.lineCap = 'round';
    for (const c of comets) {
      const f = c.age / c.life, x = c.x + c.vx * c.age, y = c.y + c.vy * c.age, tail = Math.min(c.age, .28);
      const g = ctx.createLinearGradient(x, y, x - c.vx * tail, y - c.vy * tail);
      g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffc7b3'); g.addColorStop(1, 'rgba(255,199,179,0)');
      ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, f)) * c.o;
      ctx.strokeStyle = g; ctx.lineWidth = c.w;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - c.vx * tail, y - c.vy * tail); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    raf = 0;
    if (still()) return;
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; t += dt;
    px += (mx - px) * .05; py += (my - py) * .05;
    if (t > next) {
      next = t + 5 + Math.random() * 6;
      const dir = Math.random() < .5 ? -1 : 1, v = 420 + Math.random() * 260;
      comets.push({ x: W * (.5 - dir * (.1 + Math.random() * .35)), y: H * Math.random() * .35, vx: dir * v, vy: v * .42, age: 0, life: 1.1, w: 1.8, o: .85 });
    }
    comets.forEach(c => { c.age += dt; }); comets = comets.filter(c => c.age < c.life);
    paint(); raf = requestAnimationFrame(frame);
  }
  const run = () => { if (!still() && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  addEventListener('resize', size);
  addEventListener('motion', () => { if (still()) { comets = []; paint(); showAll(); } run(); });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = .5 - e.clientX / W; my = .5 - e.clientY / H; } }, { passive: true });

  /* Margin constellations: one line per pair of stars, drawn in turn when they come into view */
  const figures = [...document.querySelectorAll('.stars')];
  figures.forEach(svg => {
    const path = svg.querySelector('path'), lines = path.getAttribute('d').match(/M[^M]+/g);
    path.replaceWith(...lines.map((d, i) => {
      const p = path.cloneNode(); p.setAttribute('d', d); p.setAttribute('pathLength', 1); p.style.setProperty('--i', i); return p;
    }));
    svg.querySelectorAll('circle').forEach((c, i) => c.style.setProperty('--i', i));
  });
  const redraw = svg => { svg.classList.remove('on'); svg.getBoundingClientRect(); svg.classList.add('on'); };
  let waiting = [], showAll = () => {};
  if (!reduce && 'IntersectionObserver' in window) {
    figures.forEach(s => s.classList.add('wait'));
    const seen = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { seen.unobserve(e.target); e.target.classList.add('on'); }
    }), { threshold: .35 });
    figures.forEach(s => seen.observe(s));

    /* Entries rise into place the first time they are scrolled to */
    waiting = [...document.querySelectorAll('.sec h2,.big,.cards li,.path li,.pubs>li,.tools li,.rows li,.two>div,.mail')]
      .filter(el => el.getBoundingClientRect().top > innerHeight);
    waiting.forEach(el => el.classList.add('pre'));
    const enter = new IntersectionObserver(es => es.filter(e => e.isIntersecting).forEach((e, i) => {
      enter.unobserve(e.target); e.target.classList.remove('pre');
      if (!still()) e.target.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }],
        { duration: 650, delay: Math.min(i, 5) * 80, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
    }), { rootMargin: '0px 0px -6% 0px' });
    waiting.forEach(el => enter.observe(el));
    showAll = () => { waiting.forEach(el => el.classList.remove('pre')); figures.forEach(s => s.classList.add('on')); };
  }

  /* Choosing a named star sends a comet down the page and redraws the constellation it leads to */
  document.getElementById('stars').addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || still()) return;
    const r = a.getBoundingClientRect(), dir = r.left > W / 2 ? -1 : 1;
    comets.push({ x: r.left, y: r.top, vx: dir * 260, vy: 760, age: 0, life: 1, w: 3, o: 1 });
    document.querySelectorAll(a.hash + ' .stars').forEach(s => setTimeout(() => redraw(s), 650));
  });

  /* Reading progress along the header, and light running down the Path timeline */
  const bar = document.querySelector('.bar'), steps = [...document.querySelectorAll('.path li>div')];
  let queued = false;
  function scrolled() {
    queued = false;
    bar.style.setProperty('--read', Math.min(1, scrollY / Math.max(1, root.scrollHeight - innerHeight)).toFixed(4));
    const line = innerHeight * .6, tops = steps.map(s => s.getBoundingClientRect());
    steps.forEach((s, i) => {
      const f = Math.max(0, Math.min(1, (line - tops[i].top) / tops[i].height));
      s.style.setProperty('--fill', f.toFixed(3)); s.classList.toggle('lit', f > 0);
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(scrolled); } };
  addEventListener('scroll', queue, { passive: true }); addEventListener('resize', queue);

  size(); scrolled(); run();
})();
