#!/usr/bin/env node
// lint_lines.mjs: runs the natural-lines skill's two lints on the game's lines.
// The lints group versions of a line by a fixed number of id parts; this game's ids have groups of
// different depths (rafi.bump.01, tassel.strategy.where-start.01), so the lints get a copy in which
// each id is "<group with underscores>.<nn>" and one id part names the group.
//   node tools/story/lint_lines.mjs [--root DIR] [--skill DIR]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : f; };
const root = path.resolve(opt('root', '.'));
const skill = opt('skill', path.join(os.homedir(), '.claude/skills/natural-lines/scripts'));
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'tools/story/story.config.json'), 'utf8'));
const linesDir = path.join(root, cfg.lines);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'story-lint-'));
let count = 0;
for (const f of fs.readdirSync(linesDir).filter(f => f.endsWith('.lines.json'))) {
  const data = JSON.parse(fs.readFileSync(path.join(linesDir, f), 'utf8'));
  data.lines = data.lines.map(l => {
    const nn = l.id.slice(l.id.lastIndexOf('.') + 1);
    const group = (l.group ?? l.id.slice(0, l.id.lastIndexOf('.'))).replaceAll('.', '_');
    count += 1;
    return { ...l, id: `${group}.${nn}` };
  });
  fs.writeFileSync(path.join(tmp, f), JSON.stringify(data));
}
const screen = path.join(root, cfg.screen);
if (fs.existsSync(screen)) fs.copyFileSync(screen, path.join(tmp, 'screen.json'));
const rules = path.join(linesDir, 'slop.json');
let code = 0;
for (const [script, extra] of [['natural-speech.mjs', []], ['slop-check.mjs', ['--rules', rules]]]) {
  const r = spawnSync('node', [path.join(skill, script), ...extra, tmp], { encoding: 'utf8' });
  process.stdout.write(r.stdout.replaceAll(tmp + path.sep, ''));
  process.stderr.write(r.stderr);
  code = Math.max(code, r.status ?? 2);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`lint_lines: ${count} lines (ids shown as group_with_underscores.nn)`);
process.exit(code);
