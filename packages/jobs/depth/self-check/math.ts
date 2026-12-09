import assert from 'node:assert/strict';
import { draw, visits, type BalanceDraw } from '../content.ts';
import { helpAt, ladder, slipHint } from '../help.ts';
import authored from '../data/rounds.json' with { type: 'json' };
import { evaluate } from '../rules.ts';
import type { Help, Item, Problem, Slip } from '../types.ts';
import { solve, witnesses } from './solver.ts';

const hintSubject: Record<Slip, RegExp> = {
  'ends-not-lined-up': /bottom|start/,
  'stick-off-bolt': /stick|bolt/,
  gap: /light|gap/,
  middle: /begin|start/,
  overlap: /top|overlap/,
  wavy: /edge|straight/,
  'mixed-units': /same size/,
  'counting-slip': /touch|count/,
  'counted-the-start': /starting group|count on/,
  'answer-comes-next': /both sides/,
  'total-first': /each side/,
  'too-short': /end/,
  'too-long': /end/,
  unknown: /happened/,
};
function checkHint(line: string) {
  assert.ok(line.trim().length > 0, 'Empty hint');
  assert.doesNotMatch(
    line,
    /\d|\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|true|false|yes|no|wrong)\b/i,
    'Hint supplies a number or a slate call',
  );
}
export function auditItem(
  item: Item,
  hints = slipHint,
  help: (p: Problem, level: Help) => string | null = helpAt,
) {
  const p = item.round.problem;
  const solved = solve(p);
  assert.deepEqual(solved.answer, item.key, 'Blind solution differs from key for ' + item.round.template);
  const result = evaluate(p, solved.plan);
  assert.ok(result.correct && !result.slips.length, 'Correct plan did not work');
  const slips = witnesses(p);
  assert.deepEqual(
    Object.keys(slips).sort(),
    [...item.slips].sort(),
    'Slip invitations disagree with the problem',
  );
  let hintCount = 0;
  for (const [id, move] of Object.entries(slips)) {
    const slip = id as Slip;
    const miss = evaluate(p, move);
    assert.ok(!miss.correct && miss.slips.includes(slip), 'Slip not recognized: ' + id);
    assert.ok(
      miss.slips.every((s) => item.slips.includes(s)),
      'Unexpected diagnosis: ' + miss.slips.join(','),
    );
    checkHint(hints[slip]);
    assert.match(hints[slip].toLowerCase(), hintSubject[slip]);
    hintCount++;
  }
  checkHint(hints.unknown);
  hintCount++;
  assert.equal(help(p, 'world'), null);
  const lines = ladder.slice(1).map((level) => help(p, level) ?? '');
  assert.equal(new Set(lines).size, lines.length, 'Help rungs must advance');
  const subject =
    p.kind === 'balance'
      ? (p.mode === 'sack' ? /\bsack\b/ : /pan|side|balance|amount/)
      : p.mode === 'order'
        ? /end|bottom|spare|start|top/
        : p.mode === 'gauge'
          ? /rotor|brace/
          : p.mode === 'blocks'
            ? /slot|block|light|start/
            : p.mode === 'fit'
              ? /spare|bolt/
              : p.mode === 'stick'
                ? /bolt|stick|span|end/
                : p.mode === 'numeral-order'
                  ? /order|numeral|number|length/
                  : /order|dial/;
  for (const line of lines) {
    checkHint(line);
    if (p.mode === 'fit')
      assert.doesNotMatch(line, /\b(?:stick|collar|rack|measure)\b/i, 'Unavailable tool at the pier');
    if (p.mode === 'numeral-order')
      assert.doesNotMatch(line, /\bdials?\b/i, 'Number ordering has no dial');
    assert.match(line.toLowerCase(), subject, 'Help points at the wrong machine for ' + p.mode);
    hintCount++;
  }
  assert.ok(lines[0]!.split(/\s+/).length <= 6, 'Attention exceeds the contract word limit');
  return { hints: hintCount, slips: Object.keys(slips).length };
}
export function blindMath(seedCount: number) {
  const templates = [
    ...new Set(visits.flatMap((v) => v.rounds.map((r) => (typeof r === 'string' ? r : r.template)))),
  ];
  let rounds = 0,
    hints = 0,
    slips = 0,
    distinctRounds = 0,
    maxSeedsPerTemplate = 0;
  for (const id of templates) {
    const spec = authored[id as keyof typeof authored];
    // Four bolt positions. Every ordering of the spares. Boards have no hidden bolt position.
    let variants = 1;
    if ('sizes' in spec && ['order', 'fit', 'stick'].includes(spec.mode)) {
      const permutations = 'count' in spec && spec.count === 2 ? 2 : 6;
      variants = spec.sizes.length * 4 * permutations;
    } else if ('sizes' in spec && spec.mode === 'numeral-order') variants = spec.sizes.length * 6;
    else if ('sizes' in spec) {
      variants = spec.sizes.length * (spec.mode === 'blocks' ? 4 : 1);
    } else if ('variants' in spec) variants += spec.variants.length;
    const seen = new Set<string>();
    const history: BalanceDraw[] = [];
    function auditDraw(item: Item) {
      const counts = auditItem(item);
      seen.add(JSON.stringify(item.round.problem));
      hints += counts.hints;
      slips += counts.slips;
      rounds++;
    }
    // Earlier saves can still open these by their original index.
    if ('variants' in spec) {
      spec.variants.forEach((equation, i) => {
        if ('replayOnly' in equation && equation.replayOnly) {
          const seed = 'saved/' + i;
          auditDraw(draw(id, seed, [{ seed, index: i + 1 }]));
        }
      });
    }
    let i = 0;
    while (i < seedCount || seen.size < variants) {
      assert.ok(i < 4096, 'Unreachable generated variants for ' + id);
      auditDraw(draw(id, 'blind/' + i++, history, true));
    }
    assert.equal(seen.size, variants, 'Unexpected generated variant for ' + id);
    distinctRounds += seen.size;
    maxSeedsPerTemplate = Math.max(maxSeedsPerTemplate, i);
  }
  return {
    seedCount,
    maxSeedsPerTemplate,
    templates: templates.length,
    distinctRounds,
    roundsSolved: rounds,
    slipWitnesses: slips,
    hintsChecked: hints,
  };
}
