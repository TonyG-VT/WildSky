// Property test: seeded random play. A child who taps anything, walks off, climbs, turns the sound off and
// closes the game at random; after every call every invariant holds (helpers.ts checkInvariants), save() is the
// latest save event and every save reads back, every event is on the word list, a told count settles only on its
// right number, and from wherever the random play got to, a child who knows the way still finishes
// (reachability: "No child gets stuck", RL 5). Runs start at the beginning, and from the check, where the told
// counts and closing mid-reaction are (Codex's review found what the runs from the start rarely reached).
// A failure prints its seed and run: node --disable-warning=ExperimentalWarning test/debug-run.mjs RUN [SEED] [jolt]
// Deeper: ROOST_PROPERTY_RUNS=3000 ROOST_PROPERTY_CHECK_RUNS=3000 node --test ...
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GEARLINGS, createRng } from '../src/index.ts';
import { checkEvents, checkRecord } from './helpers.ts';
import type { Driver } from './helpers.ts';
import { joltSave, playRun } from './random-play.ts';

const RUNS = Number(process.env['ROOST_PROPERTY_RUNS'] ?? 300);
const SEED = process.env['ROOST_PROPERTY_SEED'] ?? '20261206';
const CHECK_RUNS = Number(process.env['ROOST_PROPERTY_CHECK_RUNS'] ?? 300);

for (const [name, runs, start] of [
  ['from the start', RUNS, undefined],
  ['from the check (told counts, closing mid-reaction, help)', CHECK_RUNS, 'jolt'],
] as const) {
  test(`seeded random play ${name} (${runs} runs, seed ${SEED}): every invariant after every call, and the lesson can always still be finished`, { timeout: 900_000 }, () => {
    const root = createRng(start === undefined ? SEED : `${SEED}/${start}`);
    const from = start === undefined ? undefined : joltSave();
    let finished = 0;
    for (let run = 0; run < runs; run++) {
      const rng = root.fork(`run-${run}`);
      let d: Driver | null = null;
      let log: string[] = [];
      try {
        const played = playRun(rng, from);
        d = played.d;
        log = played.log;
        assert.equal(d.phase(), 'done');
        checkEvents(d.events);
        checkRecord(d.L);
        const rec = d.L.record();
        assert.equal(rec.attempts.filter((a) => a.id === 'roost.check' && a.outcome === 'done').length, 1);
        for (const g of GEARLINGS) assert.equal(d.snap().gearlings.find((x) => x.id === g)?.where, 'perch');
        finished++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        assert.fail(`run ${run} (seed ${SEED}${start ? ` ${start}` : ''}) failed: ${msg}\nlast moves: ${log.slice(-15).join(' | ')}`);
      }
    }
    assert.equal(finished, runs);
  });
}
