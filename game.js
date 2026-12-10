/**
 * game.js —— 主逻辑
 *
 * 结构刻意拆成三块，方便你（和 AI）单独改：
 *   1. 物理世界：墙、水果刚体、什么时候算合成
 *   2. 规则：投放、计分、判负
 *   3. 表现：canvas 绘制、输入、HUD
 *
 * 所有数值都在 config.js 里，这里不写魔法数字。
 */

// 任何未捕获的错误都写到页面上，别让它只消失在控制台里
window.addEventListener('error', function (evt) {
  var el = document.getElementById('error-banner');
  if (!el) return;
  el.textContent = '出错了：' + (evt.message || evt.error) +
    (evt.filename ? '（' + evt.filename.split('/').pop() + ':' + evt.lineno + '）' : '');
  el.classList.remove('is-hidden');
});

(function () {
  'use strict';

  function banner(msg) {
    var el = document.getElementById('error-banner');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('is-hidden');
  }

  if (typeof Matter === 'undefined') {
    banner('物理引擎没加载成功：请确认 vendor/matter.min.js 存在，或查看下面的载入说明。');
    return;
  }

  if (typeof CFG === 'undefined' || typeof FRUITS === 'undefined') {
    banner('config.js 没加载成功：请确认它和 index.html 在同一个文件夹里。');
    return;
  }

  const { Engine, Composite, Bodies, Body, Events } = Matter;
  const W = CFG.width;
  const H = CFG.height;

  const canvas = document.getElementById('game');
  if (!canvas || !canvas.getContext) {
    banner('找不到画布：浏览器可能太旧，或页面被改动过。');
    return;
  }
  const ctx = canvas.getContext('2d');
  const elScore = document.getElementById('score');
  const elBest = document.getElementById('best');
  const elNext = document.getElementById('next');
  const overlay = document.getElementById('overlay');
  const elFinal = document.getElementById('final-score');
  const elOverlayHint = document.getElementById('overlay-hint');
  const elOverlayTitle = document.getElementById('overlay-title');
  const btnRestart = document.getElementById('restart');
  const elError = document.getElementById('error-banner');
  const intro = document.getElementById('intro');
  const btnStart = document.getElementById('start');
  const btnSound = document.getElementById('sound');
  const elMaxFruit = document.getElementById('max-fruit');

  // 出错时把原因写到页面上，而不是只在控制台里（不然用户只能看到一块黑屏）
  function showError(msg) {
    if (!elError) return;
    elError.textContent = '出错了：' + msg;
    elError.classList.remove('is-hidden');
  }

  // localStorage 在 file:// 或隐私模式下可能直接抛异常，不能让它拖垮整个游戏
  function readBest() {
    try {
      return Number(localStorage.getItem(CFG.bestKey) || 0) || 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest(v) {
    try {
      localStorage.setItem(CFG.bestKey, String(v));
    } catch (e) {
      /* 存不了就算了，不影响玩 */
    }
  }

  // ---------------------------------------------------------------- 状态

  const state = {
    running: true,
    score: 0,
    best: readBest(),
    maxLevel: 0,       // 本局合到过的最大一级（结束时展示）
    aimX: W / 2,
    current: 0,        // 手上待投放的等级
    next: 0,           // 下一个
    cooldownUntil: 0,  // 冷却结束时间
    lastPressAt: -9999, // 上一次按下（给 click 兜底去重）
    pending: [],       // 本帧待处理的合成
    particles: [],
    floaters: [],      // 合成时飘起来的 +N
    shakeUntil: 0,     // 屏幕震动的截止时间
    shakePower: 0,
    fruits: new Set()
  };

  // ---------------------------------------------------------------- 物理

  const CX = W / 2;
  const CY = H / 2;
  const R = CFG.radius;   // 内圈半径

  const engine = Engine.create({ positionIterations: 8, velocityIterations: 6 });
  engine.gravity.y = CFG.gravity;
  const world = engine.world;

  // 圆形容器：用 72 块切向的小墙拼成一个圈。
  // 直接画一个圆当墙是不行的——物理引擎只认多边形，圆弧必须拆成折线。
  (function buildRing() {
    const segs = 72;
    const t = 26;                       // 墙厚
    const opts = { isStatic: true, friction: CFG.friction, restitution: 0, label: 'wall' };
    const parts = [];
    for (let i = 0; i < segs; i++) {
      const a = (Math.PI * 2 * i) / segs;
      const segLen = ((Math.PI * 2 * (R + t / 2)) / segs) * 1.2; // 稍微搭接，别留缝
      const x = CX + Math.cos(a) * (R + t / 2);
      const y = CY + Math.sin(a) * (R + t / 2);
      const seg = Bodies.rectangle(x, y, segLen, t, opts);
      Body.setAngle(seg, a + Math.PI / 2);   // 长边贴着切线
      parts.push(seg);
    }
    Composite.add(world, parts);
  })();

  /**
   * 落点：横向上可以放满整个画面宽度（不再挤在圆中间那一小段）。
   *
   * 但罐子是圆的，越靠边圆越矮，所以「越往两边，投放点沿圆周往下滑」——
   * 就像水果顺着杯沿滑到你要的位置。这样既能点最左边/最右边，
   * 又不会把水果生成到圆外面去。
   */
  function dropPoint(level, aimX) {
    const r = FRUITS[level].r;
    const limit = Math.max(0, R - r - 1);            // 横向最远能到哪
    const dx = clamp(aimX - CX, -limit, limit);
    const dyMax = Math.sqrt(Math.max(0, limit * limit - dx * dx)); // 这个 x 上，水果能到达的最高点
    const y = Math.max(CFG.dropY, CY - dyMax + 2);
    return { x: CX + dx, y: y };
  }

  function makeFruit(level, x, y) {
    const f = FRUITS[level];
    const body = Bodies.circle(x, y, f.r, {
      label: 'fruit',
      restitution: CFG.restitution,
      friction: CFG.friction,
      frictionStatic: CFG.frictionStatic,
      slop: CFG.slop,
      density: 0.001
    });
    body.plugin = { level, born: performance.now(), overTime: 0, merged: false };
    return body;
  }

  function addFruit(level, x, y) {
    const body = makeFruit(level, x, y);
    Composite.add(world, body);
    state.fruits.add(body);
    return body;
  }

  function removeFruit(body) {
    state.fruits.delete(body);
    Composite.remove(world, body);
  }

  // 两个同级水果碰到一起 → 记进待合成队列（不在碰撞回调里直接删刚体，容易出诡异 bug）
  Events.on(engine, 'collisionStart', function (evt) {
    for (let i = 0; i < evt.pairs.length; i++) {
      const a = evt.pairs[i].bodyA;
      const b = evt.pairs[i].bodyB;
      if (a.label !== 'fruit' || b.label !== 'fruit') continue;
      if (a.plugin.merged || b.plugin.merged) continue;
      if (a.plugin.level !== b.plugin.level) continue;
      if (a.plugin.level >= FRUITS.length - 1) continue; // 西瓜封顶，不再合
      a.plugin.merged = true;
      b.plugin.merged = true;
      state.pending.push({ a: a, b: b, level: a.plugin.level });
    }
  });

  function processMerges() {
    while (state.pending.length > 0) {
      const job = state.pending.pop();
      const x = (job.a.position.x + job.b.position.x) / 2;
      const y = (job.a.position.y + job.b.position.y) / 2;

      removeFruit(job.a);
      removeFruit(job.b);

      const merged = addFruit(job.level + 1, x, y);
      Body.setVelocity(merged, { x: 0, y: -1.4 }); // 轻轻弹一下，有点手感
      merged.plugin.popAt = performance.now();     // 新水果「弹出来」的动画起点

      const gained = scoreOfMerge(job.level);
      state.score += gained;
      state.maxLevel = Math.max(state.maxLevel, job.level + 1);

      burst(x, y, FRUITS[job.level + 1].color);
      floatUp(x, y, '+' + gained);
      if (job.level >= 3) shake(Math.min(2 + job.level, 9), 160);
      if (window.SFX) SFX.merge(job.level + 1);

      updateHUD();
    }
  }

  // ---------------------------------------------------------------- 规则

  function randomLevel() {
    return Math.floor(Math.random() * CFG.spawnLevels);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function drop() {
    const now = performance.now();
    if (!state.running || now < state.cooldownUntil) return;

    const level = state.current;
    const point = dropPoint(level, state.aimX);

    const body = addFruit(level, point.x, point.y);
    Body.setVelocity(body, { x: 0, y: 1 }); // 给一点初速，落得干脆
    if (window.SFX) SFX.drop();

    state.current = state.next;
    state.next = randomLevel();
    state.cooldownUntil = now + CFG.dropCooldown;
    updateHUD();
  }

  function checkGameOver(step) {
    const now = performance.now();
    let lost = false;

    state.fruits.forEach(function (body) {
      const p = body.plugin;
      const speed = Math.hypot(body.velocity.x, body.velocity.y);
      const young = now - p.born < 700;
      const pastLine = body.bounds.min.y < CFG.lineY;

      if (!young && pastLine && speed < CFG.settledSpeed) {
        p.overTime += step;
        if (p.overTime > CFG.overDelay) lost = true;
      } else {
        p.overTime = 0;
      }

      // 万一被挤出场外，清掉，别让它一直飘
      if (body.position.y > H + 300 || body.position.y < -300) removeFruit(body);
    });

    if (lost) endGame();
  }

  function endGame() {
    if (!state.running) return;
    state.running = false;
    if (state.score > state.best) {
      state.best = state.score;
      saveBest(state.best);
    }
    elOverlayTitle.textContent = '装满了';
    elOverlayHint.textContent = '水果堆过了虚线，就结束了';
    elFinal.textContent = String(state.score);
    if (elMaxFruit) elMaxFruit.textContent = FRUITS[state.maxLevel].emoji;
    overlay.classList.remove('is-hidden');
    if (window.SFX) SFX.over();
    updateHUD();
  }

  function restart() {
    state.fruits.forEach(function (body) {
      Composite.remove(world, body);
    });
    state.fruits.clear();
    state.pending.length = 0;
    state.particles.length = 0;
    state.floaters.length = 0;
    state.maxLevel = 0;
    state.shakeUntil = 0;
    state.score = 0;
    state.current = randomLevel();
    state.next = randomLevel();
    state.cooldownUntil = 0;
    state.running = true;
    overlay.classList.add('is-hidden');
    updateHUD();
  }

  function updateHUD() {
    elScore.textContent = String(state.score);
    elBest.textContent = String(Math.max(state.best, state.score));
    drawNextIcon();
  }

  // HUD 里的「下一个」用同一种画法，不用 emoji，风格才统一
  function drawNextIcon() {
    if (!elNext) return;
    if (!elNext.getContext || !window.Paint) {
      elNext.textContent = FRUITS[state.next].emoji;
      return;
    }
    const size = 44;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(size * dpr);
    if (elNext.width !== px) {
      elNext.width = px;
      elNext.height = px;
    }
    const g = elNext.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.save();
    g.translate(size / 2, size / 2);
    Paint.fruit(g, state.next, size * 0.42);
    g.restore();
  }

  // ---------------------------------------------------------------- 输入

  // 不用 Pointer Events：一些浏览器/内嵌预览里 pointerup 不触发，
  // 会用「点了没反应」的方式报复你。这里只用最老实的 mouse / touch。
  function aimFrom(clientX) {
    const rect = canvas.getBoundingClientRect();
    const ratio = rect.width > 0 ? W / rect.width : 1;
    const x = (clientX - (rect.left || 0)) * ratio;
    // NaN 一旦进到物理世界里，整个引擎都会变成一笔烂账，必须在门口拦住
    state.aimX = isFinite(x) ? clamp(x, 0, W) : W / 2;
  }

  function pressAt(clientX) {
    if (!state.running) return;
    state.lastPressAt = performance.now();
    aimFrom(clientX);
    drop(); // 按下即投放：不依赖 mouseup，手一松就掉
  }

  canvas.addEventListener('mousemove', function (evt) {
    if (state.running) aimFrom(evt.clientX);
  });

  canvas.addEventListener('mousedown', function (evt) {
    pressAt(evt.clientX);
  });

  // 兜底：个别环境把 mousedown 吞掉，但 click 还在
  canvas.addEventListener('click', function (evt) {
    if (performance.now() - state.lastPressAt < 600) return;
    pressAt(evt.clientX);
  });

  canvas.addEventListener('touchstart', function (evt) {
    const t = evt.touches[0];
    if (!t) return;
    evt.preventDefault();
    pressAt(t.clientX);
  }, { passive: false });

  canvas.addEventListener('touchmove', function (evt) {
    const t = evt.touches[0];
    if (!t || !state.running) return;
    evt.preventDefault();
    aimFrom(t.clientX);
  }, { passive: false });

  window.addEventListener('keydown', function (evt) {
    if (evt.key === 'ArrowLeft') {
      state.aimX = clamp(state.aimX - 12, 0, W);
      evt.preventDefault();
    } else if (evt.key === 'ArrowRight') {
      state.aimX = clamp(state.aimX + 12, 0, W);
      evt.preventDefault();
    } else if (evt.key === ' ' || evt.key === 'Enter') {
      drop();
      evt.preventDefault();
    }
  });

  btnRestart.addEventListener('click', restart);

  // 开场引导：点哪里都开始（按钮只是给个明确的落点）
  if (intro) {
    intro.addEventListener('click', function () {
      intro.classList.add('is-hidden');
    });
  }

  if (btnSound) {
    btnSound.addEventListener('click', function () {
      if (!window.SFX) return;
      const muted = SFX.toggleMute();
      btnSound.textContent = muted ? '🔇' : '🔊';
    });
  }

  // ---------------------------------------------------------------- 表现

  function burst(x, y, color) {
    for (let i = 0; i < 12; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 3.2;
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        life: 1,
        r: 1.5 + Math.random() * 2.5,
        color: color
      });
    }
  }

  function stepParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.vy += 0.12 * (dt / 16);
      p.life -= dt / 520;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  // 合成时飘起来的「+4」
  function floatUp(x, y, text) {
    state.floaters.push({ x: x, y: y - 18, text: text, life: 1 });
  }

  function stepFloaters(dt) {
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.y -= 0.55 * (dt / 16);
      f.life -= dt / 900;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
  }

  // 大水果合成时，画面轻微震一下
  function shake(power, ms) {
    state.shakePower = power;
    state.shakeUntil = performance.now() + ms;
  }

  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const r = clamp(((n >> 16) & 255) + amount, 0, 255);
    const g = clamp(((n >> 8) & 255) + amount, 0, 255);
    const b = clamp((n & 255) + amount, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // 画法全部交给 paint.js：这里只管「平移到哪、要不要转、透明度多少」
  function drawFruit(body, alpha, isGhost) {
    const level = body.plugin.level;
    const r = FRUITS[level].r;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(body.position.x, body.position.y);
    if (!isGhost) ctx.rotate(body.angle);

    // 刚合成出来的水果：从 0.55 倍弹到 1.05 倍，再落回 1 倍
    const popAt = body.plugin.popAt;
    if (popAt) {
      const t = (performance.now() - popAt) / 220;
      if (t < 1) {
        const k = t < 0.6
          ? 0.55 + (1.06 - 0.55) * (t / 0.6)
          : 1.06 - 0.06 * ((t - 0.6) / 0.4);
        ctx.scale(k, k);
      }
    }

    if (window.Paint) {
      Paint.fruit(ctx, level, r);
      // 统一一圈很细的边：像贴纸，也让它从格子上「浮」出来一点
      ctx.beginPath();
      ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1, r * 0.018);
      ctx.strokeStyle = 'rgba(90, 66, 40, 0.22)';
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = FRUITS[level].color;
      ctx.fill();
    }

    ctx.restore();
  }


  // 画布的「像素尺寸」必须跟着两件事走：
  //   1. 屏幕缩放（Windows 125%/150%）——不跟就会放大 1.5 倍再裁掉右下角
  //   2. CSS 显示尺寸——罐子被显示得比 560 逻辑像素还大时，要按比例提高分辨率，否则会糊
  function syncCanvasPixels() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    const cssW = rect && rect.width > 0 ? rect.width : W;
    const ratio = Math.max(1, cssW / W);
    const scale = dpr * ratio;
    const pw = Math.round(W * scale);
    const ph = Math.round(H * scale);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return scale;
  }

  function draw() {
    const scale = syncCanvasPixels();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 合成大水果时，整个画面轻轻抖一下
    const shakeLeft = state.shakeUntil - performance.now();
    ctx.save();
    if (shakeLeft > 0) {
      const p = state.shakePower * (shakeLeft / 160);
      ctx.translate((Math.random() - 0.5) * p, (Math.random() - 0.5) * p);
    }

    // 圆形罐子：先裁成圆，底和格都画在圆里
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    const step = 46;
    for (let gx = 0; gx < W; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // 警戒线：一条横跨圆的弦（圆里画不出「整条横线」，只能算弦长）
    const chord = Math.sqrt(Math.max(0, R * R - (CY - CFG.lineY) * (CY - CFG.lineY)));
    ctx.save();
    ctx.setLineDash([12, 8]);
    ctx.strokeStyle = '#e5443f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CX - chord, CFG.lineY);
    ctx.lineTo(CX + chord, CFG.lineY);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // 解除圆裁剪

    // 罐口：一圈白边 + 一圈很细的外沿，让圆从纸面上「立」起来
    ctx.beginPath();
    ctx.arc(CX, CY, R + 3, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fffdf7';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(CX, CY, R + 7, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(90, 66, 40, 0.25)';
    ctx.stroke();

    // 瞄准辅助线（从投放口画到罐底，超出圆的部分裁掉）
    if (state.running) {
      const point = dropPoint(state.current, state.aimX);
      const bottom = CY + Math.sqrt(Math.max(0, R * R - (point.x - CX) * (point.x - CX)));
      ctx.save();
      ctx.beginPath();
      ctx.arc(CX, CY, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.setLineDash([4, 10]);
      ctx.strokeStyle = 'rgba(60,55,45,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(point.x, bottom);
      ctx.stroke();
      ctx.restore();
    }

    // 水果
    state.fruits.forEach(function (body) {
      drawFruit(body, 1, false);
    });

    // 待投放的那一个
    if (state.running) {
      const point = dropPoint(state.current, state.aimX);
      drawFruit({ position: { x: point.x, y: point.y }, angle: 0, plugin: { level: state.current } }, 0.9, true);
    }

    // 粒子
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(p.life, 0);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 飘分
    for (let i = 0; i < state.floaters.length; i++) {
      const f = state.floaters[i];
      ctx.save();
      ctx.globalAlpha = Math.max(f.life, 0);
      ctx.font = 'bold 18px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = '#e4572e';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore(); // 收掉震动用的 save
  }

  // ---------------------------------------------------------------- 主循环

  const STEP = 1000 / 60;
  let last = performance.now();
  let acc = 0;

  function frame(t) {
    if (state.running) {
      let dt = t - last;
      last = t;
      if (dt > 80) dt = 80;      // 切标签页回来时别一下跳太多
      acc += dt;

      let guard = 0;
      while (acc >= STEP && guard < 5) {
        Engine.update(engine, STEP);
        processMerges();
        checkGameOver(STEP);
        acc -= STEP;
        guard++;
      }
      stepParticles(dt);
      stepFloaters(dt);
    } else {
      last = t;
      acc = 0;
    }

    draw();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- 启动

  state.current = randomLevel();
  state.next = randomLevel();
  updateHUD();
  requestAnimationFrame(frame);

  // 音效图标要反映「上次关没关」
  if (btnSound && window.SFX) {
    btnSound.textContent = SFX.isMuted() ? '🔇' : '🔊';
  }

  // 调试用：控制台里可以 __game.state 看状态、__game.restart() 重开
  window.__game = { state: state, engine: engine, restart: restart };
})();
