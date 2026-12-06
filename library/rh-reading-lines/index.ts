/**
 * Lines as data and the line checker at different reading levels.
 * Plain TypeScript: no engine, no DOM, no file system. Tools load the rules data
 * (levels.json, words.json and items.json) and lines files, and pass them in.
 *
 *   const checker = createChecker({ levels, words, items, game });
 *   const report = checker.checkFiles([{ name: "lesson-1.lines.json", data }]);
 *   report.ok; report.lines[0].levels.firstWords; report.levels;
 */
export { createChecker, findingsOf, type Checker, type CheckerOptions, type FileInput, type RulesData } from "./check.ts";
export { formatReport, type FormatOptions } from "./format.ts";
export { answerFields, describeWhen, itemInfo, partStatus, type ItemInfo, type PartStatus } from "./items.ts";
export { fleschKincaid, spache, syllables, type FleschKincaidResult, type SpacheResult } from "./readability.ts";
export { lens, levelText, renderLevel, renderStrip, voiceText, type LensRow, type ShownElement, type ShownFrame } from "./render.ts";
export {
  MATH_SYMBOLS,
  MINUS,
  SLOT,
  captionsOf,
  fillSlots,
  findSymbols,
  normalize,
  runValues,
  slotsIn,
  spaceSymbols,
  splitSentences,
  tokenize,
  type CaptionShape,
  type SlotUse,
  type SymbolHit,
  type Token,
  type TokenKind,
} from "./text.ts";
export { LEVEL_IDS, parseGame, validateGame, validateLine, validateLinesFile, type Issue } from "./validate.ts";
export {
  ENDINGS,
  LevelWords,
  buildLevelWords,
  compilePattern,
  matchPhrases,
  nameOf,
  nounForms,
  patternAllows,
  sameNoun,
  splitEntries,
  stems,
  type CompiledPattern,
  type Phrase,
  type WordSource,
} from "./words.ts";
export type * from "./types.ts";
