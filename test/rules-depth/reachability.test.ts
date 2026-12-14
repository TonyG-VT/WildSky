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
    const p = single(template, { seed: 'reach' }).snapshot().round!.problem;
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

it('self-check F1: a later Bea visit draws new equations, including a fresh match on the side visit, and the same seed replays', async () => {
  const { createJob, newLedger } = await import('../../packages/jobs/depth/index.ts');
  const { finish } = await import('./helpers.ts');
  let ledger = newLedger();
  function play(id: string, seed: string) {
    const job = createJob(id, { seed, ledger, sitting: { session: 2, realMs: 86400000 } });
    const items: Record<string, string> = {};
    while (!job.snapshot().finished) {
      const r = job.snapshot().round!;
      if (r.graded) items[r.template] = JSON.stringify(r.problem);
      finish(job);
      job.next();
    }
    ledger = job.evidence();
    return items;
  }
  const first = { ...play('bea-weights', 'morning'), ...play('bea-slate', 'morning') };
  const side = play('balance-side', 'return');
  expect(side['match-five']).not.toBe(first['match-five']);
  const second = { ...play('bea-weights', 'return'), ...play('bea-slate', 'return') };
  for (const id of Object.keys(first)) expect(second[id], id).not.toBe(first[id]);
  const completed = ledger.finishedTasks.length;
  expect(play('balance-side', 'return')).toEqual(side);
  expect(ledger.finishedTasks).toHaveLength(completed);
});

it.each([
  ['ME1', 'rack-order', 'dock-order', 'dock-order'],
  ['ME2', 'slot-alone', 'dock-cut', 'chalk-number'],
  ['EQ1', 'match-five', 'dock-truth', 'slate-total-first'],
  ['EQ2', 'both-sides', 'dock-balance', 'slate-missing'],
] as const)(
  'self-check F1: %s reaches independent, secure and transferred through authored problems',
  async (skill, home, dock, plain) => {
    const { newLedger } = await import('../../packages/jobs/depth/index.ts');
    const { single, finish } = await import('./helpers.ts');
    let ledger = newLedger();
    function play(
      template: Parameters<typeof single>[0],
      mission: string,
      seed: string,
      session = 1,
      hour = 0,
    ) {
      ledger = finish(
        single(template, { seed, ledger, sitting: { session, realMs: hour * 3600000 } }, mission),
      );
    }
    for (let i = 0; i < 6; i++) play(home, 'home', String(i));
    play(dock, 'dock', '6');
    expect(ledger.skills[skill]?.stage).toBe('independent');
    play(home, 'home', '7', 2, 20);
    play(dock, 'dock', '8', 3, 164);
    expect(ledger.skills[skill]?.stage).toBe('secure');
    play({ template: home, context: 'unpractised', heldOut: 'context' }, 'held', '9', 4, 165);
    play({ template: plain, context: 'number machine', heldOut: 'numerals' }, 'held', '10', 4, 165);
    expect(ledger.skills[skill]?.stage).toBe('transferred');
    expect(ledger.skills[skill]?.rows.at(-1)?.plain).toBe(true);
  },
);

it('self-check F2: one ledger per all-visits bot counts replayed tasks once and carries mastery into the next visit', () => {
  const bots = playBots(report.seed);
  const alone = bots.find((b) => b.id === 'right-alone')!;
  const helped = bots.find((b) => b.id === 'needs-every-help-step')!;
  expect(alone).toMatchObject({
    fullCredit: 27,
    lengthEvidence: 16,
    repeatedGradedTasks: 4,
    finalStages: { ME2: 'independent', EQ2: 'applied' },
  });
  expect(helped).toMatchObject({
    togetherCredit: 27,
    fullCredit: 0,
    lengthEvidence: 16,
    repeatedGradedTasks: 4,
    finalStages: { ME2: 'supported', EQ2: 'supported' },
  });
  expect(alone.cuesOffFromPriorVisit).toContain('two-unit-sizes');
  expect(helped.cuesOffFromPriorVisit).toEqual([]);
});

it('self-check F4: pier help uses only direct-fit tools and the blind audit rejects a stick at every rung', () => {
  const item = draw('pier', 'fit-help');
  const levels = ['attention', 'strategy', 'scaffold', 'steps', 'together'] as const;
  for (const level of levels) {
    const planted = (p: typeof item.round.problem, rung: Parameters<typeof helpAt>[1]) =>
      rung === level ? 'Hold the stick at the bolt.' : helpAt(p, rung);
    expect(() => auditItem(item, slipHint, planted)).toThrow();
    expect(helpAt(item.round.problem, level)).not.toMatch(/stick|collar|carry the measure/i);
  }
  expect(() => auditItem(item)).not.toThrow();
});
