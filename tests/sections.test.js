'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, read } = require('./helper');

const names = p => p.$$('#lobby-grid .game-card .text-base').map(e => e.textContent);
function change(p, el, v) {
  el.value = v;
  el.dispatchEvent(new p.w.Event('change'));
}
const setSelect = (p, label, v) => change(p, p.$(`select[aria-label="${label}"]`), v);
const players = p => [...p.w.eval('AppState.players')];

test('三個分頁都打得開，重新打開會回到上次的分頁', async () => {
  let p = await openPage();
  assert.equal(p.$$('.tab').length, 3);
  for (const [id, title] of [['info', '露營資訊'], ['checklist', '露營清單'], ['lobby', '團康遊戲']]) {
    p.$$('.tab').find(t => t.getAttribute('onclick').includes(id)).click();
    assert.ok(p.$('#header-title').textContent.includes(title));
    assert.ok(p.$('#btn-back').classList.contains('hidden'));
  }
  p.w.goTab('info');
  p = await openPage({ storage: p.storage() });
  assert.match(p.$('#header-title').textContent, /露營資訊/);
  assert.deepEqual(p.errors, []);
});

test('資訊頁都是 https 外部連結，另開視窗', async () => {
  const p = await openPage();
  p.w.goTab('info');
  const links = p.$$('.link-row');
  assert.equal(links.length, 6);
  links.forEach(a => {
    assert.match(a.href, /^https:\/\//);
    assert.equal(a.target, '_blank');
    assert.equal(a.rel, 'noopener');
  });
});

test('每款遊戲的格式都填齊，介紹頁和開始玩都正常', async () => {
  const p = await openPage();
  const list = p.w.eval('GAME_LIST');
  assert.equal(new Set(list.map(g => g.id)).size, list.length);
  for (const g of list) {
    for (const k of ['people', 'minutes']) assert.ok(g[k].length === 2 && g[k][0] > 0 && g[k][0] <= g[k][1], g.id + k);
    for (const k of ['name', 'emoji', 'desc', 'phone', 'place', 'host']) assert.ok(g[k], g.id + ' ' + k);
    for (const k of ['kids', 'quiet']) assert.equal(typeof g[k], 'boolean', g.id + k);
    assert.ok(['推理', '合作', '吹牛', '反應', '運氣', '互動'].includes(g.type), g.id);
    assert.ok(['簡單', '普通', '進階'].includes(g.level), g.id);
    p.w.navigateTo('lobby');
    p.w.navigateTo('game', g.id);
    const n = p.$$('ol li').length;
    assert.ok(n >= 3 && n <= 4, `${g.id} 有 ${n} 步`);
    for (const t of ['可參與人數', '一局時間', '需要道具', '親子友善']) assert.ok(p.text().includes(t));
    p.button('開始玩').click();
    if (g.play[1]) assert.ok(p.$('.card-amber .text-lg').textContent.includes(g.name.split('（')[0]), g.id);
    p.$('#btn-back').click();
    assert.ok(p.$('#header-title').textContent.includes(g.name), g.id + ' 返回要回介紹頁');
    p.$('#btn-back').click();
    assert.match(p.$('#header-title').textContent, /團康遊戲/);
  }
  assert.deepEqual(p.errors, []);
});

test('沒有搭配手機功能的遊戲，只寫玩法也能加進清單', async () => {
  const demo = `const GAME_LIST = [
    { id: 'demo', name: '測試遊戲', emoji: '⭐', desc: '測試', type: '互動', people: [2, 4], minutes: [5, 5], props: ['繩子'], kids: true, age: 5,
      phone: '不用', place: '空地', quiet: false, host: '不用', level: '簡單', rules: ['一', '二', '三'] },`;
  const p = await openPage({ html: read('index.html').replace('const GAME_LIST = [', demo) });
  assert.ok(names(p).includes('測試遊戲'));
  p.button('測試遊戲').click();
  assert.equal(p.button('開始玩'), undefined);
  assert.match(p.text(), /約 5 分鐘/);
  assert.deepEqual(p.errors, []);
});

test('篩選：人數、時間、親子、道具、安靜、搜尋、清除', async () => {
  const p = await openPage();
  const list = p.w.eval('GAME_LIST');
  const expect = f => assert.deepEqual(names(p), [...list].filter(f).map(g => g.name));
  assert.equal(names(p).length, 20);
  setSelect(p, '人數', '2');
  expect(g => g.people[0] <= 2);
  setSelect(p, '人數', '12');
  expect(g => g.people[1] >= 12);
  setSelect(p, '一局時間', '15');
  expect(g => g.people[1] >= 12 && g.minutes[1] <= 15);
  p.button('清除篩選').click();
  assert.equal(names(p).length, 20);
  p.button('親子友善').click();
  // 遊戲卡片上也有「親子友善」，篩選鈕在前面，所以按到的是篩選鈕
  expect(g => g.kids);
  p.$$('.pill').find(b => b.textContent.includes('不用道具')).click();
  expect(g => g.kids && !g.props.length);
  p.$$('.pill').find(b => b.textContent.includes('安靜可玩')).click();
  expect(g => g.kids && !g.props.length && g.quiet);
  assert.ok(names(p).length > 2);
  p.button('清除篩選').click();
  const s = p.$('input[type=search]');
  s.value = '撲克牌';
  s.dispatchEvent(new p.w.Event('input'));
  expect(g => g.props.includes('撲克牌'));
  p.button('清除篩選').click();
  p.w.eval('rosterQuickSet(14); Modal.close();');
  p.w.goTab('lobby');
  setSelect(p, '人數', 'trip');
  assert.deepEqual(names(p), ['兩房一彈極速版']);
  p.button('兩房一彈').click();
  p.$('#btn-back').click();
  assert.equal(names(p).length, 1, '看完介紹回來，篩選還在');
});

test('本次露營：日期、名單、人數會存下來，遊戲和轉盤都用同一份', async () => {
  let p = await openPage();
  p.button('本次露營').click();
  change(p, p.$$('input[type=date]')[0], '2030-05-04');
  change(p, p.$$('input[type=date]')[1], '2030-05-05');
  p.$('#trip-new').value = '甲、乙，丙 丁';
  p.button('＋ 加入').click();
  assert.deepEqual(players(p), ['甲', '乙', '丙', '丁', '玩家 5', '玩家 6']);
  p.$('[aria-label="減少一人"]').click();
  p.$('[aria-label="減少一人"]').click();
  assert.equal(players(p).length, 4);
  p.$('[aria-label="減少一人"]').click();
  assert.match(p.$('#modal-root').textContent, /要減少誰/);
  p.w.eval('Modal.close()');
  change(p, p.$('[aria-label="第 3 位的名字"]'), '戊');
  p.$('[aria-label="增加一人"]').click();
  p = await openPage({ storage: p.storage() });
  assert.match(p.button('本次露營').textContent, /5\/4–5\/5・5 人/);
  assert.deepEqual(players(p), ['甲', '乙', '戊', '丁', '玩家 5']);
  p.button('轉盤').click();
  assert.deepEqual(p.$$('.chip').map(c => c.textContent.replace('✕', '').trim()), ['甲', '乙', '戊', '丁', '玩家 5']);
  p.w.navigateTo('undercover');
  assert.match(p.text(), /目前玩家名單（5 人）/);
  assert.deepEqual(p.errors, []);
});

test('結束日期不會早於開始日期', async () => {
  const p = await openPage();
  p.w.navigateTo('trip');
  p.w.eval("Trip.setDate('start','2030-05-04'); Trip.setDate('end','2030-05-01')");
  assert.equal(p.w.eval('Trip.start <= Trip.end'), true);
});

test('原本存過的玩家名單會保留', async () => {
  const p = await openPage({ storage: { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'C']) } });
  assert.deepEqual(players(p), ['A', 'B', 'C']);
});

test('抽籤：抽過的不再抽，抽完可以重來，同名的人各算一次', async () => {
  let tick = null;
  const open = storage => openPage({
    storage,
    before(w) {
      w.setInterval = fn => { tick = fn; return 1; };
      w.clearInterval = () => { tick = null; };
    }
  });
  const drawButton = p => p.$$('.btn-lg').find(b => b.textContent.startsWith('抽 '));
  const roll = p => {
    drawButton(p).click();
    while (tick) tick();
  };
  let p = await open({ camping_assistant_players_v2: JSON.stringify(['A', 'B', 'B', 'C', 'D']) });
  p.button('人名抽籤').click();
  p.$('[aria-label="多抽一位"]').click();
  roll(p);
  roll(p);
  assert.equal(p.$$('.chip').length, 4);
  p = await open(p.storage());
  p.button('人名抽籤').click();
  assert.match(p.text(), /還剩 1 位/);
  p.$('[aria-label="多抽一位"]').click();
  assert.equal(drawButton(p).textContent, '抽 1 位');
  roll(p);
  assert.deepEqual([...p.w.eval('Draw.drawn')].sort(), ['A', 'B', 'B', 'C', 'D']);
  p.button('大家都抽過了').click();
  assert.equal(p.w.eval('Draw.drawn.length'), 0);
  const c = p.$('input[type=checkbox]');
  c.checked = false;
  c.dispatchEvent(new p.w.Event('change'));
  for (let i = 0; i < 6; i++) roll(p);
  assert.equal(p.w.eval('Draw.drawn.length'), 0);
  // 抽到一半離開再回來，不會卡住
  drawButton(p).click();
  p.w.navigateTo('lobby');
  tick = null;
  p.w.navigateTo('draw');
  assert.equal(drawButton(p).disabled, false);
  assert.deepEqual(p.errors, []);
});
