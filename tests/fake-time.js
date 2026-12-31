'use strict';
// 假時鐘和假喇叭：可以快轉時間，並記下每個聲音排在什麼時候
module.exports = function fakeTime() {
  const timers = new Map();
  let nextId = 1;
  const T = {
    now: 0, audioOffset: 0, sounds: [], state: 'running', wake: [], vibrate: [], session: [],
    audioNow: () => (T.now - T.audioOffset) / 1000,
    advance(ms) {
      const end = T.now + ms;
      for (;;) {
        let pick = null;
        for (const [i, t] of timers) if (t.at <= end && (!pick || t.at < pick[1].at)) pick = [i, t];
        if (!pick) break;
        T.now = Math.max(T.now, pick[1].at);
        if (pick[1].rep) pick[1].at = T.now + pick[1].ms; else timers.delete(pick[0]);
        pick[1].fn();
      }
      T.now = end;
    },
    // 網頁被凍結，這段時間程式沒有執行；audio 為 false 時聲音也停住
    freeze(ms, audio = false) {
      T.now += ms;
      if (!audio) T.audioOffset += ms;
    },
    // 還會響或已經響過的聲音（換算成假時鐘的秒數）
    heard: () => T.sounds.filter(s => s.stop > s.start && s.on()).map(s => ({ ...s, wall: s.start + s.offset })),
    before(w) {
      w.setInterval = (fn, ms) => { timers.set(nextId, { fn, ms: Math.max(1, ms), at: T.now + ms, rep: true }); return nextId++; };
      w.setTimeout = (fn, ms = 0) => { timers.set(nextId, { fn, at: T.now + ms }); return nextId++; };
      w.clearInterval = w.clearTimeout = i => timers.delete(i);
      w.requestAnimationFrame = fn => { timers.set(nextId, { fn: () => fn(T.now), at: T.now + 16 }); return nextId++; };
      w.cancelAnimationFrame = i => timers.delete(i);
      w.performance.now = () => T.now;
      w.Date.now = () => 1.8e12 + T.now;
      w.navigator.vibrate = p => { T.vibrate.push([T.now, p]); return true; };
      w.navigator.audioSession = { set type(v) { T.session.push(v); } };
      w.navigator.wakeLock = { request: async () => { const l = { released: false, addEventListener() {}, release: async () => { l.released = true; } }; T.wake.push(l); return l; } };
      w.AudioContext = class {
        constructor() { this.destination = { root: true }; }
        get state() { return T.state; }
        get currentTime() { return T.audioNow(); }
        async resume() {}
        async suspend() {}
        createGain() {
          const g = { to: null, peak: 0, connect(n) { g.to = n; }, disconnect() { g.to = null; g.cut = T.audioNow(); } };
          g.gain = { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime(v) { g.peak = Math.max(g.peak, v); } };
          return g;
        }
        createOscillator() {
          const s = { offset: T.audioOffset / 1000 };
          const o = {
            frequency: { setValueAtTime(v) { s.hz = v; } }, connect(n) { s.gain = n; },
            start(t) { s.start = t; s.wave = o.type; T.sounds.push(s); },
            stop(t = T.audioNow()) { s.stop = Math.min(s.stop ?? Infinity, t); }
          };
          s.on = () => true;
          return o;
        }
      };
    }
  };
  return T;
};
