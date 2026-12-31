'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'C', 'D', 'E']) };
const players = p => [...p.w.eval('AppState.players')];
const tick = (p, i) => p.$$('.ros-tick')[i].click();
const chips = p => p.$$('#app-main .chip').map(c => c.textContent);

test('舊名單升級後全部有勾；沒勾的留在名單裡，不出現在主頁和遊戲，重開還記得', async () => {
  let p = await openPage({ storage: PEOPLE });
  assert.deepEqual(players(p), ['A', 'B', 'C', 'D', 'E']);
  p.button('編輯名單').click();
  assert.ok(p.$$('.ros-tick').every(b => b.getAttribute('aria-checked') === 'true'));
  tick(p, 1);
  tick(p, 3);
  assert.deepEqual(players(p), ['A', 'B', 'C', 'D', 'E'], '關掉才套用');
  p.button('完成，這一局 3 人').click();
  assert.deepEqual(chips(p), ['A', 'C', 'E']);
  assert.match(p.$('#app-main').textContent, /3 人，共 5 人/);
  assert.equal(p.$('#header-player-count').textContent, '3人');
  assert.ok(p.$('select[aria-label="人數"]').textContent.includes('目前 3 人'));
  p = await openPage({ storage: p.storage() });
  assert.deepEqual(chips(p), ['A', 'C', 'E']);
  p.w.go('wheel');
  assert.deepEqual(p.$$('.wh-name').map(e => e.textContent), ['A', 'C', 'E']);
  p.w.go('draw');
  assert.deepEqual([...p.w.eval('Draw.pool()')], ['A', 'C', 'E']);
  p.w.eval("PassReveal.start = (r, o) => { window.dealt = o.players; }; navigateTo('spyfall'); _g.start()");
  assert.deepEqual([...p.w.dealt], ['A', 'C', 'E']);
  p.w.go('lobby');
  p.button('編輯名單').click();
  p.button('全勾').click();
  p.$('[aria-label="關閉"]').click();
  assert.deepEqual(chips(p), ['A', 'B', 'C', 'D', 'E'], '按 ✕ 也會套用');
  assert.deepEqual(p.errors, []);
});

test('至少要勾 2 人：不夠時不能按完成，硬關掉就回到原本的勾選', async () => {
  const p = await openPage({ storage: PEOPLE });
  p.button('編輯名單').click();
  tick(p, 0);
  p.button('完成').click();
  p.button('編輯名單').click();
  p.button('全不勾').click();
  assert.ok(p.button('至少要勾 2 個人').disabled);
  tick(p, 2);
  assert.ok(p.button('至少要勾 2 個人').disabled);
  p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.deepEqual(players(p), ['B', 'C', 'D', 'E']);
  // 存檔裡沒有人有勾，或壞掉
  let q = await openPage({ storage: { camping_helper_members_v1: JSON.stringify([{ name: 'X', on: false }, { name: 'Y', on: false }]) } });
  assert.deepEqual(players(q), ['X', 'Y']);
  q = await openPage({ storage: { ...PEOPLE, camping_helper_members_v1: '[1,null,{"name":""}]' } });
  assert.deepEqual(players(q), ['A', 'B', 'C', 'D', 'E']);
});

test('快速 N 人不會刪掉取好名字的人；清空要按兩次；同名的人各自勾選', async () => {
  const p = await openPage({ storage: { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'B', 'C', 'D']) } });
  p.button('編輯名單').click();
  tick(p, 0);
  tick(p, 2);
  p.button('快速 4 人').click();
  assert.deepEqual(p.w.eval('JSON.stringify(Roster.members.map(m => m.name + (m.on ? 1 : 0)))'), '["A1","B1","B0","C1","D1"]');
  p.button('快速 8 人').click();
  assert.equal(p.w.eval('Roster.ticked().length'), 8);
  assert.equal(p.w.eval('Roster.members.length'), 8);
  p.button('清空重來').click();
  assert.ok(p.$('input[value="A"]'), '第一次只是詢問');
  p.button('再按一次').click();
  assert.equal(p.w.eval('Roster.ticked()[0]'), '玩家 1');
});

test('玩到一半打開名單，沒有改就不會重開這一局；去別的頁面會套用', async () => {
  const p = await openPage({ storage: PEOPLE });
  p.w.go('campfire_king');
  p.$('#app-main').insertAdjacentHTML('beforeend', '<i id="mark"></i>');
  p.w.eval('openRosterModal(); Modal.close()');
  assert.ok(p.$('#mark'));
  p.w.eval('openRosterModal()');
  tick(p, 0);
  p.w.navigateTo('lobby');
  assert.deepEqual(chips(p), ['B', 'C', 'D', 'E']);
  assert.equal(p.w.eval('AppState.currentView'), 'lobby');
  p.w.go('undercover');
  p.w.eval('openRosterModal()');
  p.button('全不勾').click();
  tick(p, 0);
  tick(p, 1);
  p.button('完成，這一局 2 人').click();
  assert.match(p.$('#app-main').textContent, /至少需 3 人/);
  assert.deepEqual(p.errors, []);
});
