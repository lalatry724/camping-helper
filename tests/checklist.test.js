'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, read } = require('./helper');

const item = (p, t) => p.$$('.cl-item').find(b => b.textContent.includes(t));

test('大廳有清單入口，打勾、新增、刪除、復原，重開都還在', async () => {
  let p = await openPage();
  p.button('📋 露營清單').click();
  const total = p.$$('.cl-item').length;
  assert.ok(total > 40);
  item(p, '睡袋').click();
  assert.equal(item(p, '睡袋').getAttribute('aria-checked'), 'true');

  p.$('#cl-new').value = '桌遊、相機，三腳架';
  p.button('＋ 新增').click();
  assert.equal(p.$$('.cl-item').length, total + 3);

  p.$('[aria-label="刪除 天幕"]').click();
  assert.equal(item(p, '天幕'), undefined);
  p.button('復原').click();
  assert.ok(item(p, '天幕'));
  p.$('[aria-label="刪除 天幕"]').click();
  p.$('[aria-label="刪除 相機"]').click();

  p = await openPage({ storage: p.storage() });
  assert.match(p.text(), /還有 \d+ 項要準備/);
  p.button('📋 露營清單').click();
  assert.equal(p.$$('.cl-item').length, total + 1);
  assert.equal(item(p, '睡袋').getAttribute('aria-checked'), 'true');
  assert.ok(item(p, '三腳架'));
  assert.equal(item(p, '天幕'), undefined);
  assert.equal(item(p, '相機'), undefined);
  assert.deepEqual(p.errors, []);
});

test('換成新版網頁：打勾、自訂、刪除都保留，新的預設項目會補進來', async () => {
  let p = await openPage();
  p.button('📋 露營清單').click();
  item(p, '帳篷').click();
  p.$('#cl-new').value = '滑板車';
  p.button('＋ 新增').click();
  p.$('[aria-label="刪除 營繩"]').click();
  const html = read('index.html').replace("['tarp', '天幕']", "['tarp', '天幕'], ['newthing', '新版才有的東西']");
  p = await openPage({ html, storage: p.storage() });
  p.button('📋 露營清單').click();
  assert.equal(item(p, '帳篷').getAttribute('aria-checked'), 'true');
  assert.ok(item(p, '滑板車'));
  assert.ok(item(p, '新版才有的東西'));
  assert.equal(item(p, '營繩'), undefined);
});

test('輸入內容不會變成網頁程式碼', async () => {
  const p = await openPage();
  p.button('📋 露營清單').click();
  p.$('#cl-new').value = '<img src=x onerror=alert(1)>"\'';
  p.button('＋ 新增').click();
  assert.equal(p.$('#app-main img'), null);
  assert.ok(item(p, '<img src=x'));
});

test('只看還沒好的、全部取消打勾、恢復預設', async () => {
  const p = await openPage();
  p.button('📋 露營清單').click();
  const total = p.$$('.cl-item').length;
  item(p, '杯子').click();
  p.button('只看還沒好的').click();
  assert.equal(p.$$('.cl-item').length, total - 1);
  p.$$('.pill').find(b => b.textContent === '全部').click();
  p.button('全部取消打勾').click();
  p.$('.modal-footer .btn-primary').click();
  assert.equal(p.$$('.cl-done').length, 0);
  p.$('[aria-label="刪除 杯子"]').click();
  p.button('恢復預設清單').click();
  p.$('.modal-footer .btn-rose').click();
  assert.equal(p.$$('.cl-item').length, total);
});

test('壞掉的存檔不會讓網頁打不開', async () => {
  for (const bad of ['{', 'null', '[]', '{"items":[1,null,{"id":"x"}]}']) {
    const p = await openPage({ storage: { camping_helper_checklist_v1: bad } });
    p.button('📋 露營清單').click();
    assert.ok(p.$$('.cl-item').length > 40, bad);
    assert.deepEqual(p.errors, []);
  }
});

test('手機存不了資料時會提醒', async () => {
  const p = await openPage();
  p.button('📋 露營清單').click();
  p.w.Storage.prototype.setItem = () => { throw new Error('quota'); };
  p.$$('.cl-item')[0].click();
  assert.match(p.text(), /存不了資料/);
});

test('大廳列出全部 16 個項目', async () => {
  const p = await openPage();
  assert.equal(p.$$('.game-card').length, 16);
  assert.deepEqual(p.errors, []);
});

test('假面舞會的「清空」會把罰金池歸零', async () => {
  const p = await openPage();
  p.button('假面舞會').click();
  p.w._g.chgCourt(5);
  p.button('清空').click();
  assert.match(p.text(), /\s0 金幣/);
  assert.deepEqual(p.errors, []);
});
