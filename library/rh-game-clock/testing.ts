/**
 * Test mode: a clock that nothing drives but your own calls, so every run is the same.
 * A GameClock is already deterministic and moves only when stepped; TestClock adds helpers.
 * Plain steps are synchronous; `stepAsync()` also lets awaited promises continue at each
 * event's own time, as they would between real frames.
 */
import { checkDuration } from "./checks.ts";
import { GameClock } from "./clock.ts";
import { ClockLoopError } from "./errors.ts";
import type { ClockOptions } from "./types.ts";

/** Lets queued promise continuations run (several rounds, for chained awaits). */
export async function flushMicrotasks(rounds = 100): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

export class TestClock extends GameClock {
  /** Steps `count` frames of `frameMs` real ms each (default 60 fps). */
  stepFrames(count: number, frameMs = 1000 / 60): void {
    if (!Number.isInteger(count) || count < 0) throw new RangeError("count must be a whole number >= 0");
    checkDuration(frameMs, "frameMs");
    for (let i = 0; i < count; i++) this.step(frameMs);
  }

  /** Steps frames of `frameMs` real ms (default 60 fps) until `realMs` has passed, the last one shorter if needed. */
  runFor(realMs: number, frameMs = 1000 / 60): void {
    checkDuration(realMs, "realMs");
    if (!(frameMs > 0)) throw new RangeError("frameMs must be > 0");
    let left = realMs;
    while (left > 0) {
      const f = Math.min(frameMs, left);
      this.step(f);
      left -= f;
    }
  }

  /**
   * Runs ordinary time event by event until nothing is scheduled, or until `limitMs` of game
   * time has passed (default one hour, for endless repeats). Returns the game time it stopped at.
   * Does nothing while paused.
   */
  runUntilIdle(limitMs = 3_600_000): number {
    checkDuration(limitMs, "limitMs");
    const stopAt = this.now + limitMs;
    let lastTime = Number.NaN;
    let same = 0;
    while (!this.paused) {
      const next = this.nextEventTime();
      if (next === Number.POSITIVE_INFINITY || next > stopAt) break;
      if (next === lastTime) {
        same += 1;
        if (same > 100_000) throw new ClockLoopError(`runUntilIdle kept finding events at game time ${next}`);
      } else {
        lastTime = next;
        same = 0;
      }
      this.advanceTo(next);
    }
    return this.now;
  }

  /**
   * Like `step(realMs)`, but stops at every event time and lets promise continuations run
   * there, so `await clock.wait()` chains keep exact times. It emits one tick per stop.
   */
  async stepAsync(realMs: number, rounds = 100): Promise<void> {
    checkDuration(realMs, "realMs");
    let budget = realMs;
    let lastTime = Number.NaN;
    let same = 0;
    for (;;) {
      await flushMicrotasks(rounds);
      if (this.paused) return;
      const rate = this.speed;
      const next = this.nextEventTime();
      const toNext = rate > 0 ? Math.max(0, (next - this.now) / rate) : Number.POSITIVE_INFINITY;
      if (!(toNext <= budget)) {
        this.step(budget);
        await flushMicrotasks(rounds);
        return;
      }
      if (next === lastTime) {
        same += 1;
        if (same > 100_000) throw new ClockLoopError(`stepAsync kept finding events at game time ${next}`);
      } else {
        lastTime = next;
        same = 0;
      }
      this.advanceTo(next);
      budget -= toNext;
    }
  }
}

export function createTestClock(options: ClockOptions = {}): TestClock {
  return new TestClock(options);
}
