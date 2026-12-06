/**
 * Listen-back diff. Another AI (Gemini, in core.md's plan) transcribes each clip blind; this
 * compares each transcript with the line's text. Numbers must match exactly, in order, so
 * "7" in the text and "seven" in the transcript agree, and "third" never passes for "three".
 * Other word differences are listed for a person to judge. This module makes no transcripts.
 */

const SMALL: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Readonly<Record<string, number>> = { thousand: 1_000, million: 1_000_000 };
const ORDINALS: Readonly<Record<string, string>> = {
  first: 'one', second: 'two', third: 'three', fourth: 'four', fifth: 'five', sixth: 'six', seventh: 'seven', eighth: 'eight', ninth: 'nine',
  tenth: 'ten', eleventh: 'eleven', twelfth: 'twelve', thirteenth: 'thirteen', fourteenth: 'fourteen', fifteenth: 'fifteen',
  sixteenth: 'sixteen', seventeenth: 'seventeen', eighteenth: 'eighteen', nineteenth: 'nineteen',
  twentieth: 'twenty', thirtieth: 'thirty', fortieth: 'forty', fiftieth: 'fifty', sixtieth: 'sixty', seventieth: 'seventy',
  eightieth: 'eighty', ninetieth: 'ninety', hundredth: 'hundred', thousandth: 'thousand', millionth: 'million',
};
const SYMBOLS: Readonly<Record<string, string>> = { '+': ' plus ', '=': ' equals ', '−': ' minus ', '×': ' times ', '÷': ' divided by ' };

export function ordinalSuffix(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

type State = 'start' | 'unit' | 'teen' | 'tens' | 'tens-unit' | 'hundred' | 'after-hundred' | 'scale';

/** Reads one number phrase starting at `start` ("one hundred and one", "twenty-first"); null if none starts there. */
function readNumber(tokens: readonly string[], start: number): { text: string; end: number } | null {
  let total = 0;
  let group = 0;
  let state: State = 'start';
  let lastScale = Number.POSITIVE_INFINITY;
  let i = start;
  let ordinal = false;
  const next = (k: number): string => tokens[k] ?? '';
  const isSmallWord = (t: string): boolean => t in SMALL || t in TENS || (t in ORDINALS && (ORDINALS[t] ?? '') in { ...SMALL, ...TENS });

  if (next(i) === 'zero' || next(i) === 'zeroth') return { text: next(i) === 'zero' ? '0' : '0th', end: i + 1 };
  for (; i < tokens.length && !ordinal; i++) {
    let token = next(i);
    if (token in ORDINALS) {
      token = ORDINALS[token] ?? token;
      ordinal = true;
    }
    if (token === 'a' && state === 'start' && (next(i + 1) === 'hundred' || next(i + 1) in SCALES)) {
      group = 1;
      state = 'unit';
      continue;
    }
    if (token === 'and' && !ordinal && (state === 'hundred' || state === 'scale') && isSmallWord(next(i + 1))) continue;
    const small = SMALL[token];
    const tens = TENS[token];
    const scale = SCALES[token];
    if (small !== undefined && small < 10 && (state === 'start' || state === 'scale')) {
      group = small;
      state = 'unit';
    } else if (small !== undefined && (state === 'start' || state === 'scale')) {
      group = small;
      state = 'teen';
    } else if (tens !== undefined && (state === 'start' || state === 'scale')) {
      group = tens;
      state = 'tens';
    } else if (small !== undefined && small < 10 && state === 'tens') {
      group += small;
      state = 'tens-unit';
    } else if (token === 'hundred' && state === 'unit') {
      group *= 100;
      state = 'hundred';
    } else if (small !== undefined && state === 'hundred') {
      group += small;
      state = 'after-hundred';
    } else if (tens !== undefined && state === 'hundred') {
      group += tens;
      state = 'tens';
    } else if (scale !== undefined && state !== 'start' && state !== 'scale' && scale < lastScale && group > 0) {
      total += group * scale;
      group = 0;
      lastScale = scale;
      state = 'scale';
    } else {
      if (ordinal) ordinal = false;
      break;
    }
  }
  if (state === 'start') return null;
  const value = total + group;
  return { text: ordinal ? `${value}${ordinalSuffix(value)}` : String(value), end: i };
}

/** Lower-case words with every number as digits ("Seven and three make ten." → seven→7 …). Audio tags are dropped. */
export function normalizeForDiff(text: string): string[] {
  let t = text.replace(/\[[^\]]*\]/g, ' ').replace(/[’‘]/g, "'").toLowerCase();
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');
  for (const [symbol, word] of Object.entries(SYMBOLS)) t = t.split(symbol).join(word);
  t = t.replace(/[-‐‑–—]/g, ' ');
  t = t.replace(/[^\p{L}\p{N}'\s]/gu, ' ').replace(/(^|\s)'+|'+(?=\s|$)/g, ' ');
  const raw = t.split(/\s+/).filter((w) => w !== '');
  const out: string[] = [];
  for (let i = 0; i < raw.length; ) {
    const number = readNumber(raw, i);
    if (number !== null) {
      out.push(number.text);
      i = number.end;
    } else {
      out.push(raw[i] ?? '');
      i++;
    }
  }
  return out;
}

export function numbersIn(tokens: readonly string[]): string[] {
  return tokens.filter((t) => /^\d+(st|nd|rd|th)?$/.test(t));
}

export interface DiffOp {
  readonly op: 'same' | 'missing' | 'extra' | 'changed';
  readonly expected: string | null;
  readonly heard: string | null;
}

/**
 * A word-level diff from the expected words to the heard ones: the longest run of matching
 * words is kept, and between two matches, words missing and words extra are paired up as
 * "changed" ("3" heard as "4").
 */
export function diffTokens(expected: readonly string[], heard: readonly string[]): DiffOp[] {
  const n = expected.length;
  const m = heard.length;
  // lcs[i][j]: longest common subsequence of expected[i..] and heard[j..].
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const at = (i: number, j: number): number => lcs[i]?.[j] ?? 0;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      (lcs[i] as number[])[j] = expected[i] === heard[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const ops: DiffOp[] = [];
  let missing: string[] = [];
  let extra: string[] = [];
  const flush = (): void => {
    const pairs = Math.min(missing.length, extra.length);
    for (let k = 0; k < pairs; k++) ops.push({ op: 'changed', expected: missing[k] ?? null, heard: extra[k] ?? null });
    for (const e of missing.slice(pairs)) ops.push({ op: 'missing', expected: e, heard: null });
    for (const h of extra.slice(pairs)) ops.push({ op: 'extra', expected: null, heard: h });
    missing = [];
    extra = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    const e = expected[i];
    const h = heard[j];
    if (i < n && j < m && e === h) {
      flush();
      ops.push({ op: 'same', expected: e ?? null, heard: h ?? null });
      i++;
      j++;
    } else if (j >= m || (i < n && at(i + 1, j) >= at(i, j + 1))) {
      missing.push(e ?? '');
      i++;
    } else {
      extra.push(h ?? '');
      j++;
    }
  }
  flush();
  return ops;
}

export interface ListenResult {
  readonly id: string;
  /** Every number heard, in order, equals every number in the text. */
  readonly numbersMatch: boolean;
  /** Every word matches too. */
  readonly wordsMatch: boolean;
  readonly expectedNumbers: readonly string[];
  readonly heardNumbers: readonly string[];
  readonly differences: readonly DiffOp[];
}

export function compareTranscript(id: string, expectedText: string, transcript: string): ListenResult {
  const expected = normalizeForDiff(expectedText);
  const heard = normalizeForDiff(transcript);
  const expectedNumbers = numbersIn(expected);
  const heardNumbers = numbersIn(heard);
  const ops = diffTokens(expected, heard);
  return {
    id,
    numbersMatch: expectedNumbers.length === heardNumbers.length && expectedNumbers.every((x, k) => x === heardNumbers[k]),
    wordsMatch: ops.every((o) => o.op === 'same'),
    expectedNumbers,
    heardNumbers,
    differences: ops.filter((o) => o.op !== 'same'),
  };
}

export function describeDifference(op: DiffOp): string {
  if (op.op === 'missing') return `missing "${op.expected}"`;
  if (op.op === 'extra') return `extra "${op.heard}"`;
  return `"${op.expected}" heard as "${op.heard}"`;
}

/** Reads a transcripts file: {"<id>": "<transcript>"} or [{"id": ..., "transcript": ...}]. */
export function readTranscripts(input: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (Array.isArray(input)) {
    for (const [i, row] of input.entries()) {
      const r = row as Record<string, unknown> | null;
      const text = r?.transcript ?? r?.text;
      if (typeof r?.id !== 'string' || typeof text !== 'string') throw new Error(`transcripts[${i}] needs an id and a transcript`);
      map.set(r.id, text);
    }
    return map;
  }
  if (typeof input === 'object' && input !== null) {
    for (const [id, text] of Object.entries(input)) {
      if (typeof text !== 'string') throw new Error(`the transcript for "${id}" must be a string`);
      map.set(id, text);
    }
    return map;
  }
  throw new Error('transcripts must be an object of id to transcript, or a list of {id, transcript}');
}
