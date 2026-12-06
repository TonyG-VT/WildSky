// Property test: seeded random play. A child who taps anything, walks off, climbs, turns the sound off and
// closes the game at random; after every call every invariant holds (helpers.ts checkInvariants), every event
// is on the word list, and from wherever the random play got to, a child who knows the way still finishes
// (reachability: "No child gets stuck", RL 5). A failure prints its seed and step so it replays.
// Deeper: ROOST_PROPERTY_RUNS=2000 node --test ...
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GEARLINGS, createRng } from '../src/index.ts';
import type { Rng } from '../src/index.ts';
import { Driver, autopilot, checkEvents, checkInvariants } from './helpers.ts';

const RUNS = Number(process.env['ROOST_PROPERTY_RUNS'] ?? 300);
const SEED = process.env['ROOST_PROPERTY_SEED'] ?? '20261206';

function randomPlay(rng: Rng, steps: number): { d: Driver; log: string[] } {
  let d = new Driver({ sound: rng.int(5) !== 0, seed: `p${rng.u32()}` });
  const log: string[] = [];
  const quiet = ['jump', 'climb', 'push', 'carry'];
  for (let i = 0; i < steps; i++) {
    const r = rng.int(100);
    const s = d.snap();
    if (s.phase === 'done') break;
    if (r < 40) {
      const list = d.L.touchables();
      const pick = list[rng.int(list.length)];
      if (pick) {
        log.push(`touch ${pick.id}`);
        d.L.touch(pick.id);
      }
    } else if (r < 47) {
      log.push('touch tassel');
      d.L.touch('tassel');
    } else if (r < 55) {
      const lost = s.gearlings.filter((g) => g.where === 'lost');
      const g = lost[rng.int(Math.max(1, lost.length))];
      if (g) {
        log.push(`follow ${g.id}`);
        d.L.follow(g.id);
      }
    } else if (r < 60) {
      log.push('arrive');
      d.L.arrive();
    } else if (r < 62) {
      log.push('reach');
      d.L.reachRoost();
    } else if (r < 65) {
      log.push(s.away ? 'walk back' : 'walk away');
      if (s.away) d.L.walkBack();
      else d.L.walkAway();
    } else if (r < 69) {
      const q = quiet[rng.int(quiet.length)] as string;
      const on = rng.int(2) === 0;
      log.push(`quiet ${q} ${on}`);
      d.L.setQuiet(q, on);
    } else if (r < 70) {
      const on = rng.int(2) === 0;
      log.push(`sound ${on}`);
      d.L.setSound(on);
    } else if (r < 71) {
      log.push('progress');
      d.L.progress();
    } else if (r < 73 && d.saves.length > 0) {
      const sv = d.saves[d.saves.length - 1];
      log.push(`reopen from ${sv?.reason}`);
      d = new Driver({ t: d.t + rng.int(5000), save: sv?.data, sound: rng.int(4) !== 0 });
    } else {
      const ms = [0, 50, 100, 400, 1500, 3000, 8000, 21000][rng.int(8)] as number;
      log.push(`advance ${ms}`);
      d.step(ms);
    }
    // a random tap may be refused (that's the point); whatever happened, the state stays sound
    const after = d.snap();
    checkInvariants(after);
    assert.ok(after.t >= s.t || log[log.length - 1]?.startsWith('reopen'), 'time never goes back');
  }
  return { d, log };
}

test(`seeded random play (${RUNS} runs, seed ${SEED}): every invariant after every call, and the lesson can always still be finished`, { timeout: 900_000 }, () => {
  const root = createRng(SEED);
  let finished = 0;
  for (let run = 0; run < RUNS; run++) {
    const rng = root.fork(`run-${run}`);
    let d: Driver | null = null;
    let log: string[] = [];
    try {
      const steps = 50 + rng.int(400);
      const played = randomPlay(rng, steps);
      d = played.d;
      log = played.log;
      // clear whatever the random play left on (the engine would): quiet reasons
      for (const q of ['jump', 'climb', 'push', 'carry']) d.L.setQuiet(q, false);
      autopilot(d, 6 * 3_600_000);
      assert.equal(d.phase(), 'done');
      checkEvents(d.events);
      const rec = d.L.record();
      assert.equal(rec.attempts.filter((a) => a.id === 'roost.check' && a.outcome === 'done').length, 1);
      for (const g of GEARLINGS) assert.equal(d.snap().gearlings.find((x) => x.id === g)?.where, 'perch');
      finished++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      assert.fail(`run ${run} (seed ${SEED}/run-${run}) failed: ${msg}\nlast moves: ${log.slice(-15).join(' | ')}`);
    }
  }
  assert.equal(finished, RUNS);
});
