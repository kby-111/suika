/**
 * config.js —— 所有「可调的数字」都放这里
 *
 * 改玩法、调手感，优先改这个文件，别去 game.js 里翻。
 * 这样 AI 改动也只会动一处，不会把逻辑和数值搅在一起。
 */

// 游戏区域尺寸（逻辑坐标，和 index.html 里 canvas 的 width/height 保持一致）
// 罐子是个正圆：宽高相等，画面按半径算。
const CFG = {
  width: 560,
  height: 560,
  radius: 266,           // 内圈半径（水果能到达的最远距离）

  // 顶部警戒线：做成一条横跨圆的弦，水果停在这条弦上方就判负
  lineY: 150,
  // 待投放水果的悬停高度
  dropY: 84,
  // 两次投放之间的冷却（毫秒），防止手快连点
  dropCooldown: 420,

  // 物理手感
  gravity: 1.2,          // 越大掉得越快
  restitution: 0.08,     // 弹性，越大越「弹」
  friction: 0.45,        // 摩擦，影响水果会不会打滑
  frictionStatic: 0.7,   // 静摩擦，影响堆叠稳不稳
  slop: 0.05,            // 允许的穿透量

  // 判负：水果压线且速度低于下面这个值，持续 overDelay 毫秒就结束
  settledSpeed: 1.2,
  overDelay: 900,


  // 投放池：只会随机出前这几种（索引从 0 开始）
  spawnLevels: 5,

  // 存最高分用的 key
  bestKey: 'suika.best'
};

/**
 * 水果表：从最小的蓝莓到整个西瓜，共 10 级。
 * 两个同级水果碰在一起，会变成下一级。
 *
 *   r     半径（像素，决定体积和碰撞）
 *   kind  用哪种画法（见 paint.js），风格参照图一的扁平插画
 *   color 兜底颜色：万一 kind 没写画法，就画这个颜色的圆
 *   emoji 只给 HUD 和组织代码时看得懂，不参与画面
 *   name  只给日志和调参看，不影响运行
 */
const FRUITS = [
  { name: '蓝莓',     r: 18,  kind: 'blueberry',    emoji: '🫐', color: '#4a5fc1' },
  { name: '树莓',     r: 22,  kind: 'raspberry',    emoji: '🍓', color: '#e0466b' },
  { name: '橙子',     r: 27,  kind: 'orange',       emoji: '🍊', color: '#f5943a' },
  { name: '柠檬',     r: 34,  kind: 'lemon',        emoji: '🍋', color: '#f2cf4a' },
  { name: '猕猴桃',   r: 42,  kind: 'kiwi',         emoji: '🥝', color: '#8dbb4a' },
  { name: '番茄',     r: 51,  kind: 'tomato',       emoji: '🍅', color: '#e3564b' },
  { name: '柚子',     r: 63,  kind: 'pomelo',       emoji: '🍊', color: '#f2cf4a' },
  { name: '椰子',     r: 78,  kind: 'coconut',      emoji: '🥥', color: '#b98a5e' },
  { name: '半个西瓜', r: 97,  kind: 'melon-half',   emoji: '🍉', color: '#e8455a' },
  { name: '整个西瓜', r: 120, kind: 'melon-whole',  emoji: '🍉', color: '#4f9d5d' }
];

// 合成一次得多少分：第 level 级合成到 level+1 时加分
function scoreOfMerge(level) {
  return (level + 1) * 2;
}
