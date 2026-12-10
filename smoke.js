// 无浏览器的逻辑自测：用假 DOM / 假 canvas 把 game.js 跑起来
// 目的：不改代码就能验证「投放 → 下落 → 合成 → 计分 → 判负 → 重开」这条链路
// 用法：node tests/smoke.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

let clock = 0;

const noop = () => {};
const gradient = { addColorStop: noop };

// 画布上下文：所有方法都是空操作，属性随便赋
const fakeCtx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
    return noop;
  },
  set(target, key, value) {
    target[key] = value;
    return true;
  }
});

// 固定随机种子，让测试每次结果一致（不然随机水果表会让断言忽好忽坏）
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seededMath = Object.create(Math);
seededMath.random = mulberry32(20261203);

function makeEl(extra) {
  const listeners = {};
  return Object.assign({
    textContent: '',
    style: {},
    listeners,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 560, height: 560 }),
    dispatch(type, evt) { (listeners[type] || []).forEach(fn => fn(evt)); }
  }, extra || {});
}

const canvas = makeEl({
  width: 560,
  height: 560,
  getContext: () => fakeCtx
});

const els = {
  game: canvas,
  score: makeEl(),
  best: makeEl(),
  next: makeEl(),
  overlay: makeEl(),
  'final-score': makeEl(),
  'overlay-hint': makeEl(),
  'overlay-title': makeEl(),
  restart: makeEl(),
  boot: makeEl(),
  'error-banner': makeEl()
};

const store = {};
let rafCb = null;
const winListeners = {};

const sandbox = {
  console,
  performance: { now: () => clock },
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  },
  requestAnimationFrame: cb => { rafCb = cb; return 1; },
  document: {
    getElementById: id => els[id] || makeEl(),
    body: { innerHTML: '' }
  },
  devicePixelRatio: 1,
  Math: seededMath,
  Date, Number, String, Object, Array, Set, JSON, isNaN, parseInt, parseFloat,
  setTimeout, clearTimeout
};
sandbox.window = sandbox;
sandbox.window.addEventListener = (type, fn) => { (winListeners[type] = winListeners[type] || []).push(fn); };
sandbox.globalThis = sandbox;

const context = vm.createContext(sandbox);

['vendor/matter.min.js', 'config.js', 'paint.js', 'audio.js', 'game.js'].forEach(file => {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInContext(code, context, { filename: file });
});

const game = sandbox.window.__game;
if (!game) throw new Error('game.js 没初始化出 __game，可能在启动时就抛错了');
if (typeof sandbox.window.Matter === 'undefined') throw new Error('Matter 没挂到 window');

const state = game.state;

function tick(frames) {
  for (let i = 0; i < (frames || 1); i++) {
    clock += 16.7;
    if (rafCb) rafCb(clock);
  }
}

function pressSpace() {
  (winListeners.keydown || []).forEach(fn => fn({ key: ' ', preventDefault() {} }));
}

// ---------- 1. 开局 ----------
tick(5);
if (state.fruits.size !== 0) throw new Error('初始画布上不该有水果');

// ---------- 2. 键盘投放 40 次 ----------
for (let i = 0; i < 40; i++) {
  pressSpace();
  tick(30);
}
tick(60);

const phase1 = {
  drops: 40,
  score: state.score,
  fruitsOnScreen: state.fruits.size,
  running: state.running
};
console.log('phase1 =', JSON.stringify(phase1));

if (state.score <= 0) throw new Error('投放 40 次一次都没合成，合成链路可能断了');
if (state.fruits.size <= 0) throw new Error('画布上应该有水果');

// 水果不能穿出圆罐（罐子现在是个圆，越界判断也改成半径）
const CX = vm.runInContext('CFG.width / 2', context);
const CY = vm.runInContext('CFG.height / 2', context);
const R = vm.runInContext('CFG.radius', context);
state.fruits.forEach(function (body) {
  const r = body.circleRadius;
  const d = Math.hypot(body.position.x - CX, body.position.y - CY);
  if (d + r > R + 8) {
    throw new Error('有水果穿出了圆罐：距圆心 ' + d.toFixed(1) + '，半径 ' + r);
  }
});

// ---------- 3. 鼠标投放，直到堆满判负 ----------
let extra = 0;
while (state.running && extra < 500) {
  const x = 120 + ((extra * 53) % 320);
  canvas.dispatch('mousedown', { clientX: x });
  tick(30);
  extra++;
}
tick(60);

if (state.running) throw new Error('堆到 ' + extra + ' 个还没判负，判负条件可能失效');
if (!store['suika.best']) throw new Error('结束后应该把最高分写进 localStorage');
console.log('判负发生在再多投 ' + extra + ' 个之后，最高分=' + store['suika.best']);

// ---------- 4. 重开 ----------
game.restart();
tick(3);
if (state.fruits.size !== 0) throw new Error('重开后画布上还有旧水果');
if (state.score !== 0) throw new Error('重开后分数没清零');
if (!state.running) throw new Error('重开后应该恢复运行');

// ---------- 5. 合成链要按 config.js 里的表往上走 ----------
game.restart();
tick(2);
const lowest = vm.runInContext('FRUITS[0].r', context);
const highest = vm.runInContext('FRUITS[FRUITS.length - 1].r', context);
if (!(highest > lowest)) throw new Error('水果表应该是从小到大排的');
if (vm.runInContext('FRUITS.length', context) < 5) throw new Error('合成链太短了');

// ---------- 6. 九个水果都要能画出来（画法写在 paint.js，不能有任何一个抛错） ----------
const Paint = sandbox.Paint;
if (!Paint) throw new Error('paint.js 没挂到 window.Paint');
const fruitCount = vm.runInContext('FRUITS.length', context);
for (let level = 0; level < fruitCount; level++) {
  const radius = vm.runInContext('FRUITS[' + level + '].r', context);
  Paint.fruit(fakeCtx, level, radius);   // 抛错就直接把测试打挂
}
console.log('绘制自检通过：' + fruitCount + ' 种水果都不抛错');

// ---------- 7. 高分屏（Windows 150% 缩放）下画布像素要跟着放大 ----------
sandbox.devicePixelRatio = 2;
tick(2);
if (canvas.width !== 560 * 2 || canvas.height !== 560 * 2) {
  throw new Error('window.devicePixelRatio=2 时画布像素应为 1120×1120，实际=' +
    canvas.width + '×' + canvas.height);
}

console.log('SMOKE TEST PASSED');
