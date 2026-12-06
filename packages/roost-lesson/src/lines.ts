// The line bank and the variant picker. The lesson asks for a line by its kind (data.ts LINE_KINDS) and, for
// a numbered kind, its number; the bank says which recordings exist and how long each plays. Until the voices
// lane's index exists, standInBank() gives each kind stand-in variants with estimated lengths, so the lesson's
// timing can be played and tested; the game swaps in the real bank built from its voice index.
//
// Picking (C help_rules: "Every line type has at least line_variants variants, and the same line never plays
// twice in a row"): each kind (and number) walks a seeded shuffle of its variants, reshuffled at each wrap so
// the first of a new round is never the last of the old one.

import { LINE_KINDS, LINE_NUMBERS } from './data.ts';
import type { LineKindId } from './data.ts';
import { createRng } from './rng.ts';

export interface LineVariant {
  readonly id: string;
  readonly ms: number;
}

export interface LineEntry {
  readonly variants?: readonly LineVariant[];
  readonly byNumber?: Readonly<Record<number, readonly LineVariant[]>>;
}

export type LineBank = Partial<Record<LineKindId, LineEntry>>;

/** Estimated lengths for stand-in variants (Claude's call: about two words a second, plus a breath). */
const STAND_IN_MS: Record<'rafi' | 'tassel' | 'skywright', number> = { rafi: 2400, tassel: 1800, skywright: 650 };

export function standInBank(): LineBank {
  const bank: Record<string, LineEntry> = {};
  for (const [kind, info] of Object.entries(LINE_KINDS) as [LineKindId, (typeof LINE_KINDS)[LineKindId]][]) {
    const base = kind === 'rafi.count' ? 700 : STAND_IN_MS[info.speaker];
    const takes = info.speaker === 'skywright' ? 3 : info.number ? 2 : info.repeats ? 8 : 1;
    const make = (label: string): LineVariant[] => Array.from({ length: takes }, (_, i) => ({ id: `${label}#${i + 1}`, ms: base + i * 40 }));
    if (info.number) {
      const byNumber: Record<number, LineVariant[]> = {};
      for (const n of LINE_NUMBERS[kind] ?? []) byNumber[n] = make(`${kind}.${n}`);
      bank[kind] = { byNumber };
    } else bank[kind] = { variants: make(kind) };
  }
  return bank as LineBank;
}

/** Problems with a bank: a kind or number the lesson can ask for with no variant, or a repeated kind with fewer than 8. */
export function bankProblems(bank: LineBank, minRepeats = 8): string[] {
  const out: string[] = [];
  for (const [kind, info] of Object.entries(LINE_KINDS) as [LineKindId, (typeof LINE_KINDS)[LineKindId]][]) {
    const entry = bank[kind];
    if (!entry) {
      out.push(`${kind}: no variants`);
      continue;
    }
    if (info.number) {
      for (const n of LINE_NUMBERS[kind] ?? []) {
        const v = entry.byNumber?.[n] ?? [];
        if (v.length === 0) out.push(`${kind} ${n}: no variants`);
        for (const x of v) if (!Number.isSafeInteger(x.ms) || x.ms < 1) out.push(`${kind} ${n}: ${x.id} has no length`);
      }
    } else {
      const v = entry.variants ?? [];
      if (v.length === 0) out.push(`${kind}: no variants`);
      if (info.repeats && v.length < minRepeats) out.push(`${kind}: ${v.length} variants, fewer than ${minRepeats}`);
      for (const x of v) if (!Number.isSafeInteger(x.ms) || x.ms < 1) out.push(`${kind}: ${x.id} has no length`);
    }
  }
  return out;
}

interface PickState {
  order: string[];
  i: number;
  round: number;
}

export interface Picker {
  pick(kind: LineKindId, n: number | null): LineVariant;
  /** The last variant played per kind and number, for the save. */
  last(): Record<string, string>;
}

export function createPicker(bank: LineBank, seed: string, lastPlayed: Record<string, string> = {}): Picker {
  const states = new Map<string, PickState>();
  const last: Record<string, string> = { ...lastPlayed };
  const variantsOf = (kind: LineKindId, n: number | null): readonly LineVariant[] => {
    const entry = bank[kind];
    const list = n === null ? entry?.variants : entry?.byNumber?.[n];
    if (list && list.length > 0) return list;
    // A bank without this line still plays: a silent placeholder the length of a short line, so timing holds.
    return [{ id: `${kind}${n === null ? '' : `.${n}`}#missing`, ms: 1500 }];
  };
  return {
    pick(kind: LineKindId, n: number | null): LineVariant {
      const key = n === null ? kind : `${kind}.${n}`;
      const list = variantsOf(kind, n);
      const ids = list.map((v) => v.id);
      let st = states.get(key);
      const reshuffle = (round: number): string[] => {
        const order = createRng(`${seed}/${key}/${round}`).shuffle(ids);
        const prev = last[key];
        if (order.length > 1 && order[0] === prev) {
          const first = order[0] as string;
          order[0] = order[1] as string;
          order[1] = first;
        }
        return order;
      };
      if (!st) {
        st = { order: reshuffle(0), i: 0, round: 0 };
        states.set(key, st);
      }
      if (st.i >= st.order.length) {
        st.round += 1;
        st.order = reshuffle(st.round);
        st.i = 0;
      }
      const id = st.order[st.i] as string;
      st.i += 1;
      last[key] = id;
      return list.find((v) => v.id === id) as LineVariant;
    },
    last: () => ({ ...last }),
  };
}
