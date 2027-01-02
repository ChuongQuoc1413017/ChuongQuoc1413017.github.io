// Opens the site in headless Chrome. Skipped where Chrome is not installed (set CHROME to its path if needed).
const test = require('node:test'), assert = require('node:assert');
const { createServer } = require('node:http'), { spawn } = require('node:child_process'), { tmpdir } = require('node:os');
const { readFile, mkdtempSync, rmSync, existsSync } = require('node:fs'), { join } = require('node:path');
const chrome = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && existsSync(f));
const sleep = t => new Promise(r => setTimeout(r, t)), root = join(__dirname, '..');
const TYPE = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png' };

test('the page in a browser', { skip: !chrome || typeof WebSocket === 'undefined', timeout: 90000 }, async t => {
  const server = createServer((q, r) => {
    const f = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
    readFile(join(root, f), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const home = mkdtempSync(join(tmpdir(), 'page-test-'));
  const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + home, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ended = new Promise(r => browser.on('exit', r)), sockets = [];
  t.after(async () => { sockets.forEach(s => s.close()); browser.kill(); server.close(); server.closeAllConnections(); await ended; browser.stderr.destroy(); rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });
  const port = await new Promise(r => { let s = ''; browser.stderr.on('data', d => { const m = (s += d).match(/127\.0\.0\.1:(\d+)/); if (m) r(m[1]); }); });

  async function open(width, height, { features = [], script = true } = {}) {
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(), errors = []; let n = 0;
    sockets.push(ws);
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = ({ data }) => {
      const d = JSON.parse(data);
      if (d.id) { waiting.get(d.id)(d.result); waiting.delete(d.id); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description);
    };
    const send = (method, params = {}) => new Promise(r => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await send('Emulation.setEmulatedMedia', { features });
    await send('Emulation.setScriptExecutionDisabled', { value: !script });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await sleep(2500);
    const run = async f => {
      const r = await send('Runtime.evaluate', { expression: `(${f})()`, awaitPromise: true, returnByValue: true });
      assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value;
    };
    return { run, errors, close: () => send('Page.close') };
  }

  // Moving photons and the glow behind the name once made phones scroll sideways
  for (const [w, h] of [[320, 640], [390, 844], [780, 900], [1440, 900]]) await t.test(`nothing sticks out at ${w} px, and star names never touch`, async () => {
    const page = await open(w, h);
    const r = await page.run(async () => {
      const box = e => e.getBoundingClientRect(), wait = t => new Promise(r => setTimeout(r, t));
      let wide = 0, touching = 0, fewest = 99;
      for (let i = 0; i < 40; i++) {
        document.getElementById('b-new').click(); await wait(90);
        wide = Math.max(wide, document.documentElement.scrollWidth, innerWidth);
        const names = [...document.querySelectorAll('#stars a:not([hidden]) span')].map(box); fewest = Math.min(fewest, names.length);
        names.forEach((a, j) => names.slice(j + 1).forEach(b => { if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) touching++; }));
      }
      return { wide, touching, fewest };
    });
    assert.deepEqual(r, { wide: w, touching: 0, fewest: 8 }); assert.deepEqual(page.errors, []);
    await page.close();
  });

  // Titles without a constellation below them once stretched, and their bar with them, to the height of the section
  for (const w of [390, 1440]) await t.test(`both brackets of every section title are as tall as its text at ${w} px`, async () => {
    const page = await open(w, 900);
    const r = await page.run(() => [...document.querySelectorAll('h2')].filter(h => {
      const text = document.createRange(); text.selectNodeContents(h);
      const tall = text.getBoundingClientRect().height, bars = ['::before', '::after'].map(b => parseFloat(getComputedStyle(h, b).height));
      return bars.some(b => Math.abs(b - tall) > 12) || h.getBoundingClientRect().right + 20 > innerWidth;
    }).map(h => h.textContent));
    assert.deepEqual(r, []); await page.close();
  });

  await t.test('controls survive impatient use, and pausing stops everything', async () => {
    const page = await open(1440, 900);
    const r = await page.run(async () => {
      const id = x => document.getElementById(x), wait = t => new Promise(r => setTimeout(r, t)), depth = document.querySelectorAll('input[name=depth]');
      for (let i = 0; i < 20; i++) { id('b-new').click(); depth[i % 3].click(); id('b-best').click(); await wait(20); }
      depth[2].click(); depth[1].click(); await wait(2500);                          // changing the depth ends a search
      const shown = [id('s-n').textContent, id('s-m').textContent, +id('s-c').textContent > 30, id('b-best').textContent, id('circuit-note').textContent.includes('depth 2')];
      const angle = document.querySelectorAll('#sliders input'); angle.forEach(a => { a.value = 0; a.dispatchEvent(new Event('input')); });
      await wait(1200); shown.push(id('s-c').textContent);                            // no angles: every edge is cut half the time
      id('b-pause').click(); await wait(200);
      return { shown, moving: document.getAnimations().filter(a => a.playState === 'running').length, shots: id('shots').childElementCount, name: getComputedStyle(document.querySelector('h1')).opacity };
    });
    assert.deepEqual(r, { shown: ['36', '52', true, 'Find best angles', true, '26.0'], moving: 0, shots: 0, name: '1' });
    assert.deepEqual(page.errors, []); await page.close();
  });

  await t.test('nothing moves when the device asks for reduced motion', async () => {
    const page = await open(1440, 900, { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    assert.deepEqual(await page.run(() => [document.getAnimations().filter(a => a.playState === 'running').length, document.querySelectorAll('.pre').length]), [0, 0]);
    assert.deepEqual(page.errors, []); await page.close();
  });

  await t.test('without scripts the empty circuit is hidden', async () => {
    const page = await open(1440, 900, { script: false });
    assert.equal(await page.run(() => getComputedStyle(document.querySelector('.circ')).display), 'none'); await page.close();
  });
});
