// The lesson's gate (Codex's review, S2: on a machine without the studio's skill scripts it skipped five checks,
// the strict math check and the cold-answer comparison among them, and still printed "all passed"). Now a check
// that can't run, or runs and says nothing, fails the gate; a run that leaves checks out has its own name.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { judge, planSteps } from '../gate-lib.mjs';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const GATE = join(PKG, 'gate.mjs');
const noSkills = mkdtempSync(join(tmpdir(), 'roost-gate-no-skills-'));
const gate = (args: string[], env: Record<string, string> = {}): { status: number | null; out: string } => {
  const r = spawnSync(process.execPath, [GATE, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

test('without the studio scripts the gate fails, naming every check it could not run', () => {
  const r = gate(['--dry-run'], { ROOST_SKILLS_DIR: noSkills });
  assert.notEqual(r.status, 0, r.out);
  for (const name of ['engine boundary', 'no timers or dates', 'general bot runner', 'math check', 'cold solve']) {
    assert.match(r.out, new RegExp(`CANNOT RUN\\s+.*${name}`), `${name} not named:\n${r.out}`);
  }
  assert.doesNotMatch(r.out, /all passed/);
});

test('a run that leaves checks out is called partial, never "all passed"', () => {
  const r = gate(['--dry-run', '--partial'], { ROOST_SKILLS_DIR: noSkills });
  assert.match(r.out, /PARTIAL/);
  assert.match(r.out, /not the gate/);
  assert.doesNotMatch(r.out, /all passed/);
});

test('with the studio scripts on this Mac, every check can run', () => {
  const r = gate(['--dry-run']);
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /CANNOT RUN/);
});

test("the gate's test command prints the passing count its judge reads", () => {
  const steps = planSteps({ here: PKG, root: join(PKG, '..', '..'), skills: noSkills });
  const tests = steps.find((s) => s.name.startsWith('tests ('));
  assert.ok(tests);
  // Run a small real test file with the exact runner options, without recursively running this file.
  const args = [...tests.args.slice(0, -1), join(PKG, 'test', 'rules.test.ts')];
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // a child test runner needs its own reporter
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', env });
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 0, out);
  assert.ok(judge(tests, { status: r.status, out }), out);
});

test('a check passes only when it exits 0 and says its result', () => {
  const steps = planSteps({ here: PKG, root: join(PKG, '..', '..'), skills: noSkills });
  const byName = (n: string): (typeof steps)[number] => {
    const s = steps.find((x) => x.name.includes(n));
    assert.ok(s, n);
    return s;
  };
  const tests = byName('tests');
  assert.equal(judge(tests, { status: 0, out: '# tests 0\n# pass 0\n# fail 0' }), false, 'no tests ran');
  assert.equal(judge(tests, { status: 0, out: '# tests 86\n# pass 86\n# fail 0' }), true);
  assert.equal(judge(tests, { status: 1, out: '# tests 86\n# pass 85\n# fail 1' }), false);
  assert.equal(judge(byName('math check'), { status: 0, out: '' }), false, 'a math check that printed nothing');
  assert.equal(judge(byName('math check'), { status: 0, out: 'result: PASS (0 fail, 0 warn)' }), true);
  assert.equal(judge(byName('cold solve'), { status: 0, out: 'cold solve: 3 disagree' }), false);
  assert.equal(judge(byName('general bot runner'), { status: 0, out: 'bot-scenarios: 0 scenarios: 0 passed, 0 failed' }), false);
  assert.equal(judge(byName('types'), { status: null, out: 'spawn ENOENT' }), false, 'a check that could not start');
  for (const s of steps) assert.ok(s.missing.length > 0 || !s.needsSkills, `${s.name} should be missing its studio script here`);
});
