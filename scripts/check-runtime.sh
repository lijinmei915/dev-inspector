#!/usr/bin/env bash
# DevInspector 文档入口与本地链接检查；保留命令名兼容已有工作流。
set -euo pipefail
cd "${1:-.}"
node --input-type=module <<'JS'
import fs from 'node:fs';
import path from 'node:path';
const required = ['README.md', 'AGENTS.md', 'PROJECT.md', 'HANDOFF.md', 'docs/DOCUMENTATION.md', 'docs/TESTING.md', 'docs/product/README.md', 'docs/design/component-index.md', 'docs/design/tokens.md'];
const errors = [];
for (const file of required) if (!fs.existsSync(file) || !fs.statSync(file).isFile()) errors.push(`缺少文档：${file}`);
const files = required.filter(file => fs.existsSync(file));
function collect(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['data', 'evidence', 'node_modules', 'dist', '.dev-inspector'].includes(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (entry.isFile() && file.endsWith('.md') && !files.includes(file)) files.push(file);
  }
}
for (const dir of ['docs', 'tests']) if (fs.existsSync(dir)) collect(dir);
for (const file of files) {
  const content = fs.readFileSync(file, 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
  for (const match of content.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g)) {
    const link = match[1] || match[2];
    if (/^(?:[a-z][a-z\d+.-]*:|#|\/)/i.test(link)) continue;
    let target;
    try { target = decodeURIComponent(link.split(/[?#]/)[0]); }
    catch { errors.push(`${file}：链接编码无效 ${link}`); continue; }
    if (target && !fs.existsSync(path.resolve(path.dirname(file), target))) errors.push(`${file}：链接目标不存在 ${link}`);
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`DevInspector 文档检查通过（${files.length} 份文档；入口完整、本地链接有效）。`);
JS
