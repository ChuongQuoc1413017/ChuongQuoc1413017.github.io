// Contact address shown, with a copy button, in the Contact section. Leave empty to hide it.
const EMAIL = 'chuong.nguyen1413017@gmail.com';

(() => {
  // Mobile menu
  const menu = document.querySelector('.menu'), nav = document.getElementById('nav');
  const setMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.bar')) setMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); }
  });

  // Highlight the section being read
  const links = [...nav.querySelectorAll('a')];
  const secs = links.map(a => document.querySelector(a.hash));
  const mark = () => {
    let cur = -1;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.35) cur = i; });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = secs.length - 1;
    links.forEach((a, i) => i === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  };
  addEventListener('scroll', mark, { passive: true });
  addEventListener('resize', mark);
  mark();

  // Smooth scrolling starts after loading, so links straight to a section jump there at once
  addEventListener('load', () => setTimeout(() => document.documentElement.classList.add('glide'), 300));

  // Publication filters
  const box = document.querySelector('.filters'), count = document.getElementById('count');
  const pubs = [...document.querySelectorAll('.pubs > li')];
  const heads = [...document.querySelectorAll('.year > h3')];
  const show = f => {
    let n = 0;
    // Remember where everything was, so papers can glide to their new places
    const glide = !document.documentElement.classList.contains('still');
    const was = new Map([...pubs, ...heads].filter(e => e.offsetParent).map(e => [e, e.getBoundingClientRect().top]));
    pubs.forEach(p => { p.hidden = f !== 'all' && !p.dataset.t.split(' ').includes(f); if (!p.hidden) n++; });
    document.querySelectorAll('.year').forEach(y => { y.hidden = !y.querySelector('.pubs > li:not([hidden])'); });
    count.textContent = n + (n === 1 ? ' paper' : ' papers');
    box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f));
    if (glide) [...pubs, ...heads].filter(e => e.offsetParent).forEach(e => {
      e.getAnimations().forEach(a => a.cancel());
      const from = was.get(e), d = from === undefined ? 0 : from - e.getBoundingClientRect().top;
      if (d) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
      else if (from === undefined) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
    });
  };
  box.hidden = false;
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.f); });
  show('all');

  // A copy button in every citation
  document.querySelectorAll('.cite').forEach(d => {
    const b = document.createElement('button'), text = d.querySelector('pre').textContent;
    b.type = 'button'; b.className = 'btn btn--s'; b.textContent = 'Copy BibTeX';
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
      catch { b.textContent = 'Copy failed'; }
      setTimeout(() => { b.textContent = 'Copy BibTeX'; }, 2000);
    });
    d.append(b);
  });

  // Email, only when filled in above
  if (EMAIL) {
    const a = document.getElementById('mail'), copy = document.getElementById('copy');
    a.textContent = EMAIL; a.href = 'mailto:' + EMAIL;
    document.getElementById('mailbox').hidden = false;
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(EMAIL); copy.textContent = 'Copied'; }
      catch { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy email'; }, 2000);
    });
  }
})();
