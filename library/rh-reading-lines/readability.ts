/**
 * Readability per scene. The familiar-word list Spache needs is data the game supplies
 * (a published list; none ships here), so without it Spache is reported as not run.
 */

export interface SpacheResult {
  readonly grade: number;
  readonly words: number;
  readonly sentences: number;
  /** Distinct unfamiliar words. */
  readonly unfamiliar: number;
  readonly unfamiliarWords: readonly string[];
}

/**
 * The revised Spache formula (1974), for early-grade text:
 *   grade = 0.121 * (words per sentence) + 0.082 * (percent unfamiliar words) + 0.659
 * Each unfamiliar word counts once, however often it appears.
 * @param sentences each sentence as its words (numbers and names included)
 * @param isFamiliar whether a lowercase word counts as familiar
 */
export function spache(sentences: readonly (readonly string[])[], isFamiliar: (word: string) => boolean): SpacheResult {
  const counted = sentences.filter((s) => s.length > 0);
  const words = counted.reduce((sum, s) => sum + s.length, 0);
  if (words === 0) return { grade: 0, words: 0, sentences: 0, unfamiliar: 0, unfamiliarWords: [] };
  const unfamiliar = new Set<string>();
  for (const sentence of counted) for (const word of sentence) if (!isFamiliar(word.toLowerCase())) unfamiliar.add(word.toLowerCase());
  const grade = 0.121 * (words / counted.length) + 0.082 * ((100 * unfamiliar.size) / words) + 0.659;
  return { grade: round2(grade), words, sentences: counted.length, unfamiliar: unfamiliar.size, unfamiliarWords: [...unfamiliar].sort() };
}

export interface FleschKincaidResult {
  readonly grade: number;
  readonly words: number;
  readonly sentences: number;
  readonly syllables: number;
}

/**
 * Flesch-Kincaid grade level, for the later levels:
 *   grade = 0.39 * (words per sentence) + 11.8 * (syllables per word) - 15.59
 * Syllables are counted by a spelling rule of thumb (`syllables`). Numbers count as one syllable.
 */
export function fleschKincaid(sentences: readonly (readonly string[])[]): FleschKincaidResult {
  const counted = sentences.filter((s) => s.length > 0);
  const words = counted.reduce((sum, s) => sum + s.length, 0);
  if (words === 0) return { grade: 0, words: 0, sentences: 0, syllables: 0 };
  const total = counted.reduce((sum, s) => sum + s.reduce((n, w) => n + syllables(w), 0), 0);
  const grade = 0.39 * (words / counted.length) + 11.8 * (total / words) - 15.59;
  return { grade: round2(grade), words, sentences: counted.length, syllables: total };
}

/** Syllables in an English word, by rule of thumb: vowel groups, less a silent final e, at least one. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length === 0) return 1;
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups === null ? 1 : groups.length);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
