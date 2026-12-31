'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');

const PEOPLE = { camping_assistant_players_v2: JSON.stringify(['A', 'B', 'C', 'D', 'E', 'F', 'G']) };
const strip = p => p.$$('#game-strip .pill');
const pill = (p, name) => strip(p).find(b => b.textContent.includes(name));
const isOpen = p => p.$('.rules-head').getAttribute('aria-expanded') === 'true';
const view = p => p.w.eval('AppState.currentView');
const asking = p => p.$('#modal-root').textContent.includes('要離開這一局嗎');

// 每款怎麼開局：按哪些鈕。發牌的款式會自動看完所有人的秘密
const START = {
  undercover: ['開始防偷看發詞'], charades: ['開始表演'], act_relay: ['排好了', '按一下看題目', '記住了', '開始傳'], spyfall: ['開始發牌'], insider: ['發牌開始'], wavelength: ['我是心理師', '我記好了'],
  incan_gold: ['進入第 1 座神廟'], ito: ['秘密數字'], pass_bomb: ['點燃引信'], team_chain: ['開始雙計時'], bluffer: ['60 秒盤問'],
  secret_mission: ['開始秘密派發任務'], two_rooms: ['手機秘密發牌'], mini_avalon: ['開始秘密發牌'], masquerade: ['+1罰金'],
  campfire_king: ['抽取大王'], neighbor: ['▶'], suit_team: ['▶'], wink_killer: ['▶'], mind_sync: ['▶'], secret_rank: ['▶'], single_bluff: ['▶']
};
const bodyButton = (p, t) => [...p.$('#game-body').querySelectorAll('button')].find(b => b.textContent.includes(t));

test('22 款都是同一個外框：滑動列表、規則卡、遊戲；開局後規則縮小，離開會先問', async () => {
  const p = await openPage({ storage: PEOPLE });
  const list = p.w.eval('GAME_LIST');
  assert.equal(Object.keys(START).length, list.length);
  for (const g of list) {
    p.w.navigateTo(g.id);
    assert.deepEqual([...p.$('#game-frame').children].map(e => e.id), ['game-strip', 'game-rules', 'game-body'], g.id);
    assert.equal(strip(p).length, 22);
    assert.equal(p.$('#game-strip .active').textContent.includes(g.name.split('（')[0]), true, g.id);
    const rules = p.$('#game-rules').textContent;
    assert.ok(isOpen(p) && rules.includes(g.name) && rules.includes(g.people.join('–') + '人'), g.id);
    assert.ok(p.$$('#game-rules .badge-slate').length >= 3, g.id + ' 規則有編號');
    assert.ok(!p.$('#game-body').textContent.includes('📖'), g.id + ' 規則不重複');
    for (const t of START[g.id]) {
      const b = bodyButton(p, t);
      assert.ok(b, `${g.id} 找不到「${t}」`);
      b.click();
    }
    let secrets = 0;
    while (p.$('.privacy-box')) {
      assert.ok(p.$('#game-frame').classList.contains('secret'), g.id + ' 看秘密時藏起列表和規則');
      p.$('.privacy-box .btn').click();
      assert.ok(++secrets < 40);
    }
    assert.ok(!p.$('#game-frame').classList.contains('secret'), g.id);
    assert.equal(isOpen(p), false, g.id + ' 規則自動縮小');
    p.$('.rules-head').click();
    assert.equal(isOpen(p), true, g.id + ' 玩的時候可以再展開');
    const other = g.id === 'spyfall' ? '誰是臥底' : '間諜危機';
    pill(p, other).click();
    if (g.id === 'campfire_king') { assert.ok(!asking(p)); continue; }
    assert.ok(asking(p), g.id + ' 離開前要問');
    p.button('繼續玩').click();
    assert.equal(view(p), g.id);
    p.$('#btn-back').click();
    assert.ok(asking(p));
    [...p.$$('#modal-root button')].find(b => b.textContent === '離開').click();
    assert.equal(view(p), 'lobby');
    assert.equal(p.w.eval('AppState.activeTimers.size'), 0);
  }
  assert.deepEqual(p.errors, []);
});

test('還沒開始就換遊戲不會問；點目前這款不會重來；列表順序照編輯頁', async () => {
  const p = await openPage({ storage: { ...PEOPLE, camping_helper_order_v1: JSON.stringify(['single_bluff', 'ito']) } });
  p.w.go('ito');
  assert.deepEqual(strip(p).map(b => b.textContent.split(' ').slice(1).join(' ')), [...p.w.eval('GameOrder.list()')].map(g => g.name.split('（')[0]));
  p.$('#game-body').insertAdjacentHTML('beforeend', '<i id="mark"></i>');
  pill(p, 'Ito').click();
  assert.ok(p.$('#mark'));
  pill(p, '波長').click();
  assert.equal(view(p), 'wavelength');
  assert.match(p.$('#header-title').textContent, /波長/);
});

test('規則縮小會記住，只記這一款', async () => {
  let p = await openPage({ storage: PEOPLE });
  p.w.go('suit_team');
  p.$('.rules-head').click();
  assert.equal(isOpen(p), false);
  assert.equal(p.$('#game-rules').textContent.includes('90 秒'), false);
  p = await openPage({ storage: p.storage() });
  p.w.go('suit_team');
  assert.equal(isOpen(p), false);
  pill(p, '眨眼殺手').click();
  assert.equal(isOpen(p), true);
  pill(p, '花色找隊友').click();
  p.$('.rules-head').click();
  p = await openPage({ storage: p.storage() });
  p.w.go('suit_team');
  assert.equal(isOpen(p), true);
  p = await openPage({ storage: { camping_helper_rules_v1: '{壞' } });
  p.w.go('ito');
  assert.equal(isOpen(p), true);
});

test('撲克那幾款互相切換，分數會留著；離開後再來會歸零', async () => {
  const p = await openPage({ storage: PEOPLE });
  p.w.go('neighbor');
  p.w.eval('_g.chg(0, 1)');
  pill(p, '單牌吹牛').click();
  assert.equal(view(p), 'single_bluff');
  assert.equal(p.w.eval('PokerScores.A'), 1);
  pill(p, '波長').click();
  assert.ok(asking(p));
  p.button('離開').click();
  p.w.go('neighbor');
  assert.equal(p.w.eval('PokerScores.A'), 0);
});

test('波長：要心理師按了才看得到靶心，換題也是', async () => {
  const p = await openPage({ storage: PEOPLE });
  p.w.go('wavelength');
  assert.ok(p.button('我是心理師'));
  p.button('我是心理師').click();
  assert.ok(p.$('#game-frame').classList.contains('secret'));
  p.button('我記好了').click();
  p.button('換題').click();
  assert.ok(p.button('我是心理師'), '猜的人按換題不會看到新靶心');
  p.button('我是心理師').click();
  p.button('我記好了').click();
  p.button('鎖定指針').click();
  p.button('換下一隊').click();
  assert.ok(p.button('我是心理師'));
});

test('玩到一半改名單：可以玩完再換，也可以重開', async () => {
  const p = await openPage({ storage: PEOPLE });
  const players = () => p.w.eval('AppState.players.length');
  p.w.go('masquerade');
  p.button('+1罰金').click();
  p.w.eval('openRosterModal(); Roster.toggle(0); Modal.close()');
  assert.match(p.$('#modal-root').textContent, /名單改了/);
  p.button('先玩完這局').click();
  assert.equal(players(), 7);
  p.button('↺ 重置').click();
  assert.equal(players(), 6);
  p.button('+1罰金').click();
  p.w.eval('openRosterModal(); Roster.toggle(1); Modal.close()');
  p.button('重開這一局').click();
  assert.equal(players(), 5);
  assert.equal(isOpen(p), true);
  assert.match(p.$('#game-body').textContent, /0 金幣/);
  assert.deepEqual(p.errors, []);
});
