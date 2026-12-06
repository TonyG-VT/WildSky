#!/usr/bin/env node
// The roost lesson's gate: every check its package has, in one command. It exits 0 only when every check ran and
// passed; a check that can't run here (its tool or the studio script it uses is missing) fails it, and so does a
// check that exits 0 without saying its result (Codex's review: missing checks were skipped and it still said
// "all passed"). The game's own gate runs this (lane/game-shell's tools/game/packages-test.mjs).
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node packages/roost-lesson/gate.mjs
//   ... gate.mjs --dry-run    only says whether every check can run here (exit 1 when one can't)
//   ... gate.mjs --partial    runs what can run and says it is PARTIAL, not the gate (a machine without the studio
//                             skills); it never says "all passed"
// ROOST_SKILLS_DIR points it at another copy of the studio skills (default ~/.claude/skills).
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, planSteps } from './gate-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const SKILLS = process.env.ROOST_SKILLS_DIR || join(homedir(), '.claude', 'skills');
const dry = process.argv.includes('--dry-run');
const partial = process.argv.includes('--partial');
const steps = planSteps({ here: HERE, root: ROOT, skills: SKILLS });

let failed = 0;
let notRun = 0;
for (const step of steps) {
  if (step.missing.length > 0) {
    notRun++;
    console.log(`CANNOT RUN  ${step.name}: ${step.missing.join(', ')} is not on this machine`);
    continue;
  }
  if (dry) {
    console.log(`READY  ${step.name}`);
    continue;
  }
  const t0 = process.hrtime.bigint();
  const r = spawnSync(step.cmd, step.args, { cwd: ROOT, encoding: 'utf8' });
  const ms = Number((process.hrtime.bigint() - t0) / 1_000_000n);
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`;
  const ok = judge(step, { status: r.status, out });
  if (!ok) failed++;
  const silent = r.status === 0 && !ok;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step.name} (${(ms / 1000).toFixed(1)} s)${silent ? ': exited 0 without saying it passed' : ''}`);
  const lines = out.trim().split('\n');
  const show = ok ? lines.filter((l) => /^# (tests|pass|fail)|result:|cold solve|engine files|lint-timers: ok|wrote|set:|^bot-scenarios: \d/.test(l)) : lines.slice(-25);
  for (const l of show) console.log(`      ${l}`);
}

const all = steps.length;
if (partial) {
  console.log(`roost-lesson gate: PARTIAL, ${notRun} of ${all} checks could not run here${dry ? '' : `, ${failed} failed`}; this is not the gate`);
  process.exitCode = failed === 0 ? 0 : 1;
} else if (dry) {
  console.log(notRun === 0 ? `roost-lesson gate (dry run): all ${all} checks can run` : `roost-lesson gate (dry run): ${notRun} of ${all} checks cannot run, so the gate would fail`);
  process.exitCode = notRun === 0 ? 0 : 1;
} else {
  const ok = failed === 0 && notRun === 0;
  console.log(ok ? `roost-lesson gate: all passed (${all} checks)` : `roost-lesson gate: FAILED, ${failed} failed and ${notRun} could not run, of ${all} checks`);
  process.exitCode = ok ? 0 : 1;
}
