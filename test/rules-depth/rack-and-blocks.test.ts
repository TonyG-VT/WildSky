import { expect, it } from 'vitest';
import { draw } from '../../packages/jobs/depth/index.ts';
import { evaluate } from '../../packages/jobs/depth/rules.ts';
import { single } from './helpers.ts';

it('self-check: a raised short spare can mislead even when the other two are reversed', () => {
  const job = single('rack-stone', { seed: 'golden' });
  const rack = [{ id: 'elm', start: 1 }, { id: 'ash', start: 1 }, { id: 'oak', start: 4 }];
  job.setPlan({ move: 'order', rack });
  expect(job.release()).toMatchObject({
    correct: false,
    slips: ['ends-not-lined-up'],
    world: { kind: 'rack', rack, reaches: false },
  });
  job.setPlan({ move: 'order', rack: rack.map((piece) => ({ ...piece, start: 1 })) });
  expect(job.release().slips).toEqual(['unknown']);
});

it('self-check: two distinct rack pieces may tie in length, but each must be used once', () => {
  const pieces = [{ id: 'ash', length: 3, start: 0 }, { id: 'oak', length: 3, start: 0 }];
  const p = { kind: 'length' as const, mode: 'order' as const, pieces };
  expect(evaluate(p, { move: 'order', rack: pieces }).correct).toBe(true);
  expect(() => evaluate(p, { move: 'order', rack: [pieces[0]!, pieces[0]!] })).toThrow(RangeError);
});

it('self-check: blocks overlap only where their interiors intersect on both axes', () => {
  const p = draw('slot-a', 'footprints').round.problem;
  if (p.mode !== 'blocks') throw new Error();
  const units = p.units;
  const first = { id: units[0]!.id, x: p.bolt, y: 0 };
  for (const y of [-3, -1, 1, 3, -0.999, 0.999]) {
    const blocks = [first, { id: units[1]!.id, x: p.bolt + 0.25, y }];
    for (const positions of [blocks, [...blocks].reverse()]) {
      const result = evaluate(p, { move: 'blocks', blocks: positions, dial: p.end - p.bolt });
      expect(result.slips, String(y)).toEqual(Math.abs(y) < 1 ? ['wavy', 'overlap'] : ['wavy']);
      expect(result.world).toMatchObject({ fit: 'fits', daylight: true, blocks: positions });
    }
  }
  const separated = { id: units[1]!.id, x: p.bolt + 0.25, y: 3 };
  const third = { id: units[2]!.id, x: p.bolt + 0.5, y: 0 };
  expect(evaluate(p, { move: 'blocks', blocks: [first, separated, third], dial: 3 }).slips)
    .toEqual(['wavy', 'overlap']);
});
