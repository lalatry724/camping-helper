'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helper');
const fakeTime = require('./fake-time');

const wait = () => new Promise(r => setImmediate(r));
async function open(storage = {}, T = fakeTime(), pre) {
  const p = await openPage({ storage, before: w => { T.before(w); if (pre) pre(w); } });
  p.T = T;
  p.text = s => p.$(s).textContent;
  return p;
}
const near = (a, b, d = 0.25) => Math.abs(a - b) <= d;
// 每種聲音用音量分辨：音樂最大 0.22（0.1、0.14、0.16 是按鈕聲），提醒 0.5，鈴聲 0.8
const loud = (T, vol) => T.heard().filter(s => s.gain.peak === vol).map(s => s.wall);
const music = T => T.heard().filter(s => s.gain.peak < 0.25 && ![0.1, 0.16, 0.14].includes(s.gain.peak)).map(s => s.wall);

test('計時有音樂，剩 30 秒提醒並讓音樂停一下，之後變快，最後 10 秒每秒嗶，時間到響鈴', async () => {
  const p = await open(), T = p.T;
  p.button('計時器').click();
  p.button('2 分').click();
  p.button('開始計時').click();
  T.advance(89000);
  assert.equal(p.text('#timer-clock'), '00:31');
  assert.ok(p.$('.timer-run'));
  T.advance(1200);
  assert.ok(p.$('.timer-warn'));
  assert.match(p.text('#alert-note'), /剩下 30 秒/);
  assert.ok(p.$('#flash-overlay').classList.contains('flash-warn'));
  T.advance(20000);
  assert.ok(p.$('.timer-last'));
  T.advance(10000);
  assert.ok(p.$('.timer-end'), '畫面顯示時間到');
  assert.ok(p.$('#flash-overlay').classList.contains('flash-boom'));

  const beeps = loud(T, 0.5), rings = loud(T, 0.8), m = music(T);
  for (let i = 0; i < 3; i++) assert.ok(beeps.some(t => near(t, 90 + i * 0.6, 0.05)), '叮咚 ' + i);
  for (let s = 10; s >= 1; s--) assert.ok(beeps.some(t => near(t, 120 - s, 0.05)), '倒數 ' + s);
  assert.ok(beeps.every(t => t > 89.9));
  assert.ok(near(Math.min(...rings), 120, 0.05));
  assert.ok(m.some(t => t < 1));
  assert.ok(!m.some(t => t > 90 && t < 92), '提醒時音樂讓開');
  assert.ok(!m.some(t => t > 109.95), '最後 10 秒沒有音樂');
  const rate = (a, b) => m.filter(t => t >= a && t < b).length / (b - a);
  assert.ok(rate(93, 109) > rate(20, 80) * 1.25, '提醒後變快');
  let max = 0;
  const main = m.filter(t => t < 89.5).sort((a, b) => a - b);
  main.forEach((t, i) => { if (i) max = Math.max(max, t - main[i - 1]); });
  assert.ok(max < 0.5, '音樂沒有中斷 ' + max);

  p.button('知道了').click();
  assert.ok(p.button('開始計時'));
  assert.ok(T.sounds.every(s => s.stop <= T.audioNow() + 0.1), '按了就安靜');
  assert.equal(p.w.eval('Clock.live.size + Clock.ringing.size'), 0);
  assert.equal(T.session.at(-1), 'auto');
  assert.ok(T.session.includes('playback'));
  assert.deepEqual(p.errors, []);
});

test('網頁被凍結時，提醒和鈴聲早就排好會準時響；聲音也停住的話，回來會重新對準', async () => {
  let p = await open(), T = p.T;
  p.w.go('timer');
  p.w.eval('Timer.set(60); Timer.setWarn(30); Timer.start()');
  T.advance(1000);
  T.freeze(55000, true);
  assert.ok(near(Math.min(...loud(T, 0.8)), 60, 0.05), '不靠程式也會響');
  T.advance(1000);
  assert.equal(p.text('#timer-clock'), '00:03', '時間沒有變慢');

  p = await open(); T = p.T;
  p.w.eval('Timer.set(120); Timer.start()');
  T.advance(5000);
  T.freeze(60000);
  T.advance(2000);
  T.advance(60000);
  const live = T.sounds.filter(s => s.stop > s.start + 0.05 && s.gain.peak === 0.8).map(s => s.start + s.offset);
  assert.ok(near(Math.min(...live.filter(t => t > 100)), 120, 0.05));

  // 回來時已經過頭了：馬上響
  p = await open(); T = p.T;
  p.w.eval('Timer.set(60); Timer.start()');
  T.advance(5000);
  T.freeze(100000);
  T.advance(500);
  assert.ok(p.w.eval('Timer.ended > 0'));
  assert.ok(T.sounds.some(s => s.gain.peak === 0.8 && s.stop > s.start && near(s.start, T.audioNow(), 0.7)));
});

test('暫停、繼續、加 1 分鐘、結束', async () => {
  const p = await open(), T = p.T;
  p.w.go('timer');
  p.w.eval('Timer.set(120); Timer.start()');
  T.advance(20000);
  p.button('暫停').click();
  const at = T.audioNow();
  T.advance(300000);
  assert.ok(T.sounds.every(s => s.stop <= at + 0.1 || s.start > at + 299), '暫停時安靜');
  assert.equal(p.text('#timer-clock'), '01:40');
  p.button('＋1 分鐘').click();
  assert.equal(p.text('#timer-clock'), '02:40');
  p.button('繼續').click();
  T.advance(100000);
  assert.equal(p.text('#timer-clock'), '01:00');
  p.button('＋1 分鐘').click();
  T.advance(115000);
  assert.equal(p.text('#timer-clock'), '00:05');
  p.button('結束').click();
  assert.ok(p.button('開始計時'));
  assert.equal(p.w.eval('Clock.live.size'), 0);
  T.advance(20000);
  assert.ok(p.button('開始計時'), '結束後不會再跳時間到');
});

test('去別的頁面計時不會停，下面有一條顯示時間；關掉再打開會接著算', async () => {
  let p = await open(), T = p.T;
  p.w.go('timer');
  p.w.eval('Timer.set(300); Timer.start()');
  p.w.go('checklist');
  T.advance(10000);
  assert.ok(!p.$('#timer-bar').classList.contains('hidden'));
  assert.match(p.text('#timer-bar'), /04:50/);
  p.w.go('undercover');
  p.w.eval('AppState.clearAllActive()');
  T.advance(10000);
  assert.match(p.text('#timer-bar'), /04:40/);
  const saved = p.storage();
  T.now += 60000;
  p = await open(saved, T);
  assert.match(p.text('#timer-bar'), /03:40/);
  T.advance(220000);
  assert.match(p.text('#timer-bar'), /時間到/);
  p.button('知道了').click();
  assert.ok(p.$('#timer-bar').classList.contains('hidden'));

  // 關掉時剛好到時間，10 分鐘內回來會說時間到，很久以後就不說
  const past = min => ({ camping_helper_timer_v1: JSON.stringify({ sec: 60, warn: 30, full: 60, endAt: 1.8e12 + T.now - min * 60000 }) });
  p = await open(past(3), T);
  assert.match(p.text('#timer-bar'), /時間到/);
  p = await open(past(30), T);
  assert.ok(p.$('#timer-bar').classList.contains('hidden'));
  p = await open({ camping_helper_timer_v1: '{"sec":"x","full":-1,"endAt":"y"}', camping_helper_music_v1: 'toString' }, T);
  assert.equal(p.w.eval('Music.id'), 'camp');
  assert.deepEqual(p.errors, []);
});

test('換音樂、關音樂、靜音、試聽', async () => {
  const p = await open(), T = p.T;
  p.w.go('timer');
  p.$$('.pill').find(b => b.textContent.includes('冒險')).click();
  T.advance(2000);
  assert.ok(music(T).length > 5, '點了會試聽');
  p.$$('.pill').find(b => b.textContent.includes('不要音樂')).click();
  p.w.go('lobby');
  T.sounds.length = 0;
  p.w.go('timer');
  p.w.eval('Timer.set(60); Timer.start()');
  T.advance(59000);
  assert.equal(music(T).length, 0);
  assert.ok(loud(T, 0.5).length > 10, '關掉音樂還是有提醒');
  p.$('#btn-mute').click();
  assert.match(p.text('#timer-sound'), /不會有聲音/);
  assert.equal(p.w.eval('AudioEngine.out.gain.value'), 0);
  p.$('#btn-mute').click();
  assert.equal(p.w.eval('AudioEngine.out.gain.value'), 1);
  p.w.eval('Timer.reset()');
  T.advance(1000);
  T.sounds.length = 0;
  p.button('試聽提醒').click();
  T.advance(9000);
  assert.ok(loud(T, 0.8).length && loud(T, 0.5).length > 5);
  assert.equal(p.w.eval('Clock.live.size + Clock.ringing.size'), 0);
});

test('計時時螢幕保持亮著，停了就放開；不支援會說明', async () => {
  let p = await open(), T = p.T;
  p.w.go('timer');
  p.w.eval('Timer.start()');
  await wait();
  assert.equal(T.wake.length, 1);
  T.advance(1000);
  assert.equal(p.text('#timer-sound'), '');
  p.w.eval('Timer.reset()');
  await wait();
  assert.equal(T.wake[0].released, true);

  p = await open({}, fakeTime(), w => { delete w.navigator.wakeLock; });
  p.w.go('timer');
  p.w.eval('Timer.start()');
  p.T.advance(1000);
  assert.match(p.text('#timer-sound'), /螢幕/);
});

test('遊戲的倒數用同一套音樂和提醒，離開遊戲就安靜', async () => {
  const p = await open(), T = p.T;
  p.w.go('spyfall');
  p.w.eval('_g.chgMin(-20); _g.start()');
  p.w.eval("GAMES.spyfall(document.getElementById('app-main')); _g.chgMin(-20)");
  p.w.eval('PassReveal.start = (r, o) => o.onComplete()');
  p.w.eval('_g.start(); _g.toggleTimer()');
  const t0 = T.now / 1000;
  T.advance(91000);
  assert.equal(p.text('#sf-clock'), '00:29');
  assert.ok(p.$('#sf-clock').classList.contains('clock-warn'));
  assert.ok(loud(T, 0.5).some(t => near(t, t0 + 90, 0.05)));
  assert.ok(music(T).length > 100);
  p.button('+1 分鐘').click();
  assert.equal(p.text('#sf-clock'), '01:29');
  p.$('#btn-back').click();
  p.button('離開').click();
  const end = T.audioNow();
  T.advance(200000);
  assert.ok(T.sounds.every(s => s.start <= end + 0.1 || s.stop <= end + 0.1));
  assert.deepEqual(p.errors, []);
});

test('傳炸彈有音樂，但沒有任何快到的提醒，也沒有顯示時間', async () => {
  const p = await open(), T = p.T;
  p.w.go('pass_bomb');
  p.button('點燃引信').click();
  const total = p.w.eval('[...Clock.live][0].endAt - Date.now()');
  for (let t = 0; t < total - 1000; t += 500) {
    T.advance(500);
    assert.ok(p.$('#alert-note').classList.contains('hidden'));
    assert.ok(!p.$('.clock-warn') && !p.$('.clock-last'));
    assert.equal(p.w.eval('[...Clock.live][0].phase'), 'run');
  }
  assert.equal(loud(T, 0.5).length + loud(T, 0.8).length, 0);
  assert.ok(music(T).length > 50);
  T.advance(1500);
  assert.match(p.text('#app-main'), /BOOM/);
  assert.equal(p.w.eval('Clock.live.size + Clock.ringing.size'), 0);
});

test('計時器和遊戲倒數同時開，只有一首音樂', async () => {
  const p = await open(), T = p.T;
  p.w.eval('Timer.set(600); Timer.start()');
  T.advance(5000);
  p.w.go('pass_bomb');
  p.w.eval('_g.ignite()');
  const t = T.now / 1000;
  T.advance(8000);
  const owners = p.w.eval('[...Clock.live].map(c => c.nodes.length)');
  assert.equal(owners.length, 2);
  const starts = music(T).filter(x => x > t + 1 && x < t + 7);
  assert.ok(starts.length < 45, '兩首疊在一起 ' + starts.length);
  p.w.eval('_g.stop()');
  T.advance(3000);
  assert.ok(music(T).some(x => x > t + 9), '遊戲停了，計時器的音樂回來');
});
