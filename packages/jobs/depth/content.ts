import { createRng } from '../../roost-lesson/src/rng.ts';
import visitData from './data/visits.json' with { type: 'json' };
import roundData from './data/rounds.json' with { type: 'json' };
import { freeze } from './types.ts';
import type { BalanceMode, Expression, Item, Key, LengthMode, Problem, Skill, Slip, Visit } from './types.ts';

interface Common {
  skill: Skill;
  level: string;
  context: string;
  slips: Slip[];
  optional?: boolean;
  graded?: boolean;
  check?: boolean;
  heldOut?: 'context' | 'numerals';
}
interface Equation {
  replayOnly?: boolean;
  left: Expression;
  right: Expression;
  key: number | boolean;
}
type Spec = Common &
  (
    | {
        kind: 'length';
        mode: LengthMode;
        sizes: number[];
        raised?: boolean;
        count?: 2 | 3;
        brace?: boolean;
        mixedUnits?: boolean;
        inPlace?: number;
        found?: number;
      }
    | ({
        kind: 'balance';
        mode: BalanceMode;
        variants?: Equation[];
      } & Equation)
  );
const specs = roundData as Record<string, Spec>;
export const visits: readonly Visit[] = freeze(visitData as Visit[]);

export function visitById(id: string): Visit {
  const visit = visits.find((v) => v.id === id);
  if (!visit) throw new RangeError('Unknown visit ' + id);
  return visit;
}

// The first visit presents the authored anchor. Later seeds draw least-used equations;
// reopening a seed returns its original choice even after other visits.
export interface BalanceDraw {
  seed: string;
  index: number;
}
export function draw(template: string, seed: string, history: BalanceDraw[] = [], remember = false): Item {
  if (!Object.hasOwn(specs, template)) throw new RangeError('Unknown round ' + template);
  const spec = specs[template]!;
  const rng = createRng(seed).fork(template);
  let problem: Problem;
  let key: Key;
  if (spec.kind === 'balance') {
    const { mode } = spec;
    const equations = [spec, ...(spec.variants ?? [])];
    let index = history.find((entry) => entry.seed === seed)?.index;
    if (index === undefined) {
      index = 0;
      if (history.length) {
        // Old assignments keep their equation indexes; only active equations enter a new draw.
        const active = equations.flatMap((equation, i) => equation.replayOnly ? [] : [i]);
        const uses = equations.map((_, i) => history.filter((entry) => entry.index === i).length);
        const minimum = Math.min(...active.map((i) => uses[i]!));
        const available = active.filter((i) => uses[i] === minimum);
        const fresh = available.filter((i) => i !== history.at(-1)?.index);
        const choices = fresh.length ? fresh : available;
        index = choices[rng.int(choices.length)]!;
      }
      if (remember) history.push({ seed, index });
    }
    const { left, right, key: answer } = equations[index]!;
    problem = { kind: 'balance', mode, left, right };
    key = answer;
  } else {
    const { mode } = spec;
    const size = spec.sizes[rng.int(spec.sizes.length)]!;
    const bolt = rng.int(4);
    const end = bolt + size;
    key = size;
    switch (mode) {
      case 'numeral-order': {
        const numerals = rng.shuffle([size, size + 3, size - 2]);
        problem = { kind: 'length', mode, numerals };
        key = [...numerals].sort((a, b) => a - b);
        break;
      }
      case 'order':
      case 'fit':
      case 'stick': {
        const lengths = spec.count === 2 ? [size - 1, size + 1] : [size - 1, size, size + 1];
        const pieces = rng.shuffle(lengths).map((length, i) => ({
          id: ['ash', 'oak', 'elm'][i]!,
          length,
          start: spec.raised && length === size - 1 ? bolt + 3 : bolt,
        }));
        if (mode === 'order') {
          problem = { kind: 'length', mode, pieces };
          key = pieces
            .slice()
            .sort((a, b) => a.length - b.length)
            .map((p) => p.id);
        } else {
          problem = { kind: 'length', mode, bolt, end, pieces };
        }
        break;
      }
      case 'blocks': {
        // Spare blocks remain available, including after an overlap. Stock size does not reveal the span.
        const units = Array.from({ length: 12 }, (_, i) => ({
          id: 'unit-' + i,
          size: spec.mixedUnits && i >= 9 ? 2 : 1,
        }));
        problem = { kind: 'length', mode, bolt, end, units };
        break;
      }
      case 'squares':
        problem = { kind: 'length', mode, squares: Array.from({ length: size }, (_, i) => 'square-' + i) };
        break;
      case 'numeral':
        problem = { kind: 'length', mode, numeral: size };
        break;
      case 'gauge':
        problem = { kind: 'length', mode, inPlace: spec.inPlace!, found: spec.found! };
        break;
      default:
        throw new Error('Unknown length mode ' + String(mode));
    }
  }
  return freeze({
    round: {
      template,
      level: spec.level,
      task: JSON.stringify([template, spec.mode === 'gauge' ? 'fixed' : seed, problem]),
      context: spec.context,
      skill: spec.skill,
      graded: spec.graded ?? true,
      check: spec.check ?? false,
      optional: spec.optional ?? false,
      heldOut: spec.heldOut ?? null,
      brace: spec.kind === 'length' && !!spec.brace,
      problem,
    },
    key,
    slips: spec.slips,
  });
}
