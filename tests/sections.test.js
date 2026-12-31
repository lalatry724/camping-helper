'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, read } = require('./helper');

const names = p => p.$$('#lobby-grid .game-card .font-extrabold').map(e => e.textContent);
function change(p, el, v) {
  el.value = v;
  el.dispatchEvent(new p.w.Event('change'));
}
const setSelect = (p, label, v) => change(p, p.$(`select[aria-label="${label}"]`), v);
const ticked = p => [...p.w.eval('Roster.ticked()')];
const players = p => [...p.w.eval('AppState.players')];

test('一打開就是主頁：上面是名單，下面是遊戲；其他頁按返回都回到主頁', async () => {
  let p = await openPage();
  const main = p.$('#app-main').textContent;
  assert.ok(main.indexOf('目前玩家名單') < main.indexOf('間諜危機'));
  for (const [label, title] of [['抽籤', '人名抽籤'], ['清單', '露營清單'], ['營區天氣', '營區和天氣']]) {
    p.$$('.quick').find(b => b.textContent.includes(label)).click();
    assert.ok(p.$('#header-title').textContent.includes(title));
    p.$('#btn-back').click();
    assert.match(p.$('#header-title').textContent, /露營桌遊助手/);
    assert.ok(p.$('#btn-back').classList.contains('hidden'));
  }
  assert.ok(main.indexOf('轉盤') < main.indexOf('間諜危機'));
  p.w.go('checklist');
  p = await openPage({ storage: p.storage() });
  assert.equal(p.$$('.game-card').length, 22, '重新打開一律回到主頁');
  assert.deepEqual(p.errors, []);
});

test('資訊頁都是 https 外部連結，另開視窗', async () => {
  const p = await openPage();
  p.w.go('info');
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
    p.$$('.game-card').find(b => b.querySelector('.font-extrabold').textContent === g.name).click();
    assert.ok(p.$('#header-title').textContent.includes(g.name), g.id);
    if (g.play[1]) assert.ok(p.$('.card-amber .text-lg').textContent.includes(g.name.split('（')[0]), g.id);
    p.$('#btn-rules').click();
    const n = p.$$('#modal-root ol li').length;
    assert.ok(n >= 3 && n <= 4, `${g.id} 有 ${n} 步`);
    for (const k of ['可參與人數', '一局時間', '需要道具', '親子友善']) assert.ok(p.$('#modal-root').textContent.includes(k));
    p.w.eval('Modal.close()');
    p.$('#btn-back').click();
    assert.equal(p.$$('.game-card').length, 22);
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
  assert.ok(p.$('#btn-rules').classList.contains('hidden'));
  assert.match(p.text(), /約 5 分鐘/);
  assert.deepEqual(p.errors, []);
});

test('篩選：人數、時間、親子、道具、安靜、搜尋、清除', async () => {
  const p = await openPage();
  const list = p.w.eval('GAME_LIST');
  const expect = f => assert.deepEqual(names(p), [...list].filter(f).map(g => g.name));
  assert.equal(names(p).length, 22);
  setSelect(p, '人數', '2');
  expect(g => g.people[0] <= 2);
  setSelect(p, '人數', '12');
  expect(g => g.people[1] >= 12);
  setSelect(p, '一局時間', '15');
  expect(g => g.people[1] >= 12 && g.minutes[1] <= 15);
  p.button('清除篩選').click();
  assert.equal(names(p).length, 22);
  p.button('親子友善').click();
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
  p.w.eval('Roster.open(); Roster.quickSet(14); Modal.close();');
  p.w.navigateTo('lobby');
  setSelect(p, '人數', 'trip');
  assert.deepEqual(names(p), ['兩房一彈極速版']);
  p.button('兩房一彈').click();
  p.$('#btn-back').click();
  assert.equal(names(p).length, 1, '看完介紹回來，篩選還在');
});

test('名單、人數、日期會存下來，遊戲和轉盤都用同一份', async () => {
  let p = await openPage();
  p.button('編輯名單').click();
  change(p, p.$('#trip-start'), '2030-05-04');
  change(p, p.$('#trip-end'), '2030-05-05');
  p.$('#roster-new-input').value = '甲 乙　丙  丁';
  p.button('＋ 新增').click();
  assert.deepEqual(ticked(p), ['甲', '乙', '丙', '丁', '玩家 5', '玩家 6']);
  p.button('快速 4 人').click();
  assert.deepEqual(ticked(p), ['甲', '乙', '丙', '丁'], '改人數時名字要留著');
  p.button('快速 6 人').click();
  p.$$('#modal-root .btn-rose')[5].click();
  change(p, p.$('[aria-label="第 3 位的名字"]'), '戊');
  assert.equal(p.$('#trip-start').value, '2030-05-04');
  p.button('完成，這一局 5 人').click();
  p = await openPage({ storage: p.storage() });
  assert.match(p.text(), /目前玩家名單（5 人）・5\/4–5\/5/);
  assert.deepEqual(players(p), ['甲', '乙', '戊', '丁', '玩家 5']);
  p.button('轉盤').click();
  assert.deepEqual(p.$$('.wh-name').map(c => c.textContent), ['甲', '乙', '戊', '丁', '玩家 5']);
  p.w.navigateTo('undercover');
  assert.match(p.$('#app-main').textContent, /目前玩家名單（5 人）/);
  assert.deepEqual(p.errors, []);
});

test('結束日期不會早於開始日期', async () => {
  const p = await openPage();
  p.button('編輯名單').click();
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
  p.button('抽籤').click();
  p.$('[aria-label="多抽一位"]').click();
  roll(p);
  roll(p);
  assert.equal(p.$$('.chip').length, 4);
  p = await open(p.storage());
  p.button('抽籤').click();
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
