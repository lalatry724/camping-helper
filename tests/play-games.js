'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');

const IDS = ['spyfall', 'insider', 'undercover', 'charades', 'act_relay', 'wavelength', 'incan_gold', 'ito', 'pass_bomb', 'team_chain', 'bluffer',
  'secret_mission', 'two_rooms', 'mini_avalon', 'masquerade', 'campfire_king', 'poker_kit', 'wheel'];

function rng(seed) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

// 每款遊戲各開 6 局，每局隨機按 250 次畫面上的按鈕，計時器用假時鐘快轉，過程不能有錯誤
module.exports = function testGames(part) {
for (const id of IDS.filter((_, i) => i % 4 === part)) {
  test('遊戲可以玩：' + id, async () => {
    let clicks = 0;
    const labels = new Set();
    for (let seed = 1; seed <= 6; seed++) {
      const timers = new Map();
      let nextId = 1, now = 0;
      const rnd = rng(seed * 7919);
      const p = await openPage({
        before(w) {
          w.Math.random = rnd;
          w.setInterval = (fn, ms) => { timers.set(nextId, { fn, ms: Math.max(1, ms), at: now + ms, rep: true }); return nextId++; };
          w.setTimeout = (fn, ms = 0) => { timers.set(nextId, { fn, at: now + ms }); return nextId++; };
          w.clearInterval = w.clearTimeout = i => timers.delete(i);
          w.requestAnimationFrame = fn => { timers.set(nextId, { fn: () => fn(now), at: now + 16 }); return nextId++; };
          w.cancelAnimationFrame = i => timers.delete(i);
          w.performance.now = () => now;
          w.Date.now = () => 1.8e12 + now;
        }
      });
      const advance = ms => {
        const end = now + ms;
        for (let guard = 0; guard < 20000; guard++) {
          let pick = null;
          for (const [i, t] of timers) if (t.at <= end && (!pick || t.at < pick[1].at)) pick = [i, t];
          if (!pick) break;
          now = pick[1].at;
          if (pick[1].rep) pick[1].at += pick[1].ms; else timers.delete(pick[0]);
          pick[1].fn();
        }
        now = end;
      };
      // 人數包含比建議少很多和多很多的情況
      const people = [6, 10, 2, 14, 7, 30][seed - 1];
      p.w.eval('Roster.open(); Roster.quickSet(' + people + '); Modal.close();');
      p.w.navigateTo(id === 'poker_kit' ? 'neighbor' : id);
      for (let i = 0; i < 250; i++) {
        const modal = p.$('#modal-root:not(.hidden)');
        const list = [...(modal || p.$('#game-body') || p.$('#app-main')).querySelectorAll('button:not([disabled]), canvas, input[type=checkbox]')];
        assert.ok(list.length, id + ' 畫面上沒有按鈕可按');
        const b = list[Math.floor(rnd() * list.length)];
        labels.add(b.textContent.trim().slice(0, 12));
        b.click();
        clicks++;
        if (rnd() < 0.3) advance(rnd() < 0.2 ? 200000 : 3000);
        assert.deepEqual(p.errors.map(String), [], `${id} seed ${seed} 第 ${i} 次按「${b.textContent.trim().slice(0, 20)}」`);
        assert.doesNotMatch(p.$('#app-main').textContent, /undefined|NaN|\[object/, `${id} seed ${seed} ${b.textContent.trim().slice(0, 20)}`);
      }
      p.w.navigateTo('lobby');
      assert.equal(p.w.eval('AppState.activeTimers.size + AppState.activeRafs.size'), 0, '離開遊戲後計時器要停');
      p.w.close();
    }
    assert.ok(clicks === 1500 && labels.size >= 4, `${id} 只碰到 ${labels.size} 種按鈕`);
  });
}
};
