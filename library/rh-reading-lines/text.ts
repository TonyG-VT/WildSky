/**
 * Splitting line text into captions, sentences and tokens, and finding slots, runs and
 * math symbols. Purely lexical: it sees punctuation and spelling, not grammar.
 */
import type { Captions } from "./types.ts";

/** "{start}" names an item field; "{firstHop..sum}" counts from one field to another. */
export const SLOT = /^\{([A-Za-z_][A-Za-z0-9_]*)(?:\.\.([A-Za-z_][A-Za-z0-9_]*))?\}$/;
const SLOT_IN_TEXT = /\{([A-Za-z_][A-Za-z0-9_]*)(?:\.\.([A-Za-z_][A-Za-z0-9_]*))?\}/g;

/** The math symbols the level table lists (levels.json `symbols`), as a default for the helpers here. */
export const MATH_SYMBOLS: readonly string[] = ["+", "−", "=", "☐", "□", "×", "÷", "<", ">"];
/** The minus a hyphen or en dash between numbers stands for. */
export const MINUS = "−";

const OPENERS = `"'([`;
const CLOSERS = `"')]`;
const TERMINAL = ".!?…";

export function captionsOf(text: Captions): string[] {
  return typeof text === "string" ? [text] : [...text];
}

/** Curly quotes and apostrophes to straight ones, odd spaces to plain ones, runs of spaces to one. */
export function normalize(text: string): string {
  return text
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[   ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CaptionShape {
  /** The caption's sentences, in order, each with its closing punctuation. */
  readonly sentences: string[];
  /** The last sentence ends in . ! or ? (with any closing quotes). */
  readonly closed: boolean;
  /** The caption has an ellipsis outside a slot: the mark of a chopped line. */
  readonly chopped: boolean;
}

/** Splits a caption into sentences at . ! ? and …, never inside a slot ("{firstHop..sum}"). */
export function splitSentences(caption: string): CaptionShape {
  const text = normalize(caption);
  const sentences: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && TERMINAL.includes(c)) {
      let j = i + 1;
      while (j < text.length && TERMINAL.includes(text[j] as string)) j++;
      while (j < text.length && CLOSERS.includes(text[j] as string)) j++;
      sentences.push(text.slice(start, j).trim());
      start = j;
      i = j - 1;
    }
  }
  const rest = text.slice(start).trim();
  if (rest.length > 0) sentences.push(rest);
  const kept = sentences.filter((s) => /[\p{L}\p{N}{]/u.test(s) || sentences.length === 1);
  const last = kept[kept.length - 1] ?? "";
  const outside = text.replace(SLOT_IN_TEXT, "#");
  return {
    sentences: kept,
    closed: /[.!?]["')\]]*$/.test(last) && !/(\.\.|…)["')\]]*$/.test(last),
    chopped: /\.\.|…/.test(outside),
  };
}

export type TokenKind = "word" | "slot" | "run" | "number" | "symbol" | "bad-slot";

export interface Token {
  /** As written, with punctuation. */
  readonly raw: string;
  /** Without leading and trailing punctuation. */
  readonly core: string;
  readonly kind: TokenKind;
  /** A slot's field, or a run's first field. */
  readonly field?: string;
  /** A run's last field. */
  readonly to?: string;
}

/**
 * Puts spaces around math symbols outside slots, so "{a}+{b}" is three tokens. A hyphen or
 * en dash counts as minus when it stands between numbers, slots or boxes ("{a} - {b}",
 * "7-3"), never between words ("big-top", "Ta-da") or as a dash in prose.
 */
export function spaceSymbols(text: string, symbols: readonly string[] = MATH_SYMBOLS): string {
  const boxes = symbols.filter((s) => s !== "+" && s !== "−" && s !== "=" && s !== "×" && s !== "÷" && s !== "<" && s !== ">");
  const isNumberEdge = (ch: string | undefined, side: "before" | "after"): boolean =>
    ch !== undefined && (/[0-9]/.test(ch) || (side === "before" ? ch === "}" : ch === "{") || boxes.includes(ch));
  let out = "";
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "{") depth++;
    if (c === "}") depth = Math.max(0, depth - 1);
    if (depth > 0 || c === "}" || c === "{") {
      out += c;
      continue;
    }
    if (symbols.includes(c)) {
      out += ` ${c} `;
      continue;
    }
    if (c === "-" || c === "–") {
      let b = i - 1;
      while (b >= 0 && text[b] === " ") b--;
      let a = i + 1;
      while (a < text.length && text[a] === " ") a++;
      if (isNumberEdge(text[b], "before") && isNumberEdge(text[a], "after")) {
        out += ` ${MINUS} `;
        continue;
      }
    }
    out += c;
  }
  return out;
}

const LEADING = new RegExp(`^[${escapeClass(OPENERS)}]+`, "u");
const TRAILING = new RegExp(`[.,!?;:…${escapeClass(CLOSERS)}]+$`, "u");

function escapeClass(chars: string): string {
  return chars.replace(/[\]\\^-]/g, "\\$&");
}

/** Splits a sentence into tokens. Words, numbers, slots and runs each count as words; symbols do not. */
export function tokenize(sentence: string, symbols: readonly string[] = MATH_SYMBOLS): Token[] {
  const tokens: Token[] = [];
  const all = symbols.includes(MINUS) ? symbols : [...symbols, MINUS];
  for (const raw of normalize(spaceSymbols(normalize(sentence), all)).split(" ")) {
    if (raw.length === 0) continue;
    const core = raw.replace(LEADING, "").replace(TRAILING, "");
    if (core.length === 0) continue;
    const slot = SLOT.exec(core);
    if (slot !== null) {
      const field = slot[1] as string;
      tokens.push(slot[2] === undefined ? { raw, core, kind: "slot", field } : { raw, core, kind: "run", field, to: slot[2] });
    } else if (/[{}]/.test(core)) tokens.push({ raw, core, kind: "bad-slot" });
    else if (all.includes(core)) tokens.push({ raw, core, kind: "symbol" });
    else if (/[0-9]/.test(core)) tokens.push({ raw, core, kind: "number" });
    else if (/\p{L}/u.test(core)) tokens.push({ raw, core, kind: "word" });
    // punctuation alone, such as a dash in prose, is not a token
  }
  return tokens;
}

export interface SymbolHit {
  readonly symbol: string;
  readonly index: number;
}

/** The math symbols in a text, in order (a hyphen or en dash between numbers reported as "−"). */
export function findSymbols(text: string, symbols: readonly string[] = MATH_SYMBOLS): SymbolHit[] {
  const all = symbols.includes(MINUS) ? symbols : [...symbols, MINUS];
  const spaced = spaceSymbols(normalize(text), all);
  const hits: SymbolHit[] = [];
  let depth = 0;
  for (let i = 0; i < spaced.length; i++) {
    const c = spaced[i] as string;
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && all.includes(c)) hits.push({ symbol: c, index: i });
  }
  return hits;
}

export interface SlotUse {
  readonly field: string;
  /** For a run: its last field. */
  readonly to?: string;
}

/** The slots and runs in a text, in order. */
export function slotsIn(text: string): SlotUse[] {
  const out: SlotUse[] = [];
  for (const m of text.matchAll(SLOT_IN_TEXT)) {
    const field = m[1] as string;
    out.push(m[2] === undefined ? { field } : { field, to: m[2] });
  }
  return out;
}

/** The numbers a run says: from `from` to `to`, counting down when `to` is smaller. */
export function runValues(from: number, to: number): number[] {
  const step = to >= from ? 1 : -1;
  const out: number[] = [];
  for (let n = from; step > 0 ? n <= to : n >= to; n += step) out.push(n);
  return out;
}

/** Fills slots and runs with values ("7, 8, 9" for a run). A slot with no value is left as it is. */
export function fillSlots(text: string, values: Readonly<Record<string, number>>): string {
  return text.replace(SLOT_IN_TEXT, (whole, field: string, to: string | undefined) => {
    const a = values[field];
    if (to === undefined) return a === undefined ? whole : String(a);
    const b = values[to];
    return a === undefined || b === undefined ? whole : runValues(a, b).join(", ");
  });
}
