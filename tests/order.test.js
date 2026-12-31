'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, read } = require('./helper');

const home = p => p.$$('#lobby-grid .game-card .font-extrabold').map(e => e.textContent);
const rows = p => p.$$('.ord-row').map(r => r.dataset.id);
const row = (p, id) => p.$(`.ord-row[data-id="${id}"]`);
const back = p => p.$('#btn-back').click();

test('預設順序第一款是誰是臥底，22 款都在', async () => {
  const p = await openPage();
  assert.equal(home(p)[0], '誰是臥底');
  assert.equal(new Set(home(p)).size, 22);
  assert.equal(p.storage().camping_helper_order_v1, undefined, '沒調整過就不存');
});

test('編輯頁條列所有遊戲的資料，不受主頁篩選影響', async () => {
  const p = await openPage();
  p.w.eval("GameFilter.set('kids', true)");
  p.button('編輯遊戲').click();
  assert.equal(rows(p).length, 22);
  for (const g of p.w.eval('GAME_LIST')) {
    const t = row(p, g.id).textContent;
    assert.ok(t.includes(g.name) && t.includes(g.people[0] + '') && t.includes(g.type) && t.includes(g.level), g.id);
    assert.ok(t.includes(g.props.length ? '要' + g.props.join('、') : '不用道具'), g.id);
    assert.ok(t.includes(g.kids ? '親子友善' : '比較適合大人'), g.id);
  }
  assert.deepEqual(p.errors, []);
});

test('▲▼ 和數字都能調整，主頁跟著變，重新打開還在', async () => {
  let p = await openPage();
  const names = Object.fromEntries(p.w.eval('GAME_LIST').map(g => [g.id, g.name]));
  p.w.go('edit');
  const start = rows(p);
  assert.ok(row(p, start[0]).querySelectorAll('.ord-btn')[0].disabled);
  assert.ok(row(p, start.at(-1)).querySelectorAll('.ord-btn')[1].disabled);
  row(p, start[0]).querySelectorAll('.ord-btn')[1].click();
  assert.deepEqual(rows(p).slice(0, 3), [start[1], start[0], start[2]]);
  row(p, start[2]).querySelectorAll('.ord-btn')[0].click();
  assert.deepEqual(rows(p).slice(0, 3), [start[1], start[2], start[0]]);
  const sel = row(p, start.at(-1)).querySelector('.ord-num');
  sel.value = '0';
  sel.dispatchEvent(new p.w.Event('change'));
  assert.equal(rows(p)[0], start.at(-1));
  const order = rows(p);
  assert.equal(new Set(order).size, 22);
  back(p);
  assert.deepEqual(home(p), order.map(id => names[id]));
  p = await openPage({ storage: p.storage() });
  assert.deepEqual(home(p), order.map(id => names[id]));
  assert.deepEqual(p.errors, []);
});

test('按住 ≡ 拖曳可以換位置，放開才存', async () => {
  const p = await openPage();
  p.w.go('edit');
  // 模擬畫面沒有真的排版，這裡假設每列高 100
  p.w.HTMLElement.prototype.getBoundingClientRect = function () {
    const i = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0;
    return { top: 200 + i * 100, height: 100 };
  };
  p.w.scrollBy = () => {};
  const start = rows(p);
  const fire = (el, type, y, id = 1) => {
    const e = new p.w.Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { clientY: y, pointerId: id, button: 0 });
    el.dispatchEvent(e);
  };
  const dragged = row(p, start[0]);
  fire(dragged.querySelector('.ord-grip'), 'pointerdown', 250);
  fire(p.w.document, 'pointermove', 900, 2);
  assert.deepEqual(rows(p), start, '別的手指不影響');
  fire(p.w.document, 'pointermove', 560);
  assert.deepEqual(rows(p).slice(0, 4), [start[1], start[2], start[3], start[0]]);
  assert.equal(p.storage().camping_helper_order_v1, undefined);
  fire(p.w.document, 'pointermove', 340);
  fire(p.w.document, 'pointerup', 340);
  assert.deepEqual(rows(p).slice(0, 3), [start[1], start[0], start[2]]);
  assert.deepEqual(JSON.parse(p.storage().camping_helper_order_v1), rows(p));
  fire(p.w.document, 'pointermove', 900);
  assert.equal(rows(p)[1], start[0], '放開後不再移動');
  assert.deepEqual(p.errors, []);
});

test('恢復預設順序要先確認，之後不留紀錄', async () => {
  const p = await openPage();
  p.w.go('edit');
  const start = rows(p);
  assert.ok(p.button('恢復預設順序').disabled);
  row(p, start[5]).querySelectorAll('.ord-btn')[0].click();
  p.button('恢復預設順序').click();
  assert.notDeepEqual(rows(p), start);
  p.$('#modal-root .btn-primary').click();
  assert.deepEqual(rows(p), start);
  assert.equal(p.storage().camping_helper_order_v1, undefined);
});

test('排過順序後新增或刪掉遊戲，其他的順序不變', async () => {
  let p = await openPage();
  const ids = [...p.w.eval('GAME_LIST').map(g => g.id)].reverse();
  const old = ids.filter(id => id !== 'ito');
  p = await openPage({ storage: { camping_helper_order_v1: JSON.stringify(['gone', ...old, old[0]]) } });
  p.w.go('edit');
  assert.deepEqual(rows(p).filter(id => id !== 'ito'), old);
  assert.equal(rows(p).length, 22);
  assert.equal(rows(p)[rows(p).indexOf('incan_gold') + 1], 'ito', '接在預設的前一款後面');
  p = await openPage({ storage: { camping_helper_order_v1: '{壞掉' } });
  assert.equal(home(p)[0], '誰是臥底');
  assert.deepEqual(p.errors, []);
});
