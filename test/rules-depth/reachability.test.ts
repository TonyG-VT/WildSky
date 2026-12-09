import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { draw, visits } from '../../packages/jobs/depth/content.ts';
import { helpAt, slipHint } from '../../packages/jobs/depth/help.ts';
import { auditItem, blindMath } from '../../packages/jobs/depth/self-check/math.ts';
import { playBots } from '../../packages/jobs/depth/self-check/bots.ts';
import report from '../../packages/jobs/depth/self-check/results.json';
import templates from '../../packages/jobs/depth/data/rounds.json';

it('self-check: every authored round is reachable, every invitation has a physical witness, and the bot transcript replays', () => {
  const ids = visits.flatMap((v) => v.rounds.map((r) => (typeof r === 'string' ? r : r.template)));
  expect(new Set(ids)).toEqual(new Set(Object.keys(templates)));
  expect(new Set(visits.map((v) => v.id)).size).toBe(visits.length);
  expect(blindMath(report.blindMath.seedCount)).toEqual(report.blindMath);
  expect(playBots(report.seed)).toEqual(report.bots);
  const all = report.bots.find((b) => b.id === 'tries-every-piece');
  expect(all).toMatchObject({ physicalTrials: 9, bracesFitted: 3, lengthEvidence: 0 });
});

it('self-check: the blind math audit detects a changed key, an omitted or swapped slip, and a revealing or unrelated hint', () => {
  const item = draw('slot-a', 'negative control');
  expect(() => auditItem({ ...item, key: 0 })).toThrow(/Blind solution/);
  expect(() => auditItem({ ...item, slips: item.slips.filter((s) => s !== 'gap') })).toThrow(/invitations/);
  expect(() => auditItem({ ...item, slips: [...item.slips, 'total-first'] })).toThrow(/invitations/);
  expect(() => auditItem(item, { ...slipHint, gap: 'Try six blocks.' })).toThrow(/Hint supplies/);
  expect(() => auditItem(item, { ...slipHint, gap: 'Look at both pans.' })).toThrow();
  expect(() =>
    auditItem(item, slipHint, (p, l) => (l === 'steps' ? 'Set the dial to 5.' : helpAt(p, l))),
  ).toThrow(/Hint supplies/);
});

it('self-check: all reachable production modules run without an engine, host clock, browser, network or test imports', () => {
  const base = resolve('packages/jobs/depth');
  const visited = new Set<string>();
  function scan(path: string) {
    if (visited.has(path)) return;
    visited.add(path);
    if (extname(path) === '.json') return;
    const src = readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(src).not.toMatch(
      /\b(?:Date|setTimeout|setInterval|window|document|localStorage|globalThis|process|require|fetch|eval|Function|performance)\b|Math\.random|import\s*\(/,
    );
    for (const [, ref] of src.matchAll(/\b(?:from\s+|import\s*)['"]([^'"]+)['"]/g)) {
      expect(ref).toMatch(/^\.\.?\//);
      expect(ref).not.toContain('self-check');
      scan(resolve(dirname(path), ref!));
    }
  }
  scan(join(base, 'index.ts'));
  for (const f of readdirSync(base).filter((p) => p.endsWith('.ts')))
    expect(visited.has(join(base, f))).toBe(true);
  expect([...visited].some((p) => p.endsWith('/rng.ts'))).toBe(true);
});

it('self-check: every named slip can be corrected on the same seeded machine with help reset', async () => {
  const { single, finish } = await import('./helpers.ts');
  const { witnesses } = await import('../../packages/jobs/depth/self-check/solver.ts');
  for (const template of Object.keys(templates)) {
    const p = draw(template, 'reach').round.problem;
    for (const [slip, plan] of Object.entries(witnesses(p))) {
      const job = single(template, { seed: 'reach' });
      const task = job.snapshot().round!.task;
      job.setPlan(plan);
      expect(job.release().slips).toContain(slip);
      expect(job.snapshot().help).toBe('world');
      expect(job.snapshot().round!.task).toBe(task);
      finish(job);
      expect(job.snapshot().finishedRound).toBe(true);
      job.next();
      expect(job.snapshot().finished).toBe(true);
    }
  }
});
