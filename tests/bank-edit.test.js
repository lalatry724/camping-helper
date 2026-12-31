'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'C', 'D']) };
const main = p => p.$('#app-main').textContent.replace(/\s+/g, ' ');
const modal = p => p.$('#modal-root').textContent;
const btn = (p, t) => { const b = [...p.$$('#modal-root button'), ...p.$$('#app-main button')].find(x => x.textContent.includes(t)); assert.ok(b, '找不到 ' + t); return b; };
const chip = (p, t) => p.$$('.wh-opt').find(o => o.querySelector('.wh-name').childNodes[0].textContent === t);
const add = (p, a, b) => { p.$('#wd-a').value = a; if (b !== undefined) p.$('#wd-b').value = b; p.$$('#app-main button').find(x => x.textContent === '＋ 新增').click(); };
const enter = async (id = 'charades', storage = PEOPLE) => { const p = await openPage({ storage }); p.w.go(id); btn(p, '編輯題庫').click(); return p; };
const pool = (p, k = 'charades') => JSON.parse(p.w.eval(`JSON.stringify(WordBank.pool('${k}').map(wordKey))`));
// 「＋ 新增」和「＋ 新增分類」分開
const addCat = (p, name) => { btn(p, '新增分類').click(); p.$('#wd-cat-new').value = name; [...p.$$('#modal-root button')].find(b => b.textContent === '新增').click(); };

test('隱藏內建題目：不會出，重新打開還記得，再勾就回來；返回會回到原本的遊戲', async () => {
  let p = await enter();
  assert.equal(p.w.eval('AppState.currentView'), 'words');
  assert.match(main(p), /41／41/);
  chip(p, '啄木鳥').querySelector('.wh-toggle').click();
  assert.match(main(p), /40／41/);
  assert.equal(chip(p, '啄木鳥').querySelectorAll('.wh-del').length, 0, '內建的不能刪');
  p = await openPage({ storage: p.storage() });
  assert.ok(!pool(p).includes('啄木鳥') && !pool(p, 'relay').includes('啄木鳥'));
  p.w.go('charades');
  assert.match(main(p), /共 122 題/);
  btn(p, '編輯題庫').click();
  chip(p, '啄木鳥').querySelector('.wh-toggle').click();
  assert.ok(pool(p).includes('啄木鳥'));
  p.$('#btn-back').click();
  assert.equal(p.w.eval('AppState.currentView'), 'charades');
  p.$('#btn-back').click();
  assert.equal(p.w.eval('AppState.currentView'), 'lobby');
  assert.deepEqual(p.errors, []);
});

test('新增：一次多個、重複會說、本來隱藏的會勾回來；可以修改和刪除；超級比一比也會出', async () => {
  let p = await enter();
  chip(p, '青蛙').querySelector('.wh-toggle').click();
  add(p, '穿山甲 水豚　穿山甲  大象 青蛙 <b>怪</b>');
  assert.ok(chip(p, '穿山甲') && chip(p, '水豚') && chip(p, '<b>怪< b>'));
  assert.match(main(p), /加了 3 題/);
  assert.equal(p.$('.wh-opt .wh-name').textContent, '穿山甲', '自己加的排前面');
  assert.match(main(p), /已經有了，沒有重複加：「大象」（動物）/);
  assert.match(main(p), /勾回來了：「青蛙」/);
  assert.equal(p.$('#wd-list b'), null);
  p = await openPage({ storage: p.storage() });
  assert.ok(pool(p).includes('水豚') && pool(p, 'relay').includes('水豚') && pool(p).includes('青蛙'));
  p.w.go('act_relay');
  btn(p, '編輯題庫').click();
  chip(p, '水豚').querySelector('[aria-label^=修改]').click();
  p.$('#wd-edit-0').value = '大象';
  btn(p, '改好了').click();
  assert.match(modal(p), /「大象」已經在「動物」裡了/);
  p.$('#wd-edit-0').value = '水獺';
  btn(p, '改好了').click();
  assert.ok(chip(p, '水獺') && !chip(p, '水豚'));
  chip(p, '穿山甲').querySelector('[aria-label^=刪除]').click();
  assert.ok(!chip(p, '穿山甲') && !pool(p).includes('穿山甲'));
  assert.equal(pool(p).length, 41 * 3 + 2);
  assert.deepEqual(p.errors, []);
});

test('誰是臥底：兩個詞一組，對調也算重複，開局用得到', async () => {
  const p = await enter('undercover');
  add(p, '珍奶', '');
  assert.match(main(p), /要填兩個詞/);
  assert.equal(p.$('#wd-a').value, '珍奶', '沒加成功，打的字還在');
  add(p, '珍奶', '珍奶');
  assert.match(main(p), /要不一樣/);
  add(p, '獅子', '老虎');
  assert.match(main(p), /已經有了/);
  add(p, '外公', '外/婆');
  assert.ok(chip(p, '外公／外 婆'));
  btn(p, '全不勾').click();
  chip(p, '外公／外 婆').querySelector('.wh-toggle').click();
  p.$('#btn-back').click();
  btn(p, '✓ 美食飲料').click();
  assert.match(main(p), /選了 1 類，共 1 組詞/);
  btn(p, '開始防偷看發詞').click();
  btn(p, '查看秘密').click();
  assert.match(main(p), /外公|外 婆/);
  assert.deepEqual(p.errors, []);
});

test('自己的分類：新增後直接能玩，刪掉後遊戲不會壞；一類隱藏光了會提示', async () => {
  const p = await enter();
  addCat(p, '動物');
  assert.match(modal(p), /已經有這一類/);
  p.$('#wd-cat-new').value = '我們家';
  [...p.$$('#modal-root button')].find(b => b.textContent === '新增').click();
  add(p, '爸爸打呼 收帳篷大賽');
  p.$('#btn-back').click();
  assert.match(main(p), /✓ 我們家/);
  assert.match(main(p), /選了 4 類，共 125 題/);
  for (const c of ['動物', '動作和運動', '日常用品']) btn(p, '✓ ' + c).click();
  assert.match(main(p), /選了 1 類，共 2 題/);
  btn(p, '編輯題庫').click();
  assert.match(main(p), /我們家」這一類/);
  btn(p, '全不勾').click();
  p.$('#btn-back').click();
  assert.match(main(p), /我們家（沒有題目）/);
  assert.match(main(p), /請多選一類/);
  for (const [id, start] of [['charades', '開始表演'], ['act_relay', '排好了']]) {
    p.w.go(id);
    p.w.eval(`WordBank.on['${p.w.eval('AppState.currentView') === 'charades' ? 'charades' : 'relay'}'] = ['我們家']`);
    btn(p, start).click();
    assert.match(modal(p), /沒有題目可以出/);
    btn(p, '知道了').click();
  }
  btn(p, '編輯題庫').click();
  btn(p, '刪除「我們家」').click();
  assert.match(modal(p), /2 題也會一起刪掉/);
  [...p.$$('#modal-root button')].find(b => b.textContent === '刪除').click();
  p.w.go('charades');
  assert.match(main(p), /選了 3 類，共 123 題/);
  assert.deepEqual(p.errors, []);
});

test('搜尋整個題庫；恢復預設要確認；複製出來的文字看得懂', async () => {
  const p = await enter();
  let copied = '';
  Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async t => { copied = t; } }, configurable: true });
  btn(p, '複製我改的題目').click();
  assert.match(main(p), /還沒有改過題目/);
  btn(p, '恢復預設').click();
  assert.match(main(p), /沒有改過/);
  add(p, '穿山甲 水豚');
  const f = p.$('#wd-find');
  f.value = '球';
  f.dispatchEvent(new p.w.Event('input'));
  assert.equal(p.$('#wd-find'), f, '打字時輸入框不能重畫');
  assert.ok(p.$$('.wh-opt').length >= 8);
  assert.match(main(p), /氣球（日常用品）/);
  chip(p, '氣球').querySelector('.wh-toggle').click();
  addCat(p, '我們家');
  add(p, '爸爸打呼');
  btn(p, '誰是臥底').click();
  add(p, '外公', '外婆');
  btn(p, '複製我改的題目').click();
  await new Promise(r => setTimeout(r));
  assert.equal(copied, ['【比手畫腳、超級比一比】', '動物 新增：穿山甲、水豚', '日常用品 隱藏：氣球', '我們家（新分類） 新增：爸爸打呼', '【誰是臥底】', '親子簡單 新增：外公／外婆'].join('\n'));
  assert.match(modal(p), /複製好了/);
  p.w.eval('Modal.close()');
  p.w.navigator.clipboard.writeText = async () => { throw new Error('no'); };
  btn(p, '複製我改的題目').click();
  await new Promise(r => setTimeout(r));
  assert.match(modal(p), /請自己複製/);
  assert.equal(p.$('#wd-copy').value, copied);
  p.w.eval('Modal.close()');
  btn(p, '恢復預設').click();
  assert.match(modal(p), /自己加的 1 組會刪掉，不能復原/);
  btn(p, '取消').click();
  assert.ok(chip(p, '外公／外婆'));
  btn(p, '恢復預設').click();
  [...p.$$('#modal-root button')].find(b => b.textContent === '恢復預設').click();
  assert.ok(!chip(p, '外公／外婆'));
  btn(p, '比手畫腳').click();
  assert.ok(chip(p, '穿山甲'), '只恢復目前這個題庫');
  assert.deepEqual(p.errors, []);
});

test('內建題庫更新、存檔壞掉都不影響', async () => {
  const saved = JSON.stringify({ charades: { hide: ['大象', '以前有的題目'], add: { 動物: ['大猩猩', '穿山甲'], 舊分類: ['甲'] } }, undercover: { hide: 5, add: { 親子簡單: ['沒有斜線', '一/二'] } } });
  let p = await openPage({ storage: { ...PEOPLE, camping_helper_words_v1: saved } });
  const items = JSON.parse(p.w.eval("JSON.stringify(WordBank.items('charades', '動物'))"));
  assert.equal(items.filter(x => x.key === '大猩猩').length, 1, '自己加的後來變成內建，只算一次');
  assert.equal(items.find(x => x.key === '大象').on, false);
  assert.ok(items.some(x => x.key === '穿山甲' && x.own));
  assert.equal(p.w.eval("WordBank.items('undercover', '親子簡單').filter(x => x.own).length"), 1);
  for (const bad of ['{壞', 'null', '[]', '{"charades":7}', '{"charades":{"add":{"動物":7}}}']) {
    p = await openPage({ storage: { ...PEOPLE, camping_helper_words_v1: bad } });
    p.w.go('charades');
    assert.match(main(p), /共 123 題/, bad);
    assert.deepEqual(p.errors, []);
  }
});

test('只有新增會用空白切開：修改單一題目、臥底的兩格和以前存好的都不切', async () => {
  let p = await enter();
  add(p, '水豚');
  chip(p, '水豚').querySelector('[aria-label^=修改]').click();
  p.$('#wd-edit-0').value = '水豚 泡　湯';
  btn(p, '改好了').click();
  assert.ok(chip(p, '水豚 泡 湯'));
  add(p, '鍋鏟、湯勺');
  assert.ok(chip(p, '鍋鏟、湯勺'), '「、」不再是分隔');
  btn(p, '誰是臥底').click();
  add(p, '台北 101', '高雄 85');
  assert.ok(chip(p, '台北 101／高雄 85'));
  assert.equal(p.w.eval('Words.text()').split('\n')[1], '動物 新增：水豚 泡 湯、「鍋鏟、湯勺」');

  p = await openPage({ storage: {
    ...p.storage(),
    camping_helper_checklist_v1: JSON.stringify({ items: [{ id: 'my-1', cat: '📦 其他', text: '帳篷 型號、外帳', done: true }], seen: [] }),
    camping_helper_wheel_v1: JSON.stringify({ list: 'players', saved: { players: { off: [], added: ['去 7-11、全家'], gone: [] } } })
  } });
  p.w.go('checklist');
  assert.ok(p.$$('.cl-text').some(x => x.textContent === '帳篷 型號、外帳'));
  p.w.go('wheel');
  assert.ok(p.$$('.wh-name').some(x => x.textContent === '去 7-11、全家'));
  assert.ok(pool(p).includes('水豚 泡 湯'));
  assert.deepEqual(p.errors, []);
});
