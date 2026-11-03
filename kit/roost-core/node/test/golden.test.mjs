// Every golden case in Node, against both builds: the ES module, and the classic script through node:vm.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API_NAMES, asJobCase, compareCase, loadBoth, readGolden } from './helpers.mjs';

const cases = readGolden();
const builds = await loadBoth();

test('the golden folder holds the cases', () => {
  assert.ok(cases.length >= 70, `only ${cases.length} golden cases`);
  for (const c of cases) {
    assert.equal(c.format, 'm1-roost-golden/1', c.file);
    assert.equal(`${c.name}.json`, c.file);
    assert.ok(typeof c.about === 'string' && c.about.length > 10, `${c.name} about`);
    assert.ok(Array.isArray(c.covers) && c.covers.length > 0, `${c.name} covers`);
    assert.ok([null, 'TypeError', 'RangeError'].includes(c.create_throws), `${c.name} create_throws`);
    if (c.create_throws !== null) assert.deepEqual(c.steps, [], `${c.name}: a throwing case has no steps`);
  }
});

for (const [name, core] of Object.entries(builds)) {
  test(`${name} build exposes exactly the API`, () => {
    assert.deepEqual(Object.keys(core).filter((k) => k !== 'default').sort(), [...API_NAMES].sort());
  });
  test(`${name} build: every golden case through runCase`, () => {
    const bad = [];
    for (const c of cases) {
      const problems = compareCase(c, core.runCase(asJobCase(c)));
      if (problems.length) bad.push(`${c.name}: ${problems.slice(0, 3).join('; ')}`);
    }
    assert.deepEqual(bad, []);
  });
  test(`${name} build: every golden case through runJob, as the golden route runs it`, () => {
    const job = { format: 'm1-golden-job/1', id: 'node-golden', cases: cases.map(asJobCase) };
    const result = core.runJob(JSON.parse(JSON.stringify(job)));
    assert.equal(result.format, 'm1-golden-result/1');
    assert.equal(result.job, 'node-golden');
    assert.deepEqual(JSON.parse(JSON.stringify(result.impl)), { name: 'roost-core', version: '1.0.0' });
    assert.equal(result.cases.length, cases.length);
    const bad = [];
    result.cases.forEach((r, i) => {
      assert.equal(r.name, cases[i].name);
      const problems = compareCase(cases[i], r);
      if (problems.length) bad.push(`${r.name}: ${problems.slice(0, 3).join('; ')}`);
    });
    assert.deepEqual(bad, []);
  });
  test(`${name} build: every golden case, logged through onCall, replays exactly and comes back through logToCase`, () => {
    const bad = [];
    let logs = 0;
    for (const c of cases) {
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
      const res = core.runCase(asJobCase(lc));
      const problems = compareCase(lc, res);
      if (problems.length) bad.push(`${c.name} logToCase: ${problems.slice(0, 2).join('; ')}`);
      if (lc.steps.filter((s) => s.answer !== null).length !== log.length - 1) bad.push(`${c.name}: logToCase kept ${lc.steps.filter((s) => s.answer !== null).length} answers`);
    }
    assert.deepEqual(bad, []);
    assert.equal(logs, cases.filter((c) => c.create_throws === null).length);
  });
}

test('both builds give the same text for the whole job, null answers included', () => {
  const job = { format: 'm1-golden-job/1', id: 'same', cases: cases.map(asJobCase) };
  const a = JSON.stringify(builds.esm.runJob(job));
  const b = JSON.stringify(builds.classic.runJob(JSON.parse(JSON.stringify(job))));
  assert.equal(a, b);
});
