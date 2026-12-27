import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const start = '<!-- progress:start -->';
const end = '<!-- progress:end -->';
function block(text, file) {
  if (text.split(start).length !== 2 || text.split(end).length !== 2 ||
      text.indexOf(start) >= text.indexOf(end)) throw Error(file + ' 的看板标记缺失、重复或顺序错误');
  return text.slice(text.indexOf(start), text.indexOf(end) + end.length);
}
const plan = read('docs/ROADMAP.md');
const home = read('README.md');
const section = block(plan, 'docs/ROADMAP.md');
if (!section.includes('## 开发进度')) throw Error('缺少进度标题');
const ids = [...plan.matchAll(/^\| (\d+-\d+) \|/gm)].map(m => m[1]);
if (!ids.length || new Set(ids).size !== ids.length) throw Error('工作编号缺失或重复');
const expected = home.replace(block(home, 'README.md'), () => section);
if (expected !== home) {
  if (!process.argv.includes('--write')) throw Error('首页进度落后，请运行 npm run docs:update');
  writeFileSync('README.md', expected);
}
const files = ['AGENTS.md', 'README.md', ...readdirSync('docs', {recursive:true})
  .filter(f => f.endsWith('.md')).map(f => 'docs/' + f)];
for (const file of files) {
  for (const [, href] of read(file).matchAll(/\]\(([^)]+)\)/g)) {
    if (/^(?:[a-z]+:|#)/i.test(href)) continue;
    if (!existsSync(resolve(dirname(file), decodeURI(href.split('#')[0]))))
      throw Error(file + ' 找不到 ' + href);
  }
}
console.log('首页与计划一致，已检查 ' + ids.length + ' 个工作编号和 ' + files.length + ' 份文档的本地链接。');
