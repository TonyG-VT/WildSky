/**
 * Which words each level allows: its sight-word lists, decodable patterns and word
 * endings, cumulative down the level table, plus multi-word entries matched as phrases.
 */
import type { Ending, GameConfig, LevelId, LevelTable, WordData, WordPattern } from "./types.ts";

export type WordSource =
  | { readonly kind: "list"; readonly name: string }
  | { readonly kind: "pattern"; readonly name: string }
  | { readonly kind: "name" }
  | { readonly kind: "icon" }
  | { readonly kind: "math" }
  | { readonly kind: "declared" }
  | { readonly kind: "ending"; readonly ending: Ending; readonly base: string; readonly from: WordSource }
  | { readonly kind: "parts"; readonly parts: readonly string[] };

export const ENDINGS: readonly Ending[] = ["s", "es", "ed", "ing", "er", "est", "ly"];

export interface CompiledPattern {
  readonly name: string;
  readonly regex: RegExp;
  readonly exceptions: ReadonlySet<string>;
}

export interface Phrase {
  /** The phrase's words, lowercased unless case-sensitive. */
  readonly words: readonly string[];
  readonly source: WordSource;
  readonly caseSensitive: boolean;
}

export function compilePattern(name: string, pattern: WordPattern): CompiledPattern {
  return { name, regex: new RegExp(pattern.regex, "u"), exceptions: new Set((pattern.exceptions ?? []).map((w) => w.toLowerCase())) };
}

/** A pattern allows a lowercase word that matches it and is not one of its exceptions. */
export function patternAllows(pattern: CompiledPattern, lower: string): boolean {
  return pattern.regex.test(lower) && !pattern.exceptions.has(lower);
}

/** The words one level allows from its lists, patterns and endings (names, icons and math words are the checker's). */
export class LevelWords {
  readonly level: LevelId;
  /** List names in effect, in table order. */
  readonly lists: readonly string[];
  readonly patterns: readonly CompiledPattern[];
  /** Endings in effect, such as "s" for "sits". */
  readonly endings: readonly Ending[];
  /** Multi-word list entries. */
  readonly phrases: readonly Phrase[];
  private readonly words: ReadonlyMap<string, string>;

  constructor(level: LevelId, lists: readonly string[], words: ReadonlyMap<string, string>, patterns: readonly CompiledPattern[], endings: readonly Ending[], phrases: readonly Phrase[]) {
    this.level = level;
    this.lists = lists;
    this.words = words;
    this.patterns = patterns;
    this.endings = endings;
    this.phrases = phrases;
  }

  /** Where a word is allowed from by this level's lists or patterns, as written (no endings). Case does not matter. */
  direct(word: string): WordSource | undefined {
    const lower = word.toLowerCase();
    const list = this.words.get(lower);
    if (list !== undefined) return { kind: "list", name: list };
    const pattern = this.patterns.find((p) => patternAllows(p, lower));
    return pattern === undefined ? undefined : { kind: "pattern", name: pattern.name };
  }

  /** `direct`, or a listed or patterned base word with one of this level's endings ("sits", "hiding"). */
  lookup(word: string): WordSource | undefined {
    const found = this.direct(word);
    if (found !== undefined) return found;
    for (const ending of this.endings) {
      for (const base of stems(word.toLowerCase(), ending)) {
        const from = this.direct(base);
        if (from !== undefined) return { kind: "ending", ending, base, from };
      }
    }
    return undefined;
  }

  get size(): number {
    return this.words.size;
  }
}

/**
 * Builds each text level's allowed words from the word data. With `cumulative`, a level
 * allows every list, pattern and ending of the levels above it in the table too. Throws
 * if a played text level has no word data, or names a list or pattern that does not exist.
 */
export function buildLevelWords(table: LevelTable, data: WordData, game: GameConfig = {}, played?: ReadonlySet<LevelId>): Map<LevelId, LevelWords> {
  const out = new Map<LevelId, LevelWords>();
  const lists: string[] = [];
  const patterns: string[] = [];
  const endings: Ending[] = [];
  for (const level of table.levels) {
    if (level.kind !== "text") continue;
    if (!table.cumulative) {
      lists.length = 0;
      patterns.length = 0;
      endings.length = 0;
    }
    const spec = data.levels[level.id];
    const isPlayed = played === undefined ? level.active : played.has(level.id);
    if (spec === undefined) {
      if (isPlayed) throw new Error(`word data has no entry for the played level "${level.id}"`);
      continue;
    }
    for (const name of spec.lists) if (!lists.includes(name)) lists.push(name);
    for (const name of spec.patterns ?? []) if (!patterns.includes(name)) patterns.push(name);
    for (const ending of spec.endings ?? []) {
      if (!ENDINGS.includes(ending)) throw new Error(`word data: level "${level.id}" names an unknown ending "${String(ending)}" (${ENDINGS.join(", ")})`);
      if (!endings.includes(ending)) endings.push(ending);
    }

    const words = new Map<string, string>();
    const phrases: Phrase[] = [];
    for (const name of lists) {
      const list = data.lists[name];
      if (list === undefined) throw new Error(`word data: level "${level.id}" names a list "${name}" that does not exist`);
      for (const entry of [...list.words, ...(game.words?.[name] ?? [])]) {
        const parts = entry.trim().split(/\s+/);
        if (parts.length > 1) phrases.push({ words: parts.map((p) => p.toLowerCase()), source: { kind: "list", name }, caseSensitive: false });
        else if (parts[0] !== undefined && parts[0] !== "" && !words.has(parts[0].toLowerCase())) words.set(parts[0].toLowerCase(), name);
      }
    }
    const compiled: CompiledPattern[] = [];
    for (const name of patterns) {
      const pattern = data.patterns?.[name];
      if (pattern === undefined) throw new Error(`word data: level "${level.id}" names a pattern "${name}" that does not exist`);
      compiled.push(compilePattern(name, pattern));
    }
    out.set(level.id, new LevelWords(level.id, [...lists], words, compiled, [...endings], phrases));
  }
  for (const name of Object.keys(game.words ?? {})) {
    if (data.lists[name] === undefined) throw new Error(`game config: words.${name} names a list that does not exist (${Object.keys(data.lists).join(", ")})`);
  }
  return out;
}

const VOWELS = /[aeiouy]/;
/**
 * One short vowel closed by one consonant (not w, x or y), as in "hop": such a word doubles
 * its last letter before -ing, -ed, -er and -est ("hopping"), so "hiding" is never "hid" + ing.
 */
const DOUBLES = /^[^aeiouy]*[aeiou][bcdfghjklmnpqrstvz]$/;

/** The base words a word could be with one ending, most likely first ("hopping": hop; "hiding": hide, never hid; "babies": baby). */
export function stems(word: string, ending: Ending): string[] {
  const w = word.toLowerCase();
  const out: string[] = [];
  const add = (s: string): void => {
    if (s.length >= 2 && VOWELS.test(s) && s !== w && !out.includes(s)) out.push(s);
  };
  /** The stem as it is, unless it is a word that would have doubled its last letter. */
  const plain = (s: string): void => {
    if (!DOUBLES.test(s)) add(s);
  };
  const undouble = (s: string): void => {
    const n = s.length;
    if (n >= 3 && s[n - 1] === s[n - 2] && /[bdfgklmnprtvz]/.test(s[n - 1] as string)) add(s.slice(0, -1));
  };
  switch (ending) {
    case "s":
      if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("'s")) add(w.slice(0, -1));
      break;
    case "es":
      if (w.endsWith("ies")) add(`${w.slice(0, -3)}y`);
      if (w.endsWith("es")) add(w.slice(0, -2));
      break;
    case "ed":
    case "er": {
      const suffix = ending;
      if (!w.endsWith(suffix)) break;
      const s = w.slice(0, -2);
      if (s.endsWith("i")) add(`${s.slice(0, -1)}y`);
      plain(s);
      add(`${s}e`);
      undouble(s);
      break;
    }
    case "est": {
      if (!w.endsWith("est")) break;
      const s = w.slice(0, -3);
      if (s.endsWith("i")) add(`${s.slice(0, -1)}y`);
      plain(s);
      add(`${s}e`);
      undouble(s);
      break;
    }
    case "ing": {
      if (!w.endsWith("ing")) break;
      const s = w.slice(0, -3);
      plain(s);
      add(`${s}e`);
      undouble(s);
      break;
    }
    case "ly":
      if (w.endsWith("ily")) add(`${w.slice(0, -3)}y`);
      if (w.endsWith("ly")) add(w.slice(0, -2));
      break;
  }
  return out;
}

/**
 * Marks the tokens of a sentence that are part of a phrase, longest phrase first.
 * Returns, for each token, the phrase it is part of, or undefined.
 */
export function matchPhrases(cores: readonly string[], phrases: readonly Phrase[]): Array<Phrase | undefined> {
  const out: Array<Phrase | undefined> = cores.map(() => undefined);
  const sorted = [...phrases].sort((a, b) => b.words.length - a.words.length);
  for (let i = 0; i < cores.length; i++) {
    if (out[i] !== undefined) continue;
    for (const phrase of sorted) {
      const n = phrase.words.length;
      if (i + n > cores.length) continue;
      const same = phrase.words.every((w, k) => {
        const c = cores[i + k] as string;
        if (k === n - 1 && phrase.source.kind === "name") return nameOf(c, new Set([w])) !== undefined;
        return phrase.caseSensitive ? c === w : c.toLowerCase() === w;
      });
      if (same) {
        for (let k = 0; k < n; k++) out[i + k] = phrase;
        break;
      }
    }
  }
  return out;
}

/** Splits entries into single words (lowercased unless case-sensitive) and phrases. */
export function splitEntries(entries: readonly string[], source: WordSource, caseSensitive = false): { singles: Set<string>; phrases: Phrase[] } {
  const singles = new Set<string>();
  const phrases: Phrase[] = [];
  for (const entry of entries) {
    const parts = entry.trim().split(/\s+/).filter((p) => p.length > 0);
    if (parts.length > 1) phrases.push({ words: caseSensitive ? parts : parts.map((p) => p.toLowerCase()), source, caseSensitive });
    else if (parts[0] !== undefined) singles.add(caseSensitive ? parts[0] : parts[0].toLowerCase());
  }
  return { singles, phrases };
}

/** The name a word is, allowing a possessive ("Sam's", "Twins'"), or undefined. Case matters. */
export function nameOf(core: string, names: ReadonlySet<string>): string | undefined {
  if (names.has(core)) return core;
  if (core.endsWith("'s") && names.has(core.slice(0, -2))) return core.slice(0, -2);
  if (core.endsWith("'") && names.has(core.slice(0, -1))) return core.slice(0, -1);
  return undefined;
}

/** A noun as written and with a plural or possessive ending taken off, lowercased: "seats" gives seats, seat. */
export function nounForms(word: string): string[] {
  const w = word.toLowerCase();
  const out = [w];
  const add = (s: string): void => {
    if (s.length > 0 && !out.includes(s)) out.push(s);
  };
  if (w.endsWith("'s")) add(w.slice(0, -2));
  if (w.endsWith("'")) add(w.slice(0, -1));
  const base = out[out.length - 1] as string;
  if (base.endsWith("ies")) add(`${base.slice(0, -3)}y`);
  if (base.endsWith("es")) add(base.slice(0, -2));
  if (base.endsWith("s") && !base.endsWith("ss")) add(base.slice(0, -1));
  return out;
}

/** Whether two noun spellings are the same noun, up to a plural or possessive ending. */
export function sameNoun(a: string, b: string): boolean {
  const fa = nounForms(a);
  const fb = nounForms(b);
  return fa.some((x) => fb.includes(x));
}
