/**
 * audio.js —— 音效
 *
 * 没有任何音频文件：所有声音都是 Web Audio 现场合成的几十毫秒波形。
 * 好处是仓库里不用塞素材、不涉及版权，也不怕加载失败。
 *
 * 对外只暴露 window.SFX：merge(level) / drop() / over() / toggleMute() / isMuted()
 * 浏览器不支持 Web Audio 时，这里全是空函数，游戏照跑。
 */

(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var muted = false;

  try {
    muted = localStorage.getItem('suika.muted') === '1';
  } catch (e) {
    /* file:// 下可能读不到，无所谓 */
  }

  function audioCtx() {
    if (muted) return null;
    if (ctx) {
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) { /* 忽略 */ }
      }
      return ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.28;
      master.connect(ctx.destination);
    } catch (e) {
      return null;
    }
    return ctx;
  }

  /**
   * 一个短音：频率从 freq 滑到 freq*slide，dur 毫秒内衰减完。
   */
  function tone(freq, dur, type, gain, slide, delay) {
    var c = audioCtx();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    var g = c.createGain();

    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slide && slide !== 1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur / 1000);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.2, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur / 1000);

    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur / 1000 + 0.02);
  }

  var SFX = {
    // 合成：等级越高音越高，再加一个五度，听起来「合上了」
    merge: function (level) {
      if (muted) return;
      var base = 320 * Math.pow(1.13, level || 0);
      tone(base, 130, 'triangle', 0.22, 1.5);
      tone(base * 1.5, 180, 'sine', 0.12, 1.2, 40);
    },

    // 落下：闷闷的一声
    drop: function () {
      if (muted) return;
      tone(120, 90, 'sine', 0.18, 0.6);
    },

    // 结束：三连降
    over: function () {
      if (muted) return;
      tone(320, 220, 'triangle', 0.2, 0.85, 0);
      tone(240, 240, 'triangle', 0.18, 0.85, 130);
      tone(160, 380, 'triangle', 0.16, 0.8, 280);
    },

    toggleMute: function () {
      muted = !muted;
      try { localStorage.setItem('suika.muted', muted ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (!muted) tone(520, 80, 'sine', 0.12, 1.1); // 打开时给个提示音
      return muted;
    },

    isMuted: function () {
      return muted;
    }
  };

  window.SFX = SFX;
})();
