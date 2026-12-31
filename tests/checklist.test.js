'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, read } = require('./helper');

const item = (p, t) => p.$$('.cl-item').find(b => b.textContent.includes(t));

test('打勾、新增、刪除、復原，重開都還在', async () => {
  let p = await openPage();
  p.w.go('checklist');
  const total = p.$$('.cl-item').length;
  assert.ok(total > 40);
  item(p, '睡袋').click();
  assert.equal(item(p, '睡袋').getAttribute('aria-checked'), 'true');

  p.$('#cl-new').value = ' 桌遊 　相機\u3000三腳架 ';
  p.button('＋ 新增').click();
  assert.equal(p.$$('.cl-item').length, total + 3);

  p.$('[aria-label="刪除 天幕"]').click();
  assert.equal(item(p, '天幕'), undefined);
  p.button('復原').click();
  assert.ok(item(p, '天幕'));
  p.$('[aria-label="刪除 天幕"]').click();
  p.$('[aria-label="刪除 相機"]').click();

  p = await openPage({ storage: p.storage() });
  p.w.go('checklist');
  assert.equal(p.$$('.cl-item').length, total + 1);
  assert.equal(item(p, '睡袋').getAttribute('aria-checked'), 'true');
  assert.ok(item(p, '三腳架'));
  assert.equal(item(p, '天幕'), undefined);
  assert.equal(item(p, '相機'), undefined);
  assert.deepEqual(p.errors, []);
});

test('換成新版網頁：打勾、自訂、刪除都保留，新的預設項目會補進來', async () => {
  let p = await openPage();
  p.w.go('checklist');
  item(p, '帳篷').click();
  p.$('#cl-new').value = '滑板車';
  p.button('＋ 新增').click();
  p.$('[aria-label="刪除 營繩"]').click();
  const html = read('index.html').replace("['tarp', '天幕']", "['tarp', '天幕'], ['newthing', '新版才有的東西']");
  p = await openPage({ html, storage: p.storage() });
  p.w.go('checklist');
  assert.equal(item(p, '帳篷').getAttribute('aria-checked'), 'true');
  assert.ok(item(p, '滑板車'));
  assert.ok(item(p, '新版才有的東西'));
  assert.equal(item(p, '營繩'), undefined);
});

const type = (p, v) => { const el = p.$('#cl-edit'); el.value = v; el.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
const key = (p, k, opt) => p.$('#cl-edit').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opt }));

test('改文字：完成、Enter、取消，空白不能存', async () => {
  let p = await openPage();
  p.w.go('checklist');
  const total = p.$$('.cl-item').length;
  item(p, '天幕').click();
  p.$('[aria-label="修改 天幕"]').click();
  assert.equal(p.$('#cl-edit').value, '天幕');
  assert.equal(p.w.document.activeElement, p.$('#cl-edit'));
  type(p, '天幕＋型號 A');
  key(p, 'Enter', { isComposing: true });
  assert.ok(p.$('#cl-edit'), '注音選字的 Enter 不會存');
  key(p, 'Enter');
  assert.equal(p.$('#cl-edit'), null);
  assert.equal(item(p, '天幕＋型號 A').getAttribute('aria-checked'), 'true');

  p.$('[aria-label="修改 睡袋"]').click();
  type(p, '不要存這個');
  p.button('取消').click();
  assert.ok(item(p, '睡袋'));
  p.$('[aria-label="修改 睡袋"]').click();
  type(p, '  ');
  p.button('完成').click();
  assert.match(p.text(), /要有文字才能存/);
  p.button('取消').click();
  assert.ok(item(p, '睡袋'));

  // 自己加的也能改；改到一半去打勾別項，字不會不見；改下一項會先存這一項
  p.$('#cl-new').value = '相機、電池';
  p.button('＋ 新增').click();
  p.$('[aria-label="修改 相機、電池"]').click();
  type(p, '相機和<b>腳架</b>');
  item(p, '枕頭').click();
  assert.equal(p.$('#cl-edit').value, '相機和<b>腳架</b>');
  p.$('[aria-label="修改 枕頭"]').click();
  p.button('取消').click();
  p = await openPage({ storage: p.storage() });
  p.w.go('checklist');
  assert.equal(p.$('#cl-edit'), null);
  assert.ok(item(p, '相機和<b>腳架</b>'));
  assert.equal(p.$('#app-main b'), null);
  assert.ok(item(p, '天幕＋型號 A'));
  assert.equal(p.$$('.cl-item').length, total + 1);
  p.button('恢復預設清單').click();
  assert.match(p.$('.modal-body, .modal').textContent + p.text(), /改過的文字會變回原本的/);
  p.$('.modal-footer .btn-rose').click();
  assert.equal(item(p, '天幕').textContent.includes('型號'), false);
  assert.deepEqual(p.errors, []);
});

test('改過文字後換成新版網頁：文字和打勾都還在，不會多一個原本的', async () => {
  let p = await openPage();
  p.w.go('checklist');
  item(p, '帳篷（').click();
  p.$('[aria-label^="修改 帳篷（"]').click();
  type(p, '帳篷 型號 A');
  p.button('完成').click();
  const total = p.$$('.cl-item').length;
  const old = "['tent', '帳篷（含營柱、外帳）']";
  assert.ok(read('index.html').includes(old));
  const html = read('index.html').replace(old, "['tent', '帳篷改名了'], ['newthing', '新版才有的東西']");
  p = await openPage({ html, storage: p.storage() });
  p.w.go('checklist');
  assert.equal(item(p, '帳篷 型號 A').getAttribute('aria-checked'), 'true');
  assert.equal(item(p, '帳篷改名了'), undefined);
  assert.ok(item(p, '新版才有的東西'));
  assert.equal(p.$$('.cl-item').length, total + 1);
  assert.deepEqual(p.errors, []);
});

test('輸入內容不會變成網頁程式碼', async () => {
  const p = await openPage();
  p.w.go('checklist');
  p.$('#cl-new').value = '<img/src=x/onerror=alert(1)>"\'';
  p.button('＋ 新增').click();
  assert.equal(p.$('#app-main img'), null);
  assert.ok(item(p, '<img/src=x'));
});

test('只看還沒好的、全部取消打勾、恢復預設', async () => {
  const p = await openPage();
  p.w.go('checklist');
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
    p.w.go('checklist');
    assert.ok(p.$$('.cl-item').length > 40, bad);
    assert.deepEqual(p.errors, []);
  }
});

test('手機存不了資料時會提醒', async () => {
  const p = await openPage();
  p.w.go('checklist');
  p.w.Storage.prototype.setItem = () => { throw new Error('quota'); };
  p.$$('.cl-item')[0].click();
  assert.match(p.text(), /存不了資料/);
});

test('假面舞會的「清空」會把罰金池歸零', async () => {
  const p = await openPage();
  p.w.navigateTo('masquerade');
  p.w._g.chgCourt(5);
  p.button('清空').click();
  assert.match(p.text(), /\s0 金幣/);
  assert.deepEqual(p.errors, []);
});
