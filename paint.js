/**
 * paint.js —— 画水果
 *
 * 参照图一那种扁平插画：纯色块 + 细描边 + 少量高光，不用 emoji。
 * 好处是九个水果风格统一、在 Windows/手机/任何系统上都长一样，
 * 而且两个西瓜一眼能分出大小。
 *
 * 对外只有一个函数：window.Paint.fruit(ctx, level, r)
 * 调用前调用方已经把坐标系平移到水果中心、并按刚体角度旋转好了。
 */

(function () {
  'use strict';

  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shade(hex, amount) {
    var c = hexToRgb(hex);
    var r = Math.max(0, Math.min(255, c[0] + amount));
    var g = Math.max(0, Math.min(255, c[1] + amount));
    var b = Math.max(0, Math.min(255, c[2] + amount));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function circle(ctx, x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function ring(ctx, r, width, color) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // 固定种子的伪随机：同一个水果每一帧的籽和条纹位置必须一样，不能抖
  function rng(seed) {
    var s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  // ---------------- 每种水果 ----------------

  function blueberry(ctx, r) {
    var g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#8b79e6');
    g.addColorStop(1, '#4a3aa0');
    circle(ctx, 0, 0, r, g);
    ring(ctx, r - r * 0.04, r * 0.09, 'rgba(52,36,120,0.6)');

    // 顶上那个星形凹口：小一点、暗一点，否则像一朵花
    ctx.save();
    ctx.translate(0, -r * 0.16);
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (Math.PI * 2 * i) / 10 - Math.PI / 2;
      var rad = (i % 2 === 0 ? r * 0.34 : r * 0.15);
      var x = Math.cos(a) * rad;
      var y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(150,132,235,0.6)';
    ctx.fill();
    ctx.restore();
  }

  function raspberry(ctx, r) {
    circle(ctx, 0, 0, r, '#c93550');

    // 颗粒：小而密，才像树莓；大而稀就成了「撒糖饼干」
    var rand = rng(7);
    var n = 26;
    for (var i = 0; i < n; i++) {
      var ringIdx = i < 13 ? 0 : 1;
      var a = (i / n) * Math.PI * 2 * 2 + rand() * 0.25 + ringIdx * 0.3;
      var d = r * (ringIdx === 0 ? 0.66 : 0.34) + rand() * r * 0.06;
      circle(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.115, '#e55873');
    }
    circle(ctx, 0, 0, r * 0.16, '#f08195');
    ring(ctx, r - r * 0.02, r * 0.06, 'rgba(140,25,55,0.45)');
  }

  function citrus(ctx, r, rind, pith, flesh, core) {
    circle(ctx, 0, 0, r, rind);
    circle(ctx, 0, 0, r * 0.9, pith);

    // 一圈实心扇形果肉，瓣和瓣之间留白缝——这是「切开的水果」的关键特征
    var n = 9;
    var gap = 0.09;
    for (var i = 0; i < n; i++) {
      var a0 = (i / n) * Math.PI * 2 + gap;
      var a1 = ((i + 1) / n) * Math.PI * 2 - gap;
      var g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.8);
      g.addColorStop(0, flesh);
      g.addColorStop(1, shade(flesh, -14));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.8, a0, a1);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    }

    // 每瓣中间一道浅色筋
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = Math.max(1, r * 0.028);
    for (var k = 0; k < n; k++) {
      var a = ((k + 0.5) / n) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18);
      ctx.lineTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74);
      ctx.stroke();
    }

    circle(ctx, 0, 0, r * 0.17, core);
  }

  function orange(ctx, r) {
    citrus(ctx, r, '#ef8417', '#fde3bd', '#f9a63b', '#fff2d4');
  }

  function lemon(ctx, r) {
    citrus(ctx, r, '#e4c22f', '#fdf4c4', '#f7dd64', '#fffce4');
  }

  // 柚子：厚白瓤 + 十瓣果肉，中间一圈浅黄。
  // 和柠檬的区别：柠檬是细线分瓣的整颗，柚子是实心扇形瓣 + 很厚的瓤。
  function pomelo(ctx, r) {
    circle(ctx, 0, 0, r, '#e6c443');
    circle(ctx, 0, 0, r * 0.93, '#fbf3cf');

    var n = 10;
    for (var i = 0; i < n; i++) {
      var a0 = (i / n) * Math.PI * 2 + 0.055;
      var a1 = ((i + 1) / n) * Math.PI * 2 - 0.055;
      var wedge = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.8);
      wedge.addColorStop(0, '#fbe283');
      wedge.addColorStop(1, '#f4ce4a');
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.8, a0, a1);
      ctx.closePath();
      ctx.fillStyle = wedge;
      ctx.fill();
    }

    // 每瓣靠外的一道浅色筋
    ctx.strokeStyle = 'rgba(253,243,207,0.75)';
    ctx.lineWidth = Math.max(1, r * 0.03);
    for (var k = 0; k < n; k++) {
      var a = (k / n) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
      ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
      ctx.stroke();
    }

    circle(ctx, 0, 0, r * 0.22, '#fdf6d8');
    circle(ctx, 0, 0, r * 0.1, '#f7e39a');
    ring(ctx, r - r * 0.03, r * 0.045, 'rgba(190,150,40,0.55)');
  }

  function kiwi(ctx, r) {
    circle(ctx, 0, 0, r, '#a5c659');
    ring(ctx, r - r * 0.03, r * 0.07, '#8aa348');

    circle(ctx, 0, 0, r * 0.42, '#f6f7e6');

    var rand = rng(21);
    ctx.fillStyle = '#2f3423';
    for (var i = 0; i < 14; i++) {
      var a = (i / 14) * Math.PI * 2 + rand() * 0.2;
      var d = r * 0.62;
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.05, r * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    circle(ctx, 0, 0, r * 0.1, '#e9efcf');
  }

  function tomato(ctx, r) {
    circle(ctx, 0, 0, r, '#e5453f');
    circle(ctx, 0, 0, r * 0.84, '#f0605c');

    // 中间那朵「花」：几瓣浅色果肉
    var rand = rng(33);
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2 + rand() * 0.12;
      var d = r * 0.36;
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.3, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(248,168,160,0.9)';
      ctx.fill();
      ctx.restore();
    }
    circle(ctx, 0, 0, r * 0.16, '#f7c86a');
  }

  function coconut(ctx, r) {
    // 照参考图：白瓤为主，只留一圈很薄的棕壳
    circle(ctx, 0, 0, r, '#fbf8f1');
    ring(ctx, r - r * 0.05, r * 0.1, '#8a5a33');
    ring(ctx, r * 0.84, r * 0.035, 'rgba(196, 210, 208, 0.75)');
    circle(ctx, 0, 0, r * 0.82, '#ffffff');
  }

  function melonHalf(ctx, r) {
    circle(ctx, 0, 0, r, '#dceae4');
    circle(ctx, 0, 0, r * 0.92, '#eb4d63');
    circle(ctx, 0, 0, r * 0.8, '#f58fa2');

    var rand = rng(11);
    ctx.fillStyle = '#241a1a';
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * Math.PI * 2 + rand() * 0.16;
      var d = r * 0.58;
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.045, r * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function melonWhole(ctx, r) {
    var g = ctx.createRadialGradient(-r * 0.3, -r * 0.38, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#8ed889');
    g.addColorStop(0.55, '#54b45a');
    g.addColorStop(1, '#3f9a46');
    circle(ctx, 0, 0, r, g);

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    // 深绿色的斜向瓜纹（参考图里是一道道粗斜纹，不是竖条）
    ctx.strokeStyle = '#2c7233';
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.24;
    var lanes = [-0.72, -0.24, 0.24, 0.72];
    for (var i = 0; i < lanes.length; i++) {
      var x = lanes[i] * r;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.5, -r * 1.1);
      ctx.quadraticCurveTo(x + r * 0.55, 0, x - r * 0.35, r * 1.1);
      ctx.stroke();
    }

    // 左下那道白色高光
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, Math.PI * 0.66, Math.PI * 1.03);
    ctx.stroke();
    ctx.restore();
  }

  var PAINTERS = {
    blueberry: blueberry,
    raspberry: raspberry,
    orange: orange,
    lemon: lemon,
    pomelo: pomelo,
    kiwi: kiwi,
    tomato: tomato,
    coconut: coconut,
    'melon-half': melonHalf,
    'melon-whole': melonWhole
  };

  function fruit(ctx, level, r) {
    var f = FRUITS[level];
    var painter = f && f.kind ? PAINTERS[f.kind] : null;

    if (painter) {
      painter(ctx, r);
      return true;
    }

    // 兜底：没写画法的水果，还是用之前的「圆 + emoji」
    if (!f) return false;
    var grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.6)');
    grad.addColorStop(0.45, f.color);
    grad.addColorStop(1, shade(f.color, -30));
    circle(ctx, 0, 0, r, grad);
    if (f.emoji) {
      ctx.font = Math.round(r * 1.25) + 'px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.emoji, 0, r * 0.04);
    }
    return true;
  }

  window.Paint = { fruit: fruit, shade: shade };
})();
