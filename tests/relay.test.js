'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');
const fakeTime = require('./fake-time');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['甲', '乙', '丙', '丁']) };
const body = p => p.$('#game-body').textContent.replace(/\s+/g, ' ');
const click = (p, t) => { const b = [...p.$$('#game-body button')].find(x => x.textContent.includes(t)); assert.ok(b && !b.disabled, t); b.click(); };
const word = p => p.w.eval('WordBank.last.relay');
const open = async (T, extra = {}) => { const p = await openPage({ storage: { ...PEOPLE, ...extra }, before: T.before }); p.w.go('act_relay'); return p; };
const begin = p => { click(p, '排好了'); click(p, '按一下看題目'); click(p, '記住了'); click(p, '開始傳'); };

test('超級比一比：4 個人傳 3 棒，中間自動換人，最後猜答案', async () => {
  const T = fakeTime();
  const p = await open(T);
  click(p, '排好了');
  assert.match(body(p), /甲 看題目/);
  assert.ok([...p.$$('#game-body button')].find(b => b.textContent.includes('開始傳')).disabled, '看過題目才能開始');
  assert.ok(!body(p).includes(word(p)));
  click(p, '按一下看題目');
  assert.ok(body(p).includes(word(p)));
  assert.ok([...p.$$('#game-body button')].find(b => b.textContent.includes('開始傳')).disabled, '要先蓋住才能開始');
  click(p, '記住了');
  const w = word(p);
  click(p, '開始傳');
  for (const [i, a, b] of [[1, '甲', '乙'], [2, '乙', '丙'], [3, '丙', '丁']]) {
    assert.match(body(p), new RegExp(`第 ${i} 棒，共 3 棒 ${a} ⬇ 比給 ${b} 5 準備(換人|開始)`));
    T.advance(5100);
    assert.match(body(p), /音樂停就換人/);
    assert.equal(p.$('#ar-clock').textContent, '30');
    assert.ok(!body(p).includes(w), '傳的時候不能看到題目');
    T.advance(30000);
  }
  assert.match(body(p), /丁，答案是什麼/);
  assert.ok(!body(p).includes(w));
  click(p, '公布題目');
  assert.ok(body(p).includes(w));
  click(p, '猜對了');
  assert.match(body(p), /猜對 1 題，共玩 1 題/);
  assert.equal(p.w.eval('GameFrame.ask'), false);
  click(p, '再來一題');
  assert.notEqual(word(p), w);
  assert.equal(p.w.eval('GameFrame.ask'), true);
  assert.deepEqual(p.errors, []);
});

test('音樂：愈後面愈快愈高，時間一到就停，接著是換人聲；選了不要音樂也會播', async () => {
  const T = fakeTime();
  const p = await open(T, { camping_helper_music_v1: 'off' });
  begin(p);
  T.advance(5000);
  const t0 = T.now / 1000;
  T.advance(30000);
  const h = T.heard().filter(s => s.wall >= t0 - 0.1);
  const music = h.filter(s => s.wave === 'triangle' && s.hz < 1200 && s.wall < t0 + 30);
  const count = (a, b) => music.filter(s => s.wall >= t0 + a && s.wall < t0 + b).length;
  assert.ok(count(24, 29) > count(1, 6) * 1.4, `${count(1, 6)} -> ${count(24, 29)}`);
  const top = (a, b) => Math.max(...music.filter(s => s.wall >= t0 + a && s.wall < t0 + b).map(s => s.hz));
  assert.ok(top(24, 29) > top(1, 6));
  for (const s of music) assert.ok(s.stop + s.offset <= t0 + 30 + 0.05, '不留尾音');
  const bell = h.filter(s => s.hz > 1600 && s.hz < 2100 && s.wave === 'square');
  assert.ok(bell.length >= 4 && Math.abs(Math.min(...bell.map(s => s.wall)) - t0 - 30) < 0.2);
  assert.ok(!h.some(s => s.hz === 1047 && s.wall < t0 + 30), '比的時候沒有倒數嗶聲');
});

test('暫停、繼續、提早換人、馬上開始、重新開始', async () => {
  const T = fakeTime();
  const p = await open(T);
  click(p, '20 秒');
  begin(p);
  click(p, '馬上開始');
  T.advance(5000);
  assert.equal(p.$('#ar-clock').textContent, '15');
  click(p, '暫停');
  T.advance(60000);
  assert.match(body(p), /15 ⏸ 暫停中/);
  click(p, '繼續');
  T.advance(3000);
  assert.equal(p.$('#ar-clock').textContent, '12');
  click(p, '提早換人');
  assert.match(body(p), /第 2 棒/);
  click(p, '暫停');
  click(p, '馬上開始');
  assert.match(body(p), /音樂停就換人/);
  p.$('#btn-back').click();
  assert.match(p.$('#modal-root').textContent, /要離開這一局嗎/);
  p.button('繼續玩').click();
  click(p, '提早換人');
  click(p, '馬上開始');
  click(p, '提早換人');
  assert.match(body(p), /丁，答案是什麼/);
  click(p, '公布題目');
  click(p, '沒猜對');
  assert.match(body(p), /猜對 0 題，共玩 1 題/);
  click(p, '換順序');
  assert.match(body(p), /排隊順序/);
  assert.equal(p.w.eval('AppState.activeTimers.size'), 0);
  assert.deepEqual(p.errors, []);
});

test('順序可以調整，改名單後保留；人不夠會打開名單', async () => {
  const T = fakeTime();
  const p = await open(T);
  const order = () => p.$$('#game-body .list-row .font-bold').map(e => e.childNodes[0].textContent.replace(/^\d+\. /, ''));
  p.$('[aria-label="甲 往後"]').click();
  assert.deepEqual(order(), ['乙', '甲', '丙', '丁']);
  p.w.eval('openRosterModal(); Roster.toggle(2); Modal.close()');
  assert.deepEqual(order(), ['乙', '甲', '丁']);
  click(p, '隨機排');
  assert.deepEqual(order().sort(), ['丁', '乙', '甲'].sort());
  p.w.eval('openRosterModal(); Roster.toggle(3); Modal.close()');
  assert.equal(order().length, 2);
  click(p, '排好了');
  assert.ok(p.$('#modal-root:not(.hidden)'));
  assert.deepEqual(p.errors, []);
});

test('題目：難傳的有拿掉、沒打錯，每類至少 15 題；和比手畫腳不會出到同一題', async () => {
  const p = await openPage({ storage: PEOPLE });
  const D = JSON.parse(p.w.eval('JSON.stringify({ c: DATA.charades, r: Object.fromEntries(Object.keys(DATA.charades).map(c => [c, WordBank.ready("relay", c)])), h: [...HARD_TO_PASS] })'));
  const all = Object.values(D.c).flat();
  D.h.forEach(w => assert.ok(all.includes(w), w));
  for (const [k, v] of Object.entries(D.r)) assert.ok(v.length >= 15, k + v.length);
  const got = Array.from({ length: 80 }, (_, i) => p.w.eval(`WordBank.draw('${i % 2 ? 'relay' : 'charades'}')`));
  assert.equal(new Set(got).size, 80);
});
