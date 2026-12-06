#!/usr/bin/env node
// The roost lesson's gate: every check its package has, in one command. Exit 0 only when all pass.
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node packages/roost-lesson/gate.mjs
// Run from the repo root (or anywhere: it finds its own folder). The game's own gate calls this.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const SKILLS = join(homedir(), '.claude', 'skills');
const steps = [
  ['types (strict)', join(ROOT, 'node_modules', '.bin', 'tsc'), ['-p', join(HERE, 'tsconfig.json')]],
  ['engine boundary', 'node', [join(SKILLS, 'game-mechanics', 'scripts', 'engine-boundary.mjs'), '--src', join(HERE, 'src'), '--engine', 'playcanvas']],
  ['no timers or dates', 'node', [join(SKILLS, 'game-mechanics', 'scripts', 'lint-timers.mjs'), join(HERE, 'src'), '--ban', 'Date']],
  ['tests (rules, routes, beats, help, saves, property, bots, purity)', 'node', ['--disable-warning=ExperimentalWarning', '--test', join(HERE, 'test', '*.test.ts')]],
  ['the studio general bot runner on the told counts', 'node', ['--disable-warning=ExperimentalWarning', join(SKILLS, 'game-mechanics', 'scripts', 'bot-scenarios.mjs'), '--adapter', join(HERE, 'bots', 'general', 'adapter.mjs'), '--scenarios', join(HERE, 'bots', 'general', 'scenarios'), '--report', join(HERE, 'bots', 'general', 'report.json')]],
  ['math set made from the lesson', 'node', ['--disable-warning=ExperimentalWarning', join(HERE, 'math', 'make-set.ts'), '--check']],
  ['math check (blind solve, keys, mistakes, hints)', 'node', [join(SKILLS, 'math-feedback', 'scripts', 'mathcheck.mjs'), 'check', join(HERE, 'math', 'set.json'), '--strict']],
  ['cold solve compared', 'node', [join(SKILLS, 'math-feedback', 'scripts', 'mathcheck.mjs'), 'cold-compare', join(HERE, 'math', 'set.json'), join(HERE, 'math', 'cold-answers.json')]],
];
let failed = 0;
for (const [name, cmd, args] of steps) {
  const script = args.find((a) => a.endsWith('.mjs'));
  if (script && script.includes('.claude') && !existsSync(script)) {
    console.log(`SKIP  ${name}: ${script} is not on this machine`);
    continue;
  }
  const t0 = process.hrtime.bigint();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  const ms = Number((process.hrtime.bigint() - t0) / 1_000_000n);
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${(ms / 1000).toFixed(1)} s)`);
  const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n');
  const show = ok ? tail.filter((l) => /^# (tests|pass|fail)|result:|cold solve|engine files|lint-timers: ok|wrote|set:|^bot-scenarios: \d/.test(l)) : tail.slice(-25);
  for (const l of show) console.log(`      ${l}`);
}
console.log(failed === 0 ? 'roost-lesson gate: all passed' : `roost-lesson gate: ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
