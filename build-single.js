/**
 * build-single.js —— 把所有文件压成一个 html
 *
 * 为什么需要：发给别人时，八个文件不如一个文件省事；
 * 安卓上保存单个 html 用 Chrome 打开就能玩（iPhone 仍然限制打开本地 html）。
 *
 * 用法：
 *   node build-single.js                    → 输出到上级目录的 合成大西瓜-单文件.html
 *   node build-single.js 输出路径.html
 *
 * 注意：它每次都是**从当前源码重新生成**的，不要手改产物；改完源码重新跑一遍即可。
 */

const fs = require('fs');
const path = require('path');

const root = __dirname;
const out = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, '..', '合成大西瓜-单文件.html');

const SCRIPTS = ['vendor/matter.min.js', 'config.js', 'paint.js', 'audio.js', 'game.js'];

function read(p) {
  return fs.readFileSync(path.join(root, p), 'utf8');
}

function inlineScript(code) {
  // 代码里如果出现 </script 会提前结束标签，必须转义
  return code.replace(/<\/script/gi, '<\\/script');
}

let html = read('index.html');

// 1. 样式内联
const linkTag = '<link rel="stylesheet" href="styles.css" />';
if (!html.includes(linkTag)) throw new Error('没找到 styles.css 的 link 标签，index.html 改过了？');
html = html.replace(linkTag, '<style>\n' + read('styles.css') + '\n</style>');

// 2. 脚本内联（顺序必须和原来一致：引擎 → 配置 → 画法 → 音效 → 主逻辑）
for (const file of SCRIPTS) {
  const tag = '<script src="' + file + '"></script>';
  if (!html.includes(tag)) throw new Error('没找到脚本标签：' + file);
  html = html.replace(tag, '<script>\n' + inlineScript(read(file)) + '\n</script>');
}

// 3. 检查有没有漏掉的本地引用
const leftover = html.match(/<(script|link)[^>]+(src|href)="(?!https?:|data:)[^"]+"/g);
if (leftover) throw new Error('还有没内联的本地引用：\n' + leftover.join('\n'));

fs.writeFileSync(out, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log('已生成：' + out);
console.log('大小：' + kb + ' KB');
