// Blind side. Receives only the machine facing the player. No data catalogue, checker, keys or hints.
import type { Block, Expression, Key, Plan, Problem, Slip } from '../types.ts';

function readSide(side: Expression, n: number): number {
  let pile = 0;
  for (const weight of side) pile += weight === '?' ? n : weight;
  return pile;
}
function lay(p: Extract<Problem, { mode: 'blocks' }>, n: number): Block[] {
  return p.units
    .filter((u) => u.size === 1)
    .slice(0, n)
    .map((u, i) => ({ id: u.id, x: p.bolt + i, y: 0 }));
}
export function solve(p: Problem): { plan: Plan; answer: Key } {
  if (p.kind === 'balance') {
    if (p.mode === 'show' || p.mode === 'slate') {
      const answer = readSide(p.left, 0) === readSide(p.right, 0);
      return { plan: p.mode === 'show' ? { move: 'show' } : { move: 'call', claim: answer }, answer };
    }
    const solutions = Array.from({ length: 21 }, (_, n) => n).filter(
      (n) => readSide(p.left, n) === readSide(p.right, n),
    );
    if (solutions.length !== 1) throw new Error('Machine does not have exactly one missing weight');
    const answer = solutions[0]!;
    return {
      plan:
        p.mode === 'missing'
          ? { move: 'dial', dial: answer }
          : { move: 'load', weights: Array<number>(answer).fill(1) },
      answer,
    };
  }
  if (p.mode === 'numeral-order') {
    const answer = [...p.numerals].sort((a, b) => a - b);
    return { answer, plan: { move: 'numeral-order', values: answer } };
  }
  if (p.mode === 'order') {
    const order = p.pieces.slice().sort((a, b) => a.length - b.length);
    return {
      answer: order.map((b) => b.id),
      plan: { move: 'order', rack: order.map((b) => ({ id: b.id, start: 0 })) },
    };
  }
  if (p.mode === 'gauge')
    return { answer: p.inPlace + p.found, plan: { move: 'dial', dial: p.inPlace + p.found } };
  if (p.mode === 'squares' || p.mode === 'numeral') {
    const n = p.mode === 'squares' ? p.squares.length : p.numeral;
    return { answer: n, plan: { move: 'dial', dial: n } };
  }
  const span = p.end - p.bolt;
  if (p.mode === 'blocks')
    return { answer: span, plan: { move: 'blocks', blocks: lay(p, span), dial: span } };
  const pieces = p.pieces.filter((b) => p.bolt + b.length === p.end);
  if (pieces.length !== 1) throw new Error('Expected exactly one spare to reach the far bolt');
  const piece = pieces[0]!.id;
  return {
    answer: span,
    plan: p.mode === 'fit' ? { move: 'fit', piece } : { move: 'stick', start: p.bolt, collar: p.end, piece },
  };
}

// Physical witnesses, derived from the displayed problem without consulting its slip list.
export function witnesses(p: Problem): Partial<Record<Slip, Plan>> {
  const cases: Partial<Record<Slip, Plan>> = {};
  if (p.kind === 'balance') {
    if (p.mode === 'slate' && p.left.length === 1 && readSide(p.left, 0) === readSide(p.right, 0))
      cases['total-first'] = { move: 'call', claim: false };
    if (
      p.mode === 'slate' &&
      p.right.length > 1 &&
      readSide(p.left, 0) === p.right[0] &&
      readSide(p.left, 0) !== readSide(p.right, 0)
    )
      cases['answer-comes-next'] = { move: 'call', claim: true };
    if (p.left.includes('?') || p.right.includes('?')) {
      const n = readSide(p.left.includes('?') ? p.right : p.left, 0);
      if (n !== solve(p).answer)
        cases['answer-comes-next'] =
          p.mode === 'missing' ? { move: 'dial', dial: n } : { move: 'load', weights: [n] };
    }
  } else if (p.mode === 'order') {
    const byTip = p.pieces.slice().sort((a, b) => a.start + a.length - (b.start + b.length));
    if (byTip.some((b, i) => i > 0 && byTip[i - 1]!.length > b.length))
      cases['ends-not-lined-up'] = { move: 'order', rack: byTip.map(({ id, start }) => ({ id, start })) };
  } else if (p.mode === 'fit' || p.mode === 'stick') {
    const span = p.end - p.bolt;
    for (const b of p.pieces) {
      if (b.length === span) continue;
      cases[b.length < span ? 'too-short' : 'too-long'] =
        p.mode === 'fit'
          ? { move: 'fit', piece: b.id }
          : { move: 'stick', start: p.bolt, collar: p.end, piece: b.id };
      if (p.mode === 'stick' && b.length === span - 1)
        cases['stick-off-bolt'] = { move: 'stick', start: p.bolt + 1, collar: p.end, piece: b.id };
    }
  } else if (p.mode === 'blocks') {
    const n = p.end - p.bolt;
    function cut(blocks: Block[], dial = blocks.length): Plan {
      return { move: 'blocks', blocks, dial };
    }
    const short = lay(p, n - 1),
      long = lay(p, n + 1);
    cases.gap = cut(short.map((b, i) => ({ ...b, x: b.x + (i ? 1 : 0) })));
    cases.middle = cut(short.map((b) => ({ ...b, x: b.x + 1 })));
    cases.overlap = cut(long.map((b, i) => ({ ...b, x: b.x - (i ? 1 : 0) })));
    cases.wavy = cut(long.map((b, i) => ({ ...b, y: i % 2 })));
    cases['counting-slip'] = cut(lay(p, n), n - 1);
    cases['too-short'] = cut(short);
    cases['too-long'] = cut(long);
    const double = p.units.find((u) => u.size === 2);
    if (double)
      cases['mixed-units'] = cut(
        short.map((b, i) => (i === 0 ? { ...b, id: double.id } : { ...b, x: b.x + 1 })),
      );
  } else if (p.mode === 'gauge') cases['counted-the-start'] = { move: 'dial', dial: p.inPlace + p.found - 1 };
  else if (p.mode === 'squares' || p.mode === 'numeral') {
    const n = p.mode === 'squares' ? p.squares.length : p.numeral;
    cases['too-short'] = { move: 'dial', dial: n - 1 };
    cases['too-long'] = { move: 'dial', dial: n + 1 };
  }
  return cases;
}
