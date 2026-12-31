// 離線用的 Service Worker。
// 做法：整個網頁就是 index.html 一個檔案，手機上永遠留一份。
//  - 有網路：先抓最新版，抓到就顯示並換掉手機上那份。
//  - 沒網路、訊號太弱（超過 2.5 秒）或抓到的不是這個網頁：用手機上那份。
// 所以更新網頁只要推新的 index.html，不必改這個檔案的版本號。
// 清單打勾和玩家名單存在 localStorage，這裡完全不會碰到。
'use strict';

const CACHE_PREFIX = 'camping-helper-';
const CACHE = CACHE_PREFIX + 'v1';
const PAGE = new URL('./index.html', self.registration.scope).href;
const ROOT = new URL('./', self.registration.scope).href;
const ASSETS = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
].map(p => new URL(p, self.registration.scope).href);
const PAGE_MARK = 'name="camping-helper-page"';
const SLOW_MS = 2500;

function pageResponse(text) {
  return new Response(text, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// 抓最新的網頁。登入頁、錯誤頁、只下載到一半的內容都不收，免得蓋掉好的那份。
async function fetchPage() {
  const res = await fetch(PAGE, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  if (!text.includes(PAGE_MARK) || !text.trimEnd().endsWith('</html>')) {
    throw new Error('抓到的內容不是這個網頁');
  }
  return text;
}

async function refreshPage() {
  const text = await fetchPage();
  const cache = await caches.open(CACHE);
  const old = await cache.match(PAGE);
  const oldText = old ? await old.text() : null;
  if (text !== oldText) await cache.put(PAGE, pageResponse(text));
  return { text, changed: oldText !== null && oldText !== text };
}

async function tellPages(message) {
  const pages = await self.clients.matchAll({ type: 'window' });
  pages.forEach(p => p.postMessage(message));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await refreshPage();
    const cache = await caches.open(CACHE);
    // 圖示抓不到也不影響離線使用
    await Promise.all(ASSETS.map(url => cache.add(new Request(url, { cache: 'no-cache' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // 同一個 github.io 網址下可能有別的專案，只清自己的舊快取
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(CACHE_PREFIX) && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function openPage(event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(PAGE);
  const fresh = refreshPage();
  if (!saved) {
    try { return pageResponse((await fresh).text); } catch (e) { return fetch(event.request); }
  }
  let usedSaved = false;
  event.waitUntil(fresh.then(r => {
    if (usedSaved && r.changed) return tellPages({ type: 'new-version' });
  }).catch(() => {}));
  const slow = new Promise(resolve => setTimeout(() => resolve(null), SLOW_MS));
  const result = await Promise.race([fresh.catch(() => null), slow]);
  if (result) return pageResponse(result.text);
  usedSaved = true;
  return saved;
}

async function openAsset(event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(event.request.url);
  const fresh = fetch(event.request.url, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await cache.put(event.request.url, res.clone());
    return res;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url.split(/[?#]/)[0];
  if (event.request.mode === 'navigate' && (url === ROOT || url === PAGE)) {
    event.respondWith(openPage(event));
  } else if (ASSETS.includes(url)) {
    event.respondWith(openAsset(event));
  }
});

// 從背景切回來時，網頁會請我們看一下有沒有新版本
self.addEventListener('message', event => {
  if (!event.data || event.data.type !== 'check-update') return;
  event.waitUntil(refreshPage().then(r => {
    if (r.changed) return tellPages({ type: 'new-version' });
  }).catch(() => {}));
});
