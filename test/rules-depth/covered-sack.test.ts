import { expect, it } from 'vitest';
import { draw, ladder, slipHint } from '../../packages/jobs/depth/index.ts';
import { helpAt } from '../../packages/jobs/depth/help.ts';
import { auditItem } from '../../packages/jobs/depth/self-check/math.ts';
import { single } from './helpers.ts';

it('self-check: every help rung directs the child to the covered sack, which still weighs its load', () => {
  const sack = single('covered-sack');
  const openPan = single('box-plus-three');
  for (const level of ladder.slice(1)) {
    expect(sack.tassel()).toEqual({ level, hint: expect.stringMatching(/\bsack\b/i) });
    expect(openPan.tassel().hint).not.toMatch(/\bsack\b/i);
  }
  expect(sack.snapshot().world).toBeNull();
  sack.placeWeight(6);
  expect(sack.release()).toMatchObject({
    correct: false, world: { kind: 'pans', left: 8, right: 9, down: 'right', notches: 1 },
  });
  sack.placeWeight(1);
  expect(sack.release()).toMatchObject({
    correct: true, world: { kind: 'pans', left: 9, right: 9, down: 'level', notches: 0 },
  });
});

it('self-check: the blind audit catches generic pan help substituted on the covered sack', () => {
  const item = draw('covered-sack', 'sack-help');
  for (const rung of ladder.slice(1)) {
    expect(() => auditItem(item, slipHint, (p, level) =>
      level === rung ? 'Compare the pans.' : helpAt(p, level),
    )).toThrow(/sack/i);
  }
});
