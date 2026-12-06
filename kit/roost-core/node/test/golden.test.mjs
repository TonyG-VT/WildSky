// Every golden case in Node, against both builds: the ES module, and the classic script through node:vm. And the
// golden rule (roost_core.rules), checked in the files themselves: a golden case makes only the calls builds make
// (roost_core.interface), never those of roost_core.not_called, makes its roost with offers false, covers only
// paths the YAML has, and every snapshot in it gives the YAML's version as spec.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, readDoc, readSpec } from '../tools/spec.mjs';
import { API_NAMES, asJobCase, compareCase, loadBoth, readGolden } from './helpers.mjs';

const cases = readGolden();
const builds = await loadBoth();
const spec = readSpec();

test('the golden folder holds the cases', () => {
  assert.ok(cases.length >= 51, `only ${cases.length} golden cases`);
  for (const c of cases) {
    assert.equal(c.format, 'm1-roost-golden/1', c.file);
    assert.equal(`${c.name}.json`, c.file);
    assert.ok(typeof c.about === 'string' && c.about.length > 10, `${c.name} about`);
    assert.ok(Array.isArray(c.covers) && c.covers.length > 0, `${c.name} covers`);
    assert.ok([null, 'TypeError', 'RangeError'].includes(c.create_throws), `${c.name} create_throws`);
    if (c.create_throws !== null) assert.deepEqual(c.steps, [], `${c.name}: a throwing case has no steps`);
  }
});

test('every golden case keeps the golden rule: the calls builds make, offers false, paths the YAML has, its version as spec', () => {
  const { doc } = readDoc();
  const calls = new Set(spec.calls.filter((c) => c !== 'createRoost'));
  assert.deepEqual([...calls].sort(), ['askWay', 'follow', 'goHome', 'landed', 'reachRoost', 'snapshot']);
  const bad = [];
  for (const c of cases) {
    const o = c.create;
    const isObject = o !== null && typeof o === 'object' && !Array.isArray(o);
    if (isObject && o.offers === true) bad.push(`${c.name}: offers true`);
    if (c.create_throws === null && !(isObject && o.offers === false)) bad.push(`${c.name}: makes its roost without offers false`);
    c.steps.forEach((s, i) => {
      if (!calls.has(s.call)) bad.push(`${c.name}: step ${i} calls ${s.call}`);
      if (s.call === 'snapshot' && !(s.answer && s.answer.core === '1.0.0' && s.answer.spec === spec.version)) bad.push(`${c.name}: step ${i}'s snapshot gives core ${s.answer && s.answer.core}, spec ${s.answer && s.answer.spec}`);
    });
    for (const path of c.covers) {
      try {
        at(doc, path);
      } catch (e) {
        bad.push(`${c.name}: covers ${path}: ${e.message}`);
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(cases.some((c) => c.steps.some((s) => s.call === 'snapshot')), 'some case has a snapshot');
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
    // Golden cases make only the calls builds make, so the log holds every call but snapshot, as a build's does
    // (roost_core.rules), and replay puts nothing back.
    const logged = new Set(spec.calls.filter((c) => c !== 'snapshot'));
    const bad = [];
    let logs = 0;
    for (const c of cases) {
      if (c.create_throws !== null) continue;
      const log = [];
      const r = core.createRoost({ ...c.create, onCall: (e) => log.push(e) });
      for (const s of c.steps) r.call(s.call, s.args);
      logs += 1;
      const want = ['createRoost', ...c.steps.filter((s) => s.call !== 'snapshot').map((s) => s.call)];
      if (JSON.stringify(log.map((e) => e.call)) !== JSON.stringify(want)) bad.push(`${c.name}: logged ${log.map((e) => e.call).join(',')}`);
      if (!log.every((e) => logged.has(e.call))) bad.push(`${c.name}: logged a call builds don't make`);
      const rep = core.replay(JSON.parse(JSON.stringify(log)));
      if (!rep.ok) bad.push(`${c.name} replay: ${JSON.stringify(rep.mismatches).slice(0, 400)}`);
      if (JSON.stringify(rep.snapshot) !== JSON.stringify(r.snapshot())) bad.push(`${c.name}: the replayed snapshot differs`);
      if (rep.steps !== log.length - 1) bad.push(`${c.name}: replayed ${rep.steps} of ${log.length - 1}`);
      const lc = JSON.parse(JSON.stringify(core.logToCase(log, c.name)));
      const res = core.runCase(asJobCase(lc));
      const problems = compareCase(lc, res);
      if (problems.length) bad.push(`${c.name} logToCase: ${problems.slice(0, 2).join('; ')}`);
      if (lc.steps.length !== log.length - 1 || lc.steps.some((s) => s.answer === null)) bad.push(`${c.name}: logToCase gave ${lc.steps.length} steps for ${log.length - 1} entries`);
    }
    assert.deepEqual(bad, []);
    assert.equal(logs, cases.filter((c) => c.create_throws === null).length);
  });
}

test('both builds give the same text for the whole job', () => {
  const job = { format: 'm1-golden-job/1', id: 'same', cases: cases.map(asJobCase) };
  const a = JSON.stringify(builds.esm.runJob(job));
  const b = JSON.stringify(builds.classic.runJob(JSON.parse(JSON.stringify(job))));
  assert.equal(a, b);
});
