// The real game's calls (roost_core.not_called): advance, tapTassel, helpTarget and say stay in roost-core for the
// real game, working as they did for kit/m1-roost.yaml 0.12.0, with the numbers in src/real-game.ts, though M1's
// builds never call them. The cases in test/real-game/cases/ are 0.12.0's golden-case sources, which made those
// calls and roosts with offers true; write-golden's checkCases runs each one through both builds here, checking
// every answer its source gives, and each is logged through onCall and replayed, the advances it skips put back.
// They aren't golden cases: nothing writes them to golden/, and no build runs them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOT_CALLED } from '../tools/spec.mjs';
import { checkCases, loadCases } from '../tools/write-golden.mjs';
import { REAL_GAME_CASES_DIR, asJobCase, compareCase, loadBoth } from './helpers.mjs';

const builds = await loadBoth();
const cases = await loadCases(REAL_GAME_CASES_DIR);

test("the real game's cases are all there, and they make the real game's calls", () => {
  assert.equal(cases.length, 75);
  const calls = new Set(cases.flatMap(({ c }) => c.steps.map((s) => s.call)));
  for (const k of NOT_CALLED) assert.ok(calls.has(k), `some case calls ${k}`);
  assert.ok(cases.some(({ c }) => c.create !== null && typeof c.create === 'object' && c.create.offers === true), 'some case makes its roost with offers true');
});

for (const [name, core] of Object.entries(builds)) {
  test(`${name} build: every one of the real game's cases gives every answer its source says`, () => {
    const { problems, files } = checkCases(core, cases);
    assert.deepEqual(problems, []);
    assert.equal(files.size, cases.length);
  });

  test(`${name} build: every one of the real game's cases, logged through onCall, replays exactly and comes back through logToCase`, () => {
    const { files } = checkCases(core, cases);
    const bad = [];
    let logs = 0;
    for (const text of files.values()) {
      const c = JSON.parse(text);
      if (c.create_throws !== null) continue;
      const log = [];
      const r = core.createRoost({ ...c.create, onCall: (e) => log.push(e) });
      for (const s of c.steps) r.call(s.call, s.args);
      r.call('fly', []); // one last logged call (refused), so the advances skipped at the end come back too
      logs += 1;
      const rep = core.replay(JSON.parse(JSON.stringify(log)));
      if (!rep.ok) bad.push(`${c.name} replay: ${JSON.stringify(rep.mismatches).slice(0, 400)}`);
      if (JSON.stringify(rep.snapshot) !== JSON.stringify(r.snapshot())) bad.push(`${c.name}: the replayed snapshot differs`);
      if (rep.steps !== log.length - 1) bad.push(`${c.name}: replayed ${rep.steps} of ${log.length - 1}`);
      const lc = JSON.parse(JSON.stringify(core.logToCase(log, c.name)));
      const problems = compareCase(lc, core.runCase(asJobCase(lc)));
      if (problems.length) bad.push(`${c.name} logToCase: ${problems.slice(0, 2).join('; ')}`);
      if (lc.steps.filter((s) => s.answer !== null).length !== log.length - 1) bad.push(`${c.name}: logToCase kept ${lc.steps.filter((s) => s.answer !== null).length} answers`);
    }
    assert.deepEqual(bad, []);
    assert.ok(logs > 40, `${logs} logs replayed`);
  });
}
