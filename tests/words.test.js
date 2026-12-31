'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');
const fakeTime = require('./fake-time');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'C', 'D']) };
const body = p => p.$('#game-body').textContent;
const click = (p, t) => { const b = [...p.$$('#game-body button')].find(x => x.textContent.includes(t)); assert.ok(b, t); b.click(); };
const word = p => p.w.eval("WordBank.last.charades");

test('題庫：每類至少 30 題，沒有重複，也沒有打錯的格式', async () => {
  const p = await openPage();
  const D = JSON.parse(p.w.eval('JSON.stringify({ c: DATA.charades, u: DATA.undercover, e: WORD_EASY })'));
  const all = Object.values(D.c).flat();
  assert.equal(new Set(all).size, all.length);
  for (const [k, v] of Object.entries(D.c)) { assert.ok(v.length >= 30, k); v.forEach(w => assert.match(w, /^[\p{Script=Han}A-Z]{1,8}$/u, w)); }
  const pairs = Object.values(D.u).flat();
  assert.equal(new Set(pairs.map(x => [...x].sort().join('/'))).size, pairs.length);
  for (const [k, v] of Object.entries(D.u)) {
    assert.ok(v.length >= 30, k);
    v.forEach(x => assert.ok(x.length === 2 && x[0] && x[1] && x[0] !== x[1], String(x)));
    assert.equal(new Set(v.flat()).size, v.length * 2, k + ' 同一類裡不重複用同一個詞');
  }
  D.e.charades.forEach(c => assert.ok(D.c[c], c));
  D.e.undercover.forEach(c => assert.ok(D.u[c], c));
});

test('兩款都可以選好幾類，至少留一類；題目只從選到的分類出', async () => {
  const p = await openPage({ storage: PEOPLE });
  for (const [id, first] of [['charades', '動物'], ['undercover', '親子簡單']]) {
    p.w.go(id);
    const on = () => p.$$('#game-body .pill[aria-pressed=true]').map(b => b.textContent).filter(t => t.includes('✓')).map(t => t.replace('✓ ', ''));
    assert.deepEqual(on(), [...p.w.eval(`WORD_EASY.${id}`)]);
    click(p, '露營');
    assert.ok(on().some(c => c.includes('露營')));
    for (const c of on()) click(p, c);
    assert.equal(on().length, 1);
    const last = on()[0];
    click(p, first);
    if (last !== first) click(p, last);
    assert.deepEqual(on(), [first]);
    const n = p.w.eval(`DATA.${id}['${first}'].length`);
    const got = new Set(Array.from({ length: n }, () => String(p.w.eval(`WordBank.draw('${id}')`))));
    assert.equal(got.size, n, '一輪內不重複');
    const again = String(p.w.eval(`WordBank.draw('${id}')`));
    assert.ok(got.has(again));
  }
  assert.deepEqual(p.errors, []);
});

test('誰是臥底：換分類時，自己打的詞還在', async () => {
  const p = await openPage({ storage: PEOPLE });
  p.w.go('undercover');
  p.$('#uc-c1').value = '甲';
  click(p, '台灣生活');
  assert.equal(p.$('#uc-c1').value, '甲');
});

test('比手畫腳：按了才看得到題目，答對、跳過、時間到、改對錯', async () => {
  const T = fakeTime();
  const p = await openPage({ storage: PEOPLE, before: T.before });
  p.w.go('charades');
  click(p, '1 分鐘');
  click(p, '開始表演');
  assert.ok(!body(p).includes(word(p)), '還沒按不能出現');
  click(p, '答對');
  assert.ok(body(p).includes(word(p)), '沒看題目就按答對，只會翻開題目');
  assert.match(body(p), /答對 0 題/);
  p.$('#ch-card').click();
  assert.ok(!body(p).includes(word(p)), '再按一下蓋住');
  const w1 = word(p);
  click(p, '答對');
  assert.match(body(p), /答對 1 題/);
  assert.ok(!body(p).includes(word(p)) && word(p) !== w1);
  p.$('#ch-card').click();
  const w2 = word(p);
  click(p, '跳過');
  p.$('#ch-card').click();
  const w3 = word(p);
  T.advance(30000);
  assert.equal(p.$('#ch-clock').textContent, '00:30');
  T.advance(31000);
  assert.match(body(p), /時間到/);
  assert.match(body(p), /答對 1 題/);
  const rows = () => p.$$('#game-body .list-row').map(r => r.textContent.replace(/\s+/g, ' ').trim());
  assert.deepEqual(rows(), [w1 + ' ✅ 答對', w2 + ' 沒猜中', w3 + ' 沒猜中']);
  p.$$('#game-body .list-row')[2].click();
  assert.match(body(p), /答對 2 題/);
  click(p, '換下一位表演');
  assert.match(body(p), /答對 0 題/);
  p.w.go('lobby');
  assert.match(p.$('#modal-root').textContent, /要離開這一局嗎/);
  p.button('繼續玩').click();
  click(p, '提早結束');
  assert.equal(p.w.eval('AppState.activeTimers.size'), 0);
  assert.equal(p.$$('#game-body .list-row').length, 0);
  click(p, '換分類或時間');
  assert.ok(body(p).includes('題目分類'));
  assert.deepEqual(p.errors, []);
});

test('自己排過順序的人，比手畫腳會接在誰是臥底後面', async () => {
  const ids = ['ito', 'undercover', 'spyfall'];
  const p = await openPage({ storage: { camping_helper_order_v1: JSON.stringify(ids) } });
  const list = [...p.w.eval('GameOrder.list().map(g => g.id)')];
  assert.equal(list[list.indexOf('undercover') + 1], 'charades');
  assert.equal(list[0], 'ito');
});
