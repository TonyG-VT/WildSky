// Seeded random play, shared by the property test and its replay script (test/debug-run.mjs): a child who taps
// anything, walks off, climbs, turns the sound off and closes the game at random, from the start or from a save.
import assert from 'node:assert/strict';
import { migrate } from '../src/index.ts';
import type { Rng } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF, autopilot, checkInvariants, checkRecord } from './helpers.ts';

/**
 * The checkpoint a reopen would use at this moment: the public save() and the latest save event are the same one
 * (Codex's review), and every save the lesson writes reads back through migrate's checks.
 */
export function checkSaves(d: Driver, opened: unknown, checked: { n: number }): void {
  for (; checked.n < d.saves.length; checked.n++) migrate(d.saves[checked.n]?.data);
  const latest = d.saves.length > 0 ? d.saves[d.saves.length - 1]?.data : opened === undefined ? undefined : migrate(opened);
  if (latest !== undefined) assert.deepEqual(d.L.save(), latest, 'save() is not the latest save event');
}

/** Random moves; with `checks` (the test) every invariant and save is checked after each one. */
export function randomPlay(rng: Rng, steps: number, start?: unknown, checks = true, log: string[] = []): { d: Driver; log: string[] } {
  let opened: unknown = start === undefined ? undefined : JSON.parse(JSON.stringify(start));
  let d = new Driver({ sound: rng.int(5) !== 0, seed: `p${rng.u32()}`, save: opened });
  d.checks = checks;
  const checked = { n: 0 };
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
    } else if (r < 73 && (d.saves.length > 0 || opened !== undefined)) {
      // closed and reopened: half the time from the latest save event, half from the public save() (the same)
      const fromSave = rng.int(2) === 0 || d.saves.length === 0;
      const sv = fromSave ? d.L.save() : d.saves[d.saves.length - 1]?.data;
      log.push(`reopen from ${fromSave ? 'save()' : d.saves[d.saves.length - 1]?.reason} at ${d.t}`);
      opened = JSON.parse(JSON.stringify(sv));
      d = new Driver({ t: d.t + rng.int(5000), save: opened, sound: rng.int(4) !== 0 });
      d.checks = checks;
      checked.n = 0;
    } else {
      const ms = [0, 50, 100, 400, 1500, 3000, 8000, 21000][rng.int(8)] as number;
      log.push(`advance ${ms}`);
      d.step(ms);
    }
    if (!checks) continue;
    // a random tap may be refused (that's the point); whatever happened, the state stays sound
    const after = d.snap();
    checkInvariants(after);
    checkSaves(d, opened, checked);
    checkRecord(d.L);
    assert.ok(after.t >= s.t || log[log.length - 1]?.startsWith('reopen'), 'time never goes back');
  }
  return { d, log };
}

/** One run: random play, then a child who knows the way finishes from wherever it got to. */
export function playRun(rng: Rng, start?: unknown, checks = true): { d: Driver; log: string[] } {
  const steps = 50 + rng.int(400);
  const log: string[] = [];
  try {
    const played = randomPlay(rng, steps, start, checks, log);
    // clear whatever the random play left on (the engine would): quiet reasons
    for (const q of ['jump', 'climb', 'push', 'carry']) played.d.L.setQuiet(q, false);
    autopilot(played.d, 6 * 3_600_000);
    return played;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`${msg}\nlast moves: ${log.slice(-20).join(' | ')}`);
  }
}

/** A solver's save at the jolt: the check, the last two and the end, where the told counts and their reloads are. */
export function joltSave(): unknown {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'jolt');
  return d.saves.find((x) => x.reason === 'jolt')?.data;
}
