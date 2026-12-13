// Lines wait for loud sounds (the sound plan's BUILD-LIST 1.13), like Riverheart's horn test: a line that starts
// inside a loud sound's measured loud part fails.
import { describe, expect, it } from 'vitest';
import { LOUD_PARTS, lineMayStart, lineWaitMs } from '../../src/audio/cues.ts';

describe('lines wait for loud sounds', () => {
    it('has every loud sound\'s loud part measured on each passed take, inside its length', () => {
        for (const pool of ['horn-toot', 'mill-start-smooth', 'island-level-rise', 'roots-grow-deep', 'orin-clock-chime']) {
            const loud = LOUD_PARTS[pool]!;
            expect(loud, pool).toBeDefined();
            for (const [take, t] of Object.entries(loud.takes)) {
                expect(t.loudUntil, take).toBeGreaterThan(0);
                expect(t.loudUntil, take).toBeLessThanOrEqual(t.seconds);
            }
            expect(loud.worst).toBe(Math.max(...Object.values(loud.takes).map((t) => t.loudUntil)));
        }
    });

    it('fails a line that starts inside a loud part, and passes one that waits', () => {
        const wait = lineWaitMs('mill-start-smooth');
        expect(wait).toBeGreaterThanOrEqual(LOUD_PARTS['mill-start-smooth']!.worst * 1000);
        expect(lineMayStart(10_000, 'mill-start-smooth', 10_000 + wait - 50)).toBe(false);
        expect(lineMayStart(10_000, 'mill-start-smooth', 10_000 + wait)).toBe(true);
        // the horn's line waits at least as long as the horn is loud, at its slowest
        expect(lineMayStart(0, 'horn-toot', LOUD_PARTS['horn-toot']!.worst * 1000 - 1)).toBe(false);
        // a sound that isn't loud keeps no line waiting
        expect(lineWaitMs('brace-fit')).toBe(0);
    });
});
