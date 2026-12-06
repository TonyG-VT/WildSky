// The roost lesson's gate as data: each check, the tools it needs to run, and what it must say to pass. gate.mjs
// runs them; test/gate.test.ts checks the rules (Codex's review: a check that couldn't run used to be skipped, and
// the gate still said "all passed").
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every check, in order. `needs` lists the files it can't run without; `missing` the ones that aren't here;
 * `says` the lines its output must have to pass (a check that exits 0 and says nothing has not shown it passed).
 */
export function planSteps({ here, root, skills }) {
  const skill = (p) => join(skills, ...p.split('/'));
  const tsc = join(root, 'node_modules', '.bin', 'tsc');
  const boundary = skill('game-mechanics/scripts/engine-boundary.mjs');
  const timers = skill('game-mechanics/scripts/lint-timers.mjs');
  const bots = skill('game-mechanics/scripts/bot-scenarios.mjs');
  const mathcheck = skill('math-feedback/scripts/mathcheck.mjs');
  const node = '--disable-warning=ExperimentalWarning';
  const steps = [
    { name: 'types (strict)', cmd: tsc, args: ['-p', join(here, 'tsconfig.json')], needs: [tsc], says: [], needsSkills: false },
    { name: 'engine boundary', cmd: 'node', args: [boundary, '--src', join(here, 'src'), '--engine', 'playcanvas'], needs: [boundary], says: [/engine files: 0 /], needsSkills: true },
    { name: 'no timers or dates', cmd: 'node', args: [timers, join(here, 'src'), '--ban', 'Date'], needs: [timers], says: [/lint-timers: ok/], needsSkills: true },
    {
      name: 'tests (rules, routes, beats, help, saves, review fixes, property, bots, purity, gate, readme)',
      cmd: 'node',
      args: [node, '--test', '--test-reporter=tap', join(here, 'test', '*.test.ts')],
      needs: [],
      says: [/^# pass [1-9]\d*$/m, /^# fail 0$/m],
      needsSkills: false,
    },
    {
      name: 'the studio general bot runner on the told counts',
      cmd: 'node',
      args: [node, bots, '--adapter', join(here, 'bots', 'general', 'adapter.mjs'), '--scenarios', join(here, 'bots', 'general', 'scenarios'), '--report', join(here, 'bots', 'general', 'report.json')],
      needs: [bots],
      says: [/bot-scenarios: [1-9]\d* scenarios: [1-9]\d* passed, 0 failed/],
      needsSkills: true,
    },
    { name: 'math set made from the lesson', cmd: 'node', args: [node, join(here, 'math', 'make-set.ts'), '--check'], needs: [], says: [/is current/], needsSkills: false },
    { name: 'math check (blind solve, keys, mistakes, hints)', cmd: 'node', args: [mathcheck, 'check', join(here, 'math', 'set.json'), '--strict'], needs: [mathcheck], says: [/result: PASS/], needsSkills: true },
    { name: 'cold solve compared', cmd: 'node', args: [mathcheck, 'cold-compare', join(here, 'math', 'set.json'), join(here, 'math', 'cold-answers.json')], needs: [mathcheck], says: [/cold solve: all agree/], needsSkills: true },
  ];
  return steps.map((s) => ({ ...s, missing: s.needs.filter((p) => !existsSync(p)) }));
}

/** A check passed only when it exited 0 and said every line it must. A check that could not start never passed. */
export function judge(step, result) {
  if (result.status !== 0) return false;
  return step.says.every((re) => re.test(result.out));
}
