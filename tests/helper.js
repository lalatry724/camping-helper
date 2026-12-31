'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// 打開網頁。storage 是上次關掉時手機裡的 localStorage 內容。
function openPage({ html = read('index.html'), url = 'https://example.test/camping-helper/', storage = {}, before } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(e.detail || e));
  const dom = new JSDOM(html, {
    url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      w.scrollTo = () => {};
      const ctx = new Proxy({}, { get: (t, k) => k in t ? t[k] : () => ({ addColorStop() {}, width: 10 }), set: (t, k, v) => { t[k] = v; return true; } });
      w.HTMLCanvasElement.prototype.getContext = () => ctx;
      w.navigator.vibrate = () => true;
      if (before) before(w);
    }
  });
  const w = dom.window;
  const ready = new Promise(r => w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r()));
  return ready.then(() => ({
    dom, w, errors,
    $: s => w.document.querySelector(s),
    $$: s => [...w.document.querySelectorAll(s)],
    text: () => w.document.body.textContent,
    button: t => [...w.document.querySelectorAll('button')].find(b => b.textContent.includes(t)),
    storage: () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)]))
  }));
}
module.exports = { openPage, read, ROOT };
