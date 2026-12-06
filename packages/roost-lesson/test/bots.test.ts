// The bot players (bots/scenarios), as part of the gate: every scenario passes, and the report in git is what
// this run gives (it has no times, so an unchanged lesson gives the same bytes).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadScenarios, runAll } from '../bots/run.ts';

test('every bot scenario passes, and bots/report.json is current', { timeout: 900_000 }, () => {
  const { results, report } = runAll(loadScenarios());
  const bad = results.filter((r) => r.status !== 'pass');
  assert.deepEqual(bad.map((r) => `${r.id}: ${JSON.stringify(r.failed ?? r.status)}`), []);
  const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'bots', 'report.json');
  const inGit = readFileSync(file, 'utf8');
  assert.equal(inGit, `${JSON.stringify(report, null, 2)}\n`, 'bots/report.json is out of date: run bots/run.ts --report packages/roost-lesson/bots/report.json');
});
