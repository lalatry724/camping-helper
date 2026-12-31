'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'B', 'C']) };
const options = p => p.$$('.wh-opt').map(o => (o.classList.contains('on') ? '✓' : '·') + o.querySelector('.wh-name').textContent);
const tap = (p, i) => p.$$('.wh-toggle')[i].click();

// 假時鐘，轉盤不用真的等 3.8 秒；同時記下轉盤上畫了哪些字
async function open(storage) {
  let now = 0;
  let queue = [];
  const drawn = [];
  const p = await openPage({
    storage,
    before(w) {
      w.performance.now = () => now;
      w.requestAnimationFrame = fn => queue.push(fn);
      const ctx = new Proxy({}, { get: (t, k) => k === 'fillText' ? x => drawn.push(x) : k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
      w.HTMLCanvasElement.prototype.getContext = () => ctx;
    }
  });
  p.spin = () => {
    p.$('#wh-spin-btn').click();
    while (queue.length) {
      const q = queue;
      queue = [];
      now += 100;
      q.forEach(fn => fn(now));
    }
    return p.$('#wh-result').textContent.replace('🎉 ', '');
  };
  p.labels = () => drawn.slice(drawn.lastIndexOf('GO', drawn.length - 2) + 1).filter(x => x !== 'GO');
  p.button('🎡 轉盤').click();
  return p;
}

test('取消勾選的人留在清單，但不在轉盤上，也不會被轉到；再勾就回來', async () => {
  const p = await open(PEOPLE);
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '✓C']);
  assert.deepEqual(p.labels(), ['A', 'B', 'B', 'C']);
  tap(p, 0);
  tap(p, 1);
  assert.deepEqual(options(p), ['·A', '·B', '✓B', '✓C']);
  assert.deepEqual(p.labels(), ['B', 'C']);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(p.spin());
  assert.deepEqual([...seen].sort(), ['B', 'C']);
  tap(p, 0);
  assert.deepEqual(p.labels(), ['A', 'B', 'C']);
  assert.deepEqual([...p.w.eval('AppState.players')], ['A', 'B', 'B', 'C'], '不能改到露營名單');
  assert.deepEqual(p.errors, []);
});

test('可以一次新增多個選項，只有自己加的能刪；離開再回來和重開都記得', async () => {
  let p = await open(PEOPLE);
  tap(p, 3);
  p.$('#wh-new').value = '小狗　 鄰居 ';
  p.button('＋ 新增').click();
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '·C', '✓小狗', '✓鄰居']);
  assert.equal(p.$$('.wh-del').length, 2);
  p.$('[aria-label="刪除 小狗"]').click();
  p.w.go('lobby');
  p.button('🎡 轉盤').click();
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '·C', '✓鄰居']);
  p = await open(p.storage());
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '·C', '✓鄰居']);
  assert.deepEqual([...p.w.eval('AppState.players')], ['A', 'B', 'B', 'C']);
  // 名單多了一個人，轉盤跟著多，原本沒勾的還是沒勾
  p.w.eval("Roster.open(); Roster.members.push({ name: 'D', on: true }); Modal.close()");
  p.w.go('wheel');
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '·C', '✓D', '✓鄰居']);
});

test('全不勾、只勾 1 個不能轉；全勾恢復', async () => {
  const p = await open(PEOPLE);
  p.button('全不勾').click();
  assert.equal(p.$('#wh-spin-btn').disabled, true);
  p.$('#wh-canvas').click();
  assert.equal(p.$('#wh-result').textContent, '');
  tap(p, 2);
  assert.equal(p.$('#wh-spin-btn').disabled, true);
  p.button('全勾').click();
  assert.match(p.$('#wh-spin-btn').textContent, /4 個/);
  assert.deepEqual(p.errors, []);
});

test('其他清單可以刪選項再恢復，各清單的勾選互不影響', async () => {
  const p = await open(PEOPLE);
  tap(p, 0);
  p.button('誰去洗碗收帳').click();
  assert.equal(options(p).length, 6);
  p.$('[aria-label="刪除 洗碗大隊"]').click();
  assert.equal(options(p).length, 5);
  p.button('恢復預設').click();
  assert.equal(options(p).length, 6);
  p.button('下一款玩啥').click();
  const games = options(p);
  assert.ok(games.length >= 2 && games.length <= 8);
  tap(p, 0);
  assert.equal(options(p)[0], games[0].replace('✓', '·'), '勾選時不能重新挑一批');
  p.button('這次的人').click();
  assert.deepEqual(options(p), ['·A', '✓B', '✓B', '✓C']);
  assert.deepEqual(p.errors, []);
});

test('轉的時候不能改選項，選項太多會提醒，壞掉的存檔不影響', async () => {
  let p = await open({ ...PEOPLE, camping_helper_wheel_v1: '{"list":"x","saved":{"players":{"off":5,"added":[1,"好"]}}}' });
  assert.deepEqual(options(p), ['✓A', '✓B', '✓B', '✓C', '✓好']);
  p.$('#wh-spin-btn').click();
  tap(p, 0);
  assert.equal(options(p)[0], '✓A');
  p = await open(PEOPLE);
  p.$('#wh-new').value = Array.from({ length: 40 }, (_, i) => 'x' + i).join(' ');
  p.button('＋ 新增').click();
  assert.match(p.$('#modal-root').textContent, /最多放 40 個/);
  assert.equal(options(p).length, 4);
  p.w.eval('Modal.close()');
  p.$('#wh-new').value = '<b>x</b>';
  p.button('＋ 新增').click();
  assert.equal(p.$('.wh-options b'), null);
  assert.deepEqual(p.errors, []);
});
