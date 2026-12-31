'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openPage, read, ROOT } = require('./helper');

const SCOPE = 'https://example.test/camping-helper/';

// 模擬一支手機：同一份快取，sw.js 可以重新啟動，網路可以切換
function phone() {
  const stores = new Map();
  const key = r => typeof r === 'string' ? r : r.url;
  const caches = {
    async open(n) {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      return {
        async match(r) { return m.get(key(r))?.clone(); },
        async put(r, res) { m.set(key(r), res); },
        async add(r) { const res = await net.fetch(r); if (!res.ok) throw new TypeError('bad'); m.set(key(r), res); }
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(n) { return stores.delete(n); }
  };
  const net = {
    mode: 'online', html: read('index.html'), delay: 0, calls: 0,
    async fetch(r) {
      net.calls++;
      const url = key(r);
      if (net.mode === 'offline') throw new TypeError('Failed to fetch');
      if (net.delay) await new Promise(res => setTimeout(res, net.delay));
      if (net.mode === 'portal') return new Response('<html><body>請登入營區 Wi-Fi</body></html>', { status: 200 });
      if (net.mode === 'cut') return new Response(net.html.slice(0, 90000), { status: 200 });
      if (net.mode === 'error') return new Response('x', { status: 503 });
      if (url === SCOPE + 'index.html') return new Response(net.html, { status: 200 });
      const f = path.join(ROOT, url.replace(SCOPE, ''));
      return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 });
    }
  };
  const told = [];
  function start() {
    const on = {};
    const self = {
      registration: { scope: SCOPE }, addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {},
      clients: { claim: async () => {}, matchAll: async () => [{ postMessage: m => told.push(m) }] }
    };
    vm.runInNewContext(read('sw.js'), { self, caches, fetch: r => net.fetch(r), Request, Response, URL, Promise, setTimeout, Error });
    const run = async (type, extra = {}) => {
      const waits = []; let reply;
      on[type]({ ...extra, waitUntil: p => waits.push(p), respondWith: p => { reply = p; } });
      const res = reply && await reply;
      return { res, done: Promise.all(waits) };
    };
    return {
      install: async () => { await (await run('install')).done; await (await run('activate')).done; },
      open: (url = SCOPE) => run('fetch', { request: { method: 'GET', mode: 'navigate', url } }),
      get: url => run('fetch', { request: { method: 'GET', mode: 'no-cors', url } }),
      check: async () => (await run('message', { data: { type: 'check-update' } })).done
    };
  }
  return { net, start, told, stores };
}
const newer = () => read('index.html').replace('<title>露營幫手</title>', '<title>露營幫手 新版</title>');

test('打開過一次之後，沒有網路也打得開，內容完整，圖示也在', async () => {
  const ph = phone();
  await ph.start().install();
  ph.net.mode = 'offline';
  const sw = ph.start(); // 手機重開，service worker 重新啟動
  for (const u of [SCOPE, SCOPE + 'index.html', SCOPE + '?x=1']) {
    const { res, done } = await sw.open(u);
    assert.equal(await res.text(), read('index.html'));
    await done;
  }
  for (const f of ['manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png']) {
    assert.equal((await sw.get(SCOPE + f)).res.status, 200, f);
  }
});

test('有網路時打開就是新版，之後離線也是新版', async () => {
  const ph = phone();
  await ph.start().install();
  ph.net.html = newer();
  assert.match(await (await ph.start().open()).res.text(), /幫手 新版/);
  ph.net.mode = 'offline';
  assert.match(await (await ph.start().open()).res.text(), /幫手 新版/);
});

test('訊號很弱時先用手機裡的，下載完再提醒有新版', async () => {
  const ph = phone();
  await ph.start().install();
  ph.net.html = newer(); ph.net.delay = 3200;
  const t = Date.now();
  const { res, done } = await ph.start().open();
  assert.doesNotMatch(await res.text(), /幫手 新版/);
  assert.ok(Date.now() - t < 3000);
  await done;
  assert.deepEqual(ph.told.map(m => m.type), ['new-version']);
  ph.net.mode = 'offline';
  assert.match(await (await ph.start().open()).res.text(), /幫手 新版/);
});

test('Wi-Fi 登入頁、錯誤頁、下載一半都不會蓋掉好的版本', async () => {
  for (const mode of ['portal', 'error', 'cut']) {
    const ph = phone();
    await ph.start().install();
    ph.net.mode = mode;
    const { res, done } = await ph.start().open();
    assert.equal(await res.text(), read('index.html'), mode);
    await done;
    ph.net.mode = 'offline';
    assert.equal(await (await ph.start().open()).res.text(), read('index.html'), mode);
  }
});

test('切回網頁時檢查新版，沒有新版就不提醒；不動別的專案的快取', async () => {
  const ph = phone();
  ph.stores.set('other-project-v1', new Map());
  ph.stores.set('camping-helper-old', new Map());
  const sw = ph.start();
  await sw.install();
  assert.deepEqual([...ph.stores.keys()].sort(), ['camping-helper-v1', 'other-project-v1']);
  await sw.check();
  assert.equal(ph.told.length, 0);
  ph.net.html = newer();
  await sw.check();
  assert.equal(ph.told.length, 1);
});

test('下載版：從磁碟直接打開，沒有網路，清單和遊戲都在，打勾重開還在', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'camp-')), '露營幫手.html');
  fs.copyFileSync(path.join(ROOT, 'index.html'), file);
  const opts = { html: fs.readFileSync(file, 'utf8'), url: pathToFileURL(file).href,
    before(w) {
      w.fetch = () => { throw new Error('不該用到網路'); };
      // jsdom 的 file: 沒有 localStorage，這裡用簡單的代替
      Object.defineProperty(w, 'localStorage', { value: { getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)) } });
    } };
  const disk = new Map();
  let p = await openPage(opts);
  assert.equal(p.$$('.game-card').length, 20);
  assert.match(p.text(), /這是下載版/);
  p.w.goTab('info');
  assert.equal(p.$('a[download]'), null);
  p.w.goTab('checklist');
  p.$$('.cl-item')[2].click();
  p = await openPage(opts);
  p.w.goTab('checklist');
  assert.equal(p.$$('.cl-done').length, 1);
  assert.deepEqual(p.errors, []);

  // 瀏覽器不給檔案存資料時，功能照樣能用，並且會提醒
  p = await openPage({ ...opts, before: undefined });
  p.w.goTab('checklist');
  p.$$('.cl-item')[2].click();
  assert.equal(p.$$('.cl-done').length, 1);
  assert.match(p.text(), /存不了資料/);
});

test('線上版有下載按鈕，網頁沒有用到外部網站的檔案', async () => {
  const p = await openPage();
  p.w.goTab('info');
  const a = p.$('a[download]');
  assert.equal(a.getAttribute('href'), 'index.html');
  assert.equal(a.getAttribute('download'), '露營幫手.html');
  const refs = p.$$('[src],link[href]').map(e => e.getAttribute('src') || e.getAttribute('href'));
  refs.forEach(r => { assert.doesNotMatch(r, /^(https?:)?\/\//); assert.ok(fs.existsSync(path.join(ROOT, r)), r); });
  const m = JSON.parse(read('manifest.webmanifest'));
  m.icons.forEach(i => assert.ok(fs.existsSync(path.join(ROOT, i.src))));
});

test('沒有執行程式的預覽畫面會說明該怎麼開', () => {
  const { JSDOM } = require('jsdom');
  const d = new JSDOM(read('index.html')).window.document;
  assert.match(d.querySelector('#app-main').textContent, /按鈕不會動/);
});
