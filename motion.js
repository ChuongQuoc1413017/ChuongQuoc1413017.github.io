/* Movement around the page: the sky, the margin constellations, scroll effects.
   Everything stops with the "Pause motion" button and stays off when the device asks for reduced motion. */
(() => {
  const root = document.documentElement;
  const still = () => root.classList.contains('still');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Sky: twinkling stars at three distances, faint links between near neighbours, and shooting stars */
  const sky = document.createElement('canvas'), ctx = sky.getContext('2d');
  sky.id = 'sky'; sky.setAttribute('aria-hidden', 'true');
  document.body.prepend(sky); root.classList.add('has-sky');
  // Shooting stars are small elements moved by the graphics card, so they never cause the sky to be redrawn
  const shots = document.createElement('div');
  shots.id = 'shots'; shots.setAttribute('aria-hidden', 'true'); sky.after(shots);
  let W = 0, H = 0, stars = [], links = [], t = 0, last = 0, raf = 0, next = 2.5;
  let mx = 0, my = 0, px = 0, py = 0;
  const TINT = ['#ffffff', '#ffffff', '#b5ecff', '#ffd9c9'], REACH = 130;
  const TAIL = ['255,199,179', '163,224,242', '255,227,163'];      // peach, pale blue, cream
  // The glow of a large star, drawn once: a round halo and four fading rays
  const flare = document.createElement('canvas'); flare.width = flare.height = 64;
  {
    const f = flare.getContext('2d'), fade = (w, h, o) => {
      const g = f.createRadialGradient(0, 0, 0, 0, 0, 32); g.addColorStop(0, `rgba(214,238,255,${o})`); g.addColorStop(1, 'rgba(214,238,255,0)');
      f.setTransform(w, 0, 0, h, 32, 32); f.fillStyle = g; f.beginPath(); f.arc(0, 0, 32, 0, 6.29); f.fill();
    };
    fade(.6, .6, .5); fade(1, .05, .9); fade(.05, 1, .9);
  }
  function size() {
    // Stars are soft points: a modest resolution looks the same and needs far less graphics memory
    const k = Math.min(devicePixelRatio || 1, 1.25), w = innerWidth, h = innerHeight;
    // Phones resize when the address bar hides: keep the same stars unless the width changes
    if (w !== W || !stars.length) {
      const count = Math.min(780, Math.round(w * h / 1750));
      let linked = Math.min(75, Math.round(w * h / 17000));
      stars = Array.from({ length: count }, (_, i) => {
        // A third of the stars gather in a slanted band, like the Milky Way; a few are large and bright
        const band = i % 3 === 0, x = Math.random(), spread = (Math.random() + Math.random() + Math.random() - 1.5) * .3;
        const big = !band && Math.random() < .035, mid = !band && !big && linked-- > 0;
        // On wide screens the large ones keep to the margins, away from the text
        const edge = Math.random() * .13;
        return { x: big && w > 1000 ? (Math.random() < .5 ? edge : 1 - edge) : x, y: band ? .78 - x * .55 + spread : Math.random(), z: big ? .2 : mid ? .1 : .04,
          r: big ? 1.5 + Math.random() * .5 : mid ? 1 + Math.random() * .3 : .45 + Math.random() * .5, big,
          o: (big ? .6 : .32) + Math.random() * .4, f: .5 + Math.random() * 1.8, a: Math.random() * 6.28, c: TINT[Math.floor(Math.random() * 4)] };
      }).sort((a, b) => a.c < b.c ? -1 : a.c > b.c ? 1 : 0);      // same colours together: fewer changes while drawing
    }
    W = w; H = h; sky.width = Math.round(w * k); sky.height = Math.round(h * k);
    // Only stars at the same middle distance are linked: they move together, so the pairs never change
    const mid = stars.filter(s => s.z === .1), around = (d, m) => Math.min(Math.abs(d), m - Math.abs(d));
    links = [];
    mid.forEach((a, i) => mid.slice(i + 1).forEach(b => {
      const d = Math.hypot(around(a.x - b.x, 1) * W, around(a.y - b.y, 1) * H);
      if (d < REACH) links.push({ a, b, o: .13 * (1 - d / REACH) });
    }));
    ctx.setTransform(k, 0, 0, k, 0, 0); paint();
  }
  const wrap = (v, m) => ((v % m) + m) % m;
  function paint() {
    ctx.clearRect(0, 0, W, H);
    const down = still() ? 0 : scrollY;
    let colour = '';
    for (const s of stars) {
      const x = wrap(s.x * W + px * s.z * 90, W), y = wrap(s.y * H + py * s.z * 90 - down * s.z, H);
      ctx.globalAlpha = s.o * (.62 + .38 * Math.sin(t * s.f + s.a));
      if (s.c !== colour) ctx.fillStyle = colour = s.c;
      if (s.r < .95) ctx.fillRect(x - s.r * .88, y - s.r * .88, s.r * 1.76, s.r * 1.76);      // about a pixel: a square looks round
      else { ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.29); ctx.fill(); }
      if (s.big) {                                            // soft halo and a small cross of light
        const d = s.r * 7; ctx.globalAlpha *= W > 1000 ? .9 : .45;
        ctx.drawImage(flare, x - d, y - d, d * 2, d * 2);
      }
      s.px = x; s.py = y;
    }
    ctx.strokeStyle = '#a3e0f2'; ctx.lineWidth = 1;
    for (const { a, b, o } of links) {
      if (Math.abs(a.px - b.px) > REACH || Math.abs(a.py - b.py) > REACH) continue;      // split by the edge of the screen
      ctx.globalAlpha = o; ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // One shooting star: a thin streak whose bright end leads
  function shoot({ x, y, vx, vy, life, w, o, c = TAIL[0], wait = 0 }) {
    const el = document.createElement('i'), turn = Math.atan2(vy, vx), long = Math.hypot(vx, vy) * .28;
    el.style.cssText = `width:${long.toFixed()}px;height:${w.toFixed(1)}px;margin-left:${-long.toFixed()}px;background:linear-gradient(90deg,rgba(${c},0),rgb(${c}) 75%,#fff)`;
    shots.append(el);
    const at = (f, s) => `translate(${x + vx * life * f}px,${y + vy * life * f}px) rotate(${turn}rad) scaleX(${s})`;
    el.animate([{ transform: at(0, 0), opacity: 0 }, { transform: at(.28, 1), opacity: o * .8 }, { transform: at(.55, 1), opacity: o }, { transform: at(1, 1), opacity: 0 }],
      { duration: life * 1000, delay: wait * 1000, fill: 'backwards' }).onfinish = () => el.remove();
  }
  function frame(now) {
    raf = 0;
    if (still()) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return;                              // slow twinkling needs about 30 pictures a second, not 60 or 120
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; t += dt;
    px += (mx - px) * .1; py += (my - py) * .1;
    if (t > next) {
      // One every couple of seconds, and now and then a small shower in the same direction
      next = t + 1.2 + Math.random() * 2.2;
      const dir = Math.random() < .5 ? -1 : 1, slope = .3 + Math.random() * .35, shower = Math.random() < .2 ? 4 : 1;
      for (let i = 0; i < shower; i++) {
        const v = 380 + Math.random() * 320, near = Math.random();
        shoot({ x: W * (.5 - dir * (Math.random() * .6 - .05)), y: H * Math.random() * .6, vx: dir * v, vy: v * slope,
          wait: i * .22, life: .9 + Math.random() * .5, w: 1 + near * 1.2, o: .45 + near * .45, c: TAIL[Math.floor(Math.random() * 3)] });
      }
    }
    paint();
  }
  const run = () => { if (!still() && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  addEventListener('resize', size);
  addEventListener('motion', () => { if (still()) { shots.replaceChildren(); paint(); showAll(); } run(); });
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
    // Nothing keeps twinkling or flowing while it is off the screen
    const near = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('away', !e.isIntersecting)));
    [...figures, ...document.querySelectorAll('.circ,h1')].forEach(el => near.observe(el));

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
    shoot({ x: r.left, y: r.top, vx: dir * 260, vy: 760, life: 1, w: 3, o: 1 });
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
