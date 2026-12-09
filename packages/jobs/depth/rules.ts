import type { Balance, Block, Expression, Fit, Length, Plan, Problem, Result, Slip } from './types.ts';

const epsilon = 1e-9;
const whole = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
const equal = (a: number, b: number): boolean => Math.abs(a - b) <= epsilon;
function fit(measured: number, wanted: number): Fit {
  return equal(measured, wanted) ? 'fits' : measured < wanted ? 'too-short' : 'too-long';
}
function invalid(): never {
  throw new RangeError('Plan cannot be set on this machine');
}

function blocksResult(
  p: Extract<Length, { mode: 'blocks' }>,
  blocks: readonly Block[],
  dial: number,
): Result {
  if (!whole(dial) || new Set(blocks.map((b) => b.id)).size !== blocks.length) invalid();
  const row = blocks
    .map((b) => {
      const stock = p.units.find((u) => u.id === b.id);
      if (!stock || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return invalid();
      return { ...b, size: stock.size };
    })
    .sort((a, b) => a.x - b.x);
  const slips: Slip[] = [];
  if (new Set(row.map((b) => b.size)).size > 1) slips.push('mixed-units');
  else if (row.length && row[0]!.size !== 1) slips.push('unknown');
  if (row.length && row[0]!.x > p.bolt + epsilon) slips.push('middle');
  if (row.length && row[0]!.x < p.bolt - epsilon) slips.push('unknown');
  if (row.some((b) => !equal(b.y, 0))) slips.push('wavy');
  let edge = row[0]?.x ?? p.bolt;
  for (const [i, b] of row.entries()) {
    if (b.x > edge + epsilon && !slips.includes('gap')) slips.push('gap');
    if (b.x < edge - epsilon && !slips.includes('overlap')) {
      const overlaps = row.slice(0, i).some((prior) =>
        b.x < prior.x + prior.size - epsilon && Math.abs(prior.y - b.y) < 1 - epsilon,
      );
      if (overlaps) slips.push('overlap');
    }
    edge = Math.max(edge, b.x + b.size);
  }
  let coveredTo = p.bolt;
  for (const b of row) {
    if (equal(b.y, 0) && b.x <= coveredTo + epsilon) coveredTo = Math.max(coveredTo, b.x + b.size);
  }
  const daylight = coveredTo < p.end - epsilon;
  if (!slips.length && (!row.length || !equal(edge, p.end)))
    slips.push(edge > p.end ? 'too-long' : 'too-short');
  // Only an otherwise exact measurement identifies a counting slip at the dial.
  if (!slips.length && dial !== row.length) slips.push('counting-slip');
  const cut = fit(dial, p.end - p.bolt);
  return {
    correct: !slips.length && cut === 'fits',
    slips,
    world: { kind: 'cut', fit: cut, length: dial, daylight, blocks },
  };
}

function lengthResult(p: Length, plan: Plan): Result {
  if (p.mode === 'numeral-order' && plan.move === 'numeral-order') {
    if (
      plan.values.length !== p.numerals.length ||
      new Set(plan.values).size !== p.numerals.length ||
      plan.values.some((n) => !p.numerals.includes(n))
    )
      invalid();
    const correct = plan.values.every((n, i) => i === 0 || plan.values[i - 1]! < n);
    return {
      correct,
      slips: correct ? [] : ['unknown'],
      world: { kind: 'number-order', values: plan.values },
    };
  }
  if (p.mode === 'order' && plan.move === 'order') {
    const lengths = plan.rack.map((position) => {
      if (!Number.isFinite(position.start)) invalid();
      return (p.pieces.find((piece) => piece.id === position.id) ?? invalid()).length;
    });
    const ids = plan.rack.map((position) => position.id);
    if (ids.length !== p.pieces.length || new Set(ids).size !== ids.length) invalid();
    const correct = lengths.every((n, i) => i === 0 || lengths[i - 1]! <= n);
    const tips = lengths.map((n, i) => n + plan.rack[i]!.start);
    const comparedTips = lengths.some((length, i) =>
      lengths.some((earlier, j) => j < i && earlier > length && tips[j]! <= tips[i]!),
    );
    return {
      correct,
      slips: correct ? [] : [comparedTips ? 'ends-not-lined-up' : 'unknown'],
      world: { kind: 'rack', rack: plan.rack, reaches: lengths[lengths.length - 1] === Math.max(...lengths) },
    };
  }
  if ((p.mode === 'fit' || p.mode === 'stick') && (plan.move === 'fit' || plan.move === 'stick')) {
    if (
      plan.move === 'stick' &&
      (p.mode !== 'stick' ||
        !Number.isFinite(plan.start) ||
        !Number.isFinite(plan.collar) ||
        plan.collar < plan.start)
    )
      invalid();
    const piece = p.pieces.find((b) => b.id === plan.piece) ?? invalid();
    const measured = plan.move === 'stick' ? plan.collar - plan.start : null;
    const cut = fit(piece.length, p.end - p.bolt);
    const slips: Slip[] = [];
    if (plan.move === 'stick' && !equal(plan.start, p.bolt)) slips.push('stick-off-bolt');
    if (cut !== 'fits') slips.push(cut);
    if (plan.move === 'stick' && !equal(plan.collar, p.end) && !slips.length) slips.push('unknown');
    return {
      correct: !slips.length,
      slips,
      world: {
        kind: 'brace',
        fit: cut,
        length: piece.length,
        measured,
        start: plan.move === 'stick' ? plan.start : null,
        collar: plan.move === 'stick' ? plan.collar : null,
      },
    };
  }
  if (p.mode === 'blocks' && plan.move === 'blocks') return blocksResult(p, plan.blocks, plan.dial);
  if (plan.move === 'dial' && whole(plan.dial)) {
    if (p.mode === 'gauge') {
      const lamps = p.inPlace + p.found;
      return {
        correct: plan.dial === lamps,
        slips: plan.dial === lamps ? [] : [plan.dial === lamps - 1 ? 'counted-the-start' : 'unknown'],
        world: { kind: 'gauge', set: plan.dial, lamps },
      };
    }
    if (p.mode === 'squares' || p.mode === 'numeral') {
      const cut = fit(plan.dial, p.mode === 'squares' ? p.squares.length : p.numeral);
      return {
        correct: cut === 'fits',
        slips: cut === 'fits' ? [] : [cut],
        world: { kind: 'cut', fit: cut, length: plan.dial, blocks: [], daylight: cut === 'too-short' },
      };
    }
  }
  return invalid();
}

function mass(expression: Expression, load: number): number {
  return expression.reduce<number>((sum, term) => sum + (term === '?' ? load : term), 0);
}
function balanceResult(p: Balance, plan: Plan): Result {
  let load = 0;
  if (p.mode === 'slate') {
    if (plan.move !== 'call' || typeof plan.claim !== 'boolean') invalid();
  } else if (p.mode === 'show') {
    if (plan.move !== 'show') invalid();
  } else if (p.mode === 'missing') {
    if (plan.move !== 'dial' || !whole(plan.dial)) return invalid();
    load = plan.dial;
  } else {
    if (plan.move !== 'load' || plan.weights.some((n) => !whole(n) || n === 0)) return invalid();
    load = plan.weights.reduce((a, b) => a + b, 0);
    if (!whole(load)) invalid();
  }
  const left = mass(p.left, load),
    right = mass(p.right, load);
  const level = left === right;
  const correct = plan.move === 'call' ? plan.claim === level : level;
  const slips: Slip[] = [];
  if (!correct) {
    const opposite = p.left.includes('?') ? p.right : p.left;
    if (plan.move === 'call' && level && p.left.length === 1 && !plan.claim) slips.push('total-first');
    else if (plan.move === 'call' && plan.claim && p.right.length > 1 && left === p.right[0])
      slips.push('answer-comes-next');
    else if (
      (plan.move === 'load' || plan.move === 'dial') &&
      (load === mass(opposite, 0) || opposite.includes(load))
    )
      slips.push('answer-comes-next');
    else slips.push('unknown');
  }
  return {
    correct,
    slips,
    world: {
      kind: 'pans',
      left,
      right,
      down: level ? 'level' : left > right ? 'left' : 'right',
      notches: Math.abs(left - right),
    },
  };
}

// The first time a caller can observe the world answer is the release. No answer key participates.
export function evaluate(p: Problem, plan: Plan): Result {
  return p.kind === 'length' ? lengthResult(p, plan) : balanceResult(p, plan);
}
