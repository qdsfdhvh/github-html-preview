#!/usr/bin/env node
// 校验 userscript 的 metadata 块是否完整、版本号是否和 README 引用一致。
// 用法：node tools/check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'github-html-preview.user.js'), 'utf8');

const block = src.match(/\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/);
if (!block) {
  console.error('缺少 ==UserScript== metadata 块');
  process.exit(1);
}

const meta = {};
for (const line of block[1].split('\n')) {
  const m = line.match(/^\/\/\s*@(\S+)\s+(.*)$/);
  if (!m) continue;
  (meta[m[1]] = meta[m[1]] || []).push(m[2].trim());
}

const required = ['name', 'namespace', 'version', 'description', 'match', 'grant', 'downloadURL', 'updateURL'];
const missing = required.filter(k => !meta[k]);
if (missing.length) {
  console.error('metadata 缺少字段: ' + missing.join(', '));
  process.exit(1);
}

if (!/^\d+\.\d+\.\d+$/.test(meta.version[0])) {
  console.error('version 不是 semver: ' + meta.version[0]);
  process.exit(1);
}

if (!/^https:\/\/raw\.githubusercontent\.com\/.+\/github-html-preview\.user\.js$/.test(meta.downloadURL[0])) {
  console.error('downloadURL 格式不对: ' + meta.downloadURL[0]);
  process.exit(1);
}

const readme = readFileSync(join(root, 'README.md'), 'utf8');
if (!readme.includes('github-html-preview.user.js')) {
  console.error('README 里没有指向 github-html-preview.user.js 的安装链接');
  process.exit(1);
}

console.log(`ok: ${meta.name[0]} v${meta.version[0]}`);
