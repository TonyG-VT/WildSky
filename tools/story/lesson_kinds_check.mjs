#!/usr/bin/env node
// lesson_kinds_check.mjs: checks the line bank against a lesson's own list of line kinds and numbers.
//
//   node tools/story/lesson_kinds_check.mjs --data PATH/TO/data.ts [--root DIR] [--min 8]
//
// Reads LINE_KINDS ({ speaker, number, repeats, intent }) and LINE_NUMBERS from the lesson's data.ts, and every
// content/lines/*.lines.json. A kind is covered by the lines whose `group` equals the kind. A repeating kind with no
// number needs --min versions; a numbered kind needs a line for each of its numbers (by `values`). Lines whose group
// the lesson doesn't know are listed (the game shell plays them). Exit 1 when a kind is missing or short.
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(opt('root', '.'));
const src = fs.readFileSync(path.resolve(opt('data')), 'utf8');
const min = Number(opt('min', '8'));
const kinds = new Map();
const kindsBlock = src.slice(src.indexOf('LINE_KINDS'), src.indexOf('LINE_NUMBERS'));
for (const m of kindsBlock.matchAll(/'([a-z0-9.\-]+)':\s*\{\s*speaker:\s*'(\w+)',\s*number:\s*(true|false),\s*repeats:\s*(true|false)/g)) {
  kinds.set(m[1], { speaker: m[2], number: m[3] === 'true', repeats: m[4] === 'true' });
}
const numbers = new Map();
const numBlock = src.slice(src.indexOf('LINE_NUMBERS'));
for (const m of numBlock.slice(0, numBlock.indexOf('};')).matchAll(/'([a-z0-9.\-]+)':\s*\[([0-9,\s]*)\]/g)) {
  numbers.set(m[1], m[2].split(',').map(s => s.trim()).filter(Boolean).map(Number));
}
const dir = path.join(root, 'content/lines');
const lines = fs.readdirSync(dir).filter(f => f.endsWith('.lines.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).lines);
const byGroup = new Map();
for (const l of lines) { if (!byGroup.has(l.group)) byGroup.set(l.group, []); byGroup.get(l.group).push(l); }
let fails = 0;
for (const [k, info] of kinds) {
  const ls = byGroup.get(k) ?? [];
  if (!ls.length) { console.log(`MISSING ${k} (${info.speaker}${info.number ? ', numbered' : ''}${info.repeats ? ', repeats' : ''})`); fails++; continue; }
  if (info.number) {
    const want = numbers.get(k) ?? [];
    const have = new Set(ls.flatMap(l => l.values ?? []));
    const gaps = want.filter(n => !have.has(n));
    const extra = [...have].filter(n => !want.includes(n));
    if (gaps.length) { console.log(`NUMBERS ${k}: no line for ${gaps.join(', ')}`); fails++; }
    if (extra.length) console.log(`note ${k}: lines also recorded for ${extra.join(', ')}, which the lesson never asks for`);
  } else if (info.repeats && ls.length < min) { console.log(`SHORT ${k}: ${ls.length} versions, needs ${min}`); fails++; }
}
const unknown = [...byGroup.keys()].filter(g => !kinds.has(g));
console.log(`lesson_kinds_check: ${kinds.size} kinds in the lesson, ${fails} missing or short; ${unknown.length} groups of lines the lesson doesn't know (the game shell plays them)`);
process.exit(fails ? 1 : 0);
