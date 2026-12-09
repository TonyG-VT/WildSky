import { expect, it } from 'vitest';
import fc from 'fast-check';
import { draw } from '../../packages/jobs/depth/content.ts';
import { evaluate } from '../../packages/jobs/depth/rules.ts';
import { solve } from '../../packages/jobs/depth/self-check/solver.ts';
import { single } from './helpers.ts';

const options = { seed: 12092026, numRuns: Number(process.env['FC_RUNS'] ?? 250) };
if (!Number.isSafeInteger(options.numRuns) || options.numRuns < 1)
  throw new RangeError('FC_RUNS must be a positive integer');

it('self-check: translating a stick and both bolts leaves the measured length and world answer invariant', () => {
  let runs = 0;
  fc.assert(
    fc.property(
      fc.string(),
      fc.integer({ min: -1000, max: 1000 }),
      fc.integer({ min: -4, max: 3 }),
      (seed, shift, error) => {
        runs++;
        const p = draw('mound', seed).round.problem;
        if (p.mode !== 'stick') throw new Error();
        const selected = p.pieces[0]!;
        const move = { move: 'stick' as const, start: p.bolt + error, collar: p.end, piece: selected.id };
        const original = evaluate(p, move);
        const shifted = evaluate(
          { ...p, bolt: p.bolt + shift, end: p.end + shift },
          { ...move, start: move.start + shift, collar: move.collar + shift },
        );
        expect([shifted.correct, shifted.slips]).toEqual([original.correct, original.slips]);
        expect(shifted.world).toMatchObject({ kind: 'brace', measured: p.end - p.bolt - error });
      },
    ),
    options,
  );
  expect(runs).toBe(Number(process.env['FC_RUNS'] ?? 250));
});

it('self-check: releasing a cut preserves insertion order and coordinates, even for shuffled fractional placements', () => {
  fc.assert(
    fc.property(
      fc.string(),
      fc.array(fc.tuple(fc.integer({ min: -4, max: 16 }), fc.integer({ min: -2, max: 2 })), {
        maxLength: 10,
      }),
      fc.integer({ min: 0, max: 12 }),
      (seed, positions, dial) => {
        const j = single('slot-a', { seed });
        const p = j.snapshot().round!.problem;
        if (p.mode !== 'blocks') throw new Error();
        const blocks = positions.map(([x, y], i) => ({ id: p.units[i]!.id, x: p.bolt + x / 2, y: y / 2 }));
        for (const b of blocks) j.placeBlock(b);
        j.setMarker(dial);
        const result = j.release();
        const length = p.end - p.bolt;
        const exact =
          blocks.length === length &&
          dial === length &&
          Array.from({ length }, (_, i) => blocks.some((b) => b.x === p.bolt + i && b.y === 0)).every(
            Boolean,
          );
        expect(result.correct).toBe(exact);
        expect(result.world).toMatchObject({
          kind: 'cut',
          blocks,
          length: dial,
          fit: dial === length ? 'fits' : dial < length ? 'too-short' : 'too-long',
        });
      },
    ),
    options,
  );
});

it('self-check: every valid tiling works in either placement order, an inching gap changes the diagnosis and never moves a block', () => {
  fc.assert(
    fc.property(fc.string(), fc.boolean(), fc.integer({ min: 1, max: 100 }), (seed, reverse, gap) => {
      const p = draw('slot-b', seed).round.problem;
      const plan = solve(p).plan;
      if (plan.move !== 'blocks') throw new Error();
      const blocks = Array.from(plan.blocks);
      if (reverse) blocks.reverse();
      expect(evaluate(p, { ...plan, blocks }).correct).toBe(true);
      const shifted = blocks.map((b) => (b.id === plan.blocks[0]!.id ? b : { ...b, x: b.x + gap / 1000 }));
      const res = evaluate(p, { ...plan, blocks: shifted });
      expect(res).toMatchObject({
        correct: false,
        slips: ['gap'],
        world: { fit: 'fits', daylight: true, blocks: shifted },
      });
    }),
    options,
  );
});

it('self-check: every legal missing weight has one solution and a notch per unit of actual difference', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 10 }),
      fc.integer({ min: 1, max: 10 }),
      fc.boolean(),
      (fixed, missing, flipped) => {
        const terms = ['?' as const, fixed];
        const total = [fixed + missing];
        const p = {
          kind: 'balance' as const,
          mode: 'weights' as const,
          left: flipped ? total : terms,
          right: flipped ? terms : total,
        };
        const answers: number[] = [];
        for (let n = 0; n <= 20; n++) {
          const res = evaluate(p, { move: 'load', weights: Array<number>(n).fill(1) });
          if (res.correct) answers.push(n);
          expect(res.world).toMatchObject({ kind: 'pans', notches: Math.abs(n - missing) });
        }
        expect(answers).toEqual([missing]);
      },
    ),
    options,
  );
});

it('self-check: the published seed reproduces the stone trap and survives a JSON round trip', () => {
  const r = draw('rack-stone', 'golden');
  expect(r.round.problem).toMatchObject({
    pieces: [
      { id: 'ash', length: 3, start: 1 },
      { id: 'oak', length: 2, start: 4 },
      { id: 'elm', length: 4, start: 1 },
    ],
  });
  expect(r.key).toEqual(['oak', 'ash', 'elm']);
  expect(Object.isFrozen(r.round.problem)).toBe(true);
  expect(JSON.parse(JSON.stringify(r))).toEqual(draw('rack-stone', 'golden'));
});
