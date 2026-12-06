/**
 * The line checker: the shared table of word rules, applied to every
 * line at every played level, with findings per line and per level. Every rule's
 * severity comes from the table's data (lengths are warnings, never cuts).
 */
import { answerFields, conditionParams, describeSpec, describeWhen, itemInfo, type ItemInfo } from "./items.ts";
import { fleschKincaid, spache } from "./readability.ts";
import { MINUS, SLOT, captionsOf, findSymbols, normalize, splitSentences, tokenize, type Token } from "./text.ts";
import { validateLinesFile, parseGame, type Issue } from "./validate.ts";
import { ENDINGS, buildLevelWords, matchPhrases, nameOf, sameNoun, splitEntries, stems, type LevelWords, type Phrase, type WordSource } from "./words.ts";
import type {
  Finding,
  GameConfig,
  ItemTable,
  LevelId,
  LevelRule,
  LevelSummary,
  LevelTable,
  Line,
  LineReport,
  PictureElement,
  PictureLevel,
  Report,
  SceneReadability,
  Severity,
  TextLevel,
  WordData,
} from "./types.ts";

export interface RulesData {
  /** levels.json */
  readonly levels: LevelTable;
  /** words.json */
  readonly words: WordData;
  /** items.json */
  readonly items: ItemTable;
}

export interface CheckerOptions extends RulesData {
  /** What this game's lines may use (game.schema.json). */
  readonly game?: unknown;
}

export interface FileInput {
  readonly name?: string;
  readonly data: unknown;
}

export interface Checker {
  /** The level table with this game's played levels marked active. */
  readonly table: LevelTable;
  /** The levels this game plays, in table order. */
  readonly played: readonly LevelRule[];
  readonly game: GameConfig;
  /** Checks one line (no readability, which is per scene, and no duplicate ids). */
  checkLine(line: Line): LineReport;
  /** Checks typed lines together: per line, per level, readability per scene, duplicate ids. */
  checkLines(lines: readonly Line[], file?: string): Report;
  /** Checks lines files as parsed JSON, reporting shape problems as schema findings. */
  checkFiles(files: readonly FileInput[]): Report;
  /** Why a word is allowed at a level by the game's names, math words or icons, or the level's word data; or undefined. */
  wordSource(word: string, level: LevelId): WordSource | undefined;
  /** The level with this id, name or alias ("First Sentences" and "Emergent" are First Words). */
  resolveLevel(nameOrId: string): LevelRule | undefined;
}

const NO_SCENE = "(no scene)";
const lower = (w: string): string => w.toLowerCase();
const braces = (fields: Iterable<string>): string => [...fields].map((f) => `{${f}}`).join(", ");
const quoteList = (items: Iterable<string>): string => [...items].map((s) => `"${s}"`).join(", ");

type Where = Omit<Partial<Finding>, "rule" | "severity" | "message" | "line">;

interface Inspection {
  readonly report: LineReport;
  /** Each played text level's sentences as words, for readability. */
  readonly sentences: Map<LevelId, string[][]>;
}

/** True when a word in the text is the target word, up to a plural, possessive or ending. */
function wordMatches(textWord: string, target: string): boolean {
  const a = lower(textWord);
  const b = lower(target);
  return a === b || sameNoun(a, b) || ENDINGS.some((e) => stems(a, e).includes(b));
}

/** True when the target phrase (or word) occurs in the sentences. */
function hasPhrase(sentences: readonly (readonly string[])[], target: string): boolean {
  const words = target.trim().split(/\s+/);
  return sentences.some((cores) => {
    for (let i = 0; i + words.length <= cores.length; i++) {
      if (words.every((w, k) => wordMatches(cores[i + k] as string, w))) return true;
    }
    return false;
  });
}

function isTextLevel(entry: unknown): entry is TextLevel {
  return typeof entry === "object" && entry !== null && "text" in entry;
}

function isPictureLevel(entry: unknown): entry is PictureLevel {
  return typeof entry === "object" && entry !== null && "strip" in entry;
}

function checkRules(rules: RulesData): void {
  const ids = new Set<string>();
  for (const level of rules.levels.levels) {
    if (ids.has(level.id)) throw new Error(`level table: the id "${level.id}" is used twice`);
    ids.add(level.id);
  }
  for (const level of rules.levels.levels) {
    if (level.kind === "picture" && level.voiceFrom !== undefined) {
      const from = rules.levels.levels.find((l) => l.id === level.voiceFrom);
      if (from === undefined || from.kind !== "text") throw new Error(`level table: ${level.name} plays "${level.voiceFrom}", which is not a text level`);
    }
  }
  for (const [rule, severity] of Object.entries(rules.levels.severity)) {
    if (severity !== "error" && severity !== "warning" && severity !== "info") throw new Error(`level table: severity of "${rule}" is "${String(severity)}"`);
  }
  for (const [key, mode] of Object.entries(rules.items.modes)) {
    if (!Array.isArray(mode.parts) || mode.parts.length === 0) throw new Error(`item table: ${key} has no parts`);
  }
}

export function createChecker(options: CheckerOptions): Checker {
  checkRules(options);
  const game = parseGame(options.game ?? {});
  const source = options.levels;
  const known = new Set(source.levels.map((l) => l.id));
  for (const id of game.levels ?? []) if (!known.has(id)) throw new Error(`game config: levels names "${id}", which is not in the level table`);
  const playedIds = new Set(game.levels ?? source.levels.filter((l) => l.active).map((l) => l.id));
  const table: LevelTable = { ...source, levels: source.levels.map((l) => ({ ...l, active: playedIds.has(l.id) })) };
  const byId = new Map(table.levels.map((l) => [l.id, l]));
  const played = table.levels.filter((l) => l.active);
  const textLevels = played.filter((l) => l.kind === "text");
  const pictureLevels = played.filter((l) => l.kind === "picture");
  for (const p of pictureLevels) {
    if (p.voiceFrom !== undefined && !textLevels.some((l) => l.id === p.voiceFrom)) {
      throw new Error(`${p.name} plays the ${byId.get(p.voiceFrom)?.name ?? p.voiceFrom} recording, so the game must play that level too`);
    }
  }
  const words = buildLevelWords(table, options.words, game, playedIds);
  const items = options.items;

  const every = new Set(table.everyLevel);
  const symbols = table.symbols.includes(MINUS) ? [...table.symbols] : [...table.symbols, MINUS];
  const gameNames = new Set(game.names ?? []);
  const gameMath = splitEntries(game.mathWords ?? [], { kind: "math" });
  const gameIcons = new Set((game.icons ?? []).map(lower));
  const taught = game.taughtSymbols === undefined ? undefined : new Set(game.taughtSymbols.map((s) => (s === "-" ? MINUS : s)));
  const pictures = game.pictures === undefined ? undefined : new Set(game.pictures);
  const speakers = game.speakers === undefined ? undefined : new Set(game.speakers);
  const intents = game.intents === undefined ? undefined : new Set(game.intents);
  const numberWords = new Set(table.numberWords.map(lower));
  const storyIntents = new Set(table.story.intents);
  const storySymbols = new Set(table.story.symbols.map((s) => (s === "-" ? MINUS : s)));
  const symbolWords = new Set(table.story.symbolWords.map(lower));
  const readFirst = new Set(table.readFirst.intents);
  const danglingEnds = new Set(table.sentences.danglingEnds.map(lower));
  const spacheWords = game.spacheWords === undefined ? undefined : new Set(game.spacheWords.map(lower));
  const severityOf = (rule: string): Severity => table.severity[rule] ?? "error";
  const pictureLevel = pictureLevels[0];

  const make = (rule: string, message: string, where: Where = {}, line?: string): Finding => ({
    rule,
    severity: severityOf(rule),
    message,
    ...(line === undefined ? {} : { line }),
    ...where,
  });

  function textOf(line: Line, level: LevelId): TextLevel | undefined {
    const own = line.levels?.[level];
    if (isTextLevel(own)) return own;
    return line.everyLevel;
  }

  function inspect(line: Line): Inspection {
    const general: Finding[] = [];
    const perLevel: Record<LevelId, Finding[]> = {};
    for (const l of played) perLevel[l.id] = [];
    const add = (rule: string, message: string, where: Where = {}): void => {
      const f = make(rule, message, where, line.id);
      if (f.level === undefined) general.push(f);
      else (perLevel[f.level] ??= []).push(f);
    };

    const inv = line.invariants ?? {};
    const isStory = storyIntents.has(line.intent);
    const fields = new Set(line.item?.fields ?? []);
    const notNumbers = new Set((line.notNumbers ?? []).map(lower));
    const asWritten = new Set(line.asWritten ?? []);
    const lineNames = new Set(inv.names ?? []);
    const allNames = new Set([...gameNames, ...lineNames]);
    const namePhrases = every.has("names") ? splitEntries([...allNames].filter((n) => /\s/.test(n)), { kind: "name" }, true).phrases : [];
    const lineMath = splitEntries(inv.mathWords ?? [], { kind: "math" });
    const mathSingles = new Set([...gameMath.singles, ...lineMath.singles]);
    const mathPhrases = [...gameMath.phrases, ...lineMath.phrases];
    const lineIcons = (line.icons ?? []).map(lower);

    // ---- Who speaks, what the line does ----
    if (speakers !== undefined && !speakers.has(line.speaker)) add("speaker-unknown", `the speaker "${line.speaker}" is not one of the game's speakers (${[...speakers].join(", ")})`);
    if (intents !== undefined && !intents.has(line.intent)) add("intent-unknown", `the intent "${line.intent}" is not one of the game's intents (${[...intents].join(", ")})`);

    // ---- The item and what never changes ----
    let info: ItemInfo | undefined;
    if (line.item !== undefined) {
      info = itemInfo(items, line.item);
      const mode = info.mode;
      if (mode === undefined) {
        add("unknown-mode", `MathCore has no mode ${info.key} in the item table (${Object.keys(items.modes).join(", ")})`);
      } else {
        for (const f of line.item.fields) {
          if (info.extra.has(f) || info.always.has(f)) continue;
          const when = info.sometimes.get(f);
          const params = conditionParams(mode, f);
          if (when !== undefined) {
            const allows = describeSpec(mode, line.item.spec, params);
            if (line.item.spec !== undefined) add("field-not-on-every-item", `"${f}" is only on ${info.key} items with ${when}, and this line's spec allows ${allows}`);
            else add("field-maybe-missing", `"${f}" is only on ${info.key} items with ${when}; the line has no item.spec, so it could get ${allows}`);
          } else if (info.all.includes(f)) {
            const parts = mode.parts.filter((p) => p.fields.includes(f)).map((p) => describeWhen(p.when));
            add("not-an-item-field", `"${f}" is never on ${info.key} items with ${describeSpec(mode, line.item.spec, params)}: it comes only with ${parts.join(" or ")}`);
          } else {
            add("not-an-item-field", `${info.key} items have no field "${f}" (they have ${info.all.join(", ")}${info.extra.size > 0 ? `; extra: ${[...info.extra].join(", ")}` : ""})`);
          }
        }
        if (inv.op !== undefined) {
          const op = inv.op === "-" ? MINUS : inv.op;
          if (info.ops.size === 0) add("op-differs", `invariants.op is "${op}", but ${info.key} items have no operation`);
          else if (!info.ops.has(op)) add("op-differs", `invariants.op is "${op}", but ${info.key} items are ${[...info.ops].join(" or ")}`);
        }
        if (inv.answerForm !== undefined && info.answerForms.size > 0 && !info.answerForms.has(inv.answerForm)) {
          add("answer-form-differs", `invariants.answerForm is "${inv.answerForm}", but ${info.key} items take ${[...info.answerForms].join(" or ")} answers`);
        }
        if (inv.situation !== undefined) {
          if (!info.hasSituations) add("situation-not-checked", `${info.key} items have no situations, so "${inv.situation}" was not checked`);
          else if (!info.situations.has(inv.situation)) {
            add("situation-differs", `invariants.situation is "${inv.situation}", but this line's ${info.key} items are ${info.situations.size === 0 ? "none of its situations" : [...info.situations].join(" or ")}`);
          }
        }
        if (inv.unknown !== undefined) {
          const possible = new Set(info.answers.flat());
          if (!possible.has(inv.unknown)) add("unknown-differs", `invariants.unknown is "${inv.unknown}", but the answer of this line's ${info.key} items is in ${braces(possible)}`);
        }
      }
      for (const k of Object.keys(line.item.example ?? {})) {
        if (!fields.has(k)) add("example-field", `item.example gives "${k}", which is not one of the line's item fields`);
      }
    }
    for (const f of inv.numbers ?? []) if (!fields.has(f)) add("field-not-named", `invariants.numbers names "${f}", which is not one of the line's item fields`);
    if (game.mathWords !== undefined) {
      const gameMathAll = new Set((game.mathWords ?? []).map((w) => lower(w.trim())));
      for (const m of inv.mathWords ?? []) if (!gameMathAll.has(lower(m.trim()))) add("math-word-not-taught", `"${m}" is not one of the game's taught math words`);
    }
    const banned = isStory && table.story.answer && info?.mode !== undefined ? answerFields(info, inv.unknown) : new Set<string>();
    const expectedOps = inv.op !== undefined ? new Set([inv.op === "-" ? MINUS : inv.op]) : info?.ops ?? new Set<string>();

    // ---- Each played text level ----
    const used = new Map<LevelId, Set<string>>();
    const namesAt = new Map<LevelId, Set<string>>();
    const sentencesByLevel = new Map<LevelId, string[][]>();
    const coresByLevel = new Map<LevelId, string[][]>();
    const captionsByLevel = new Map<LevelId, number>();

    const checkSlot = (field: string, where: Where, usedFields: Set<string>, role = "slot"): void => {
      if (line.item === undefined) {
        add("no-item", `${role} {${field}}: the line names no item, so it has no numbers`, where);
        return;
      }
      if (!fields.has(field)) {
        add("field-not-named", `${role} {${field}} is not one of the line's item fields (${braces(fields)})`, where);
        return;
      }
      usedFields.add(field);
      if (banned.has(field)) add("giveaway-answer", `${role} {${field}} shows the answer: stories never show it`, where);
    };

    const checkText = (level: LevelRule, entry: TextLevel, lw: LevelWords): void => {
      const at: Where = { level: level.id };
      const icons = new Set([...gameIcons, ...lineIcons, ...(entry.icons ?? []).map(lower)]);
      const declared = new Set((entry.declared ?? []).map(lower));
      const phrases: Phrase[] = [...(every.has("mathWords") ? mathPhrases : []), ...namePhrases, ...lw.phrases];
      const usedFields = new Set<string>();
      const seenNames = new Set<string>();
      const declaredSeen = new Set<string>();
      const sentenceTexts: string[] = [];
      const sentenceWords: string[][] = [];
      const sentenceCores: string[][] = [];
      const captions = captionsOf(entry.text);
      const example = line.item?.example ?? {};
      let total = 0;

      const plain = (w: string): WordSource | undefined => {
        if (every.has("mathWords") && mathSingles.has(w)) return { kind: "math" };
        if (every.has("icons") && [...icons].some((i) => sameNoun(i, w))) return { kind: "icon" };
        const found = lw.direct(w);
        if (found !== undefined) return found;
        if (every.has("declared") && declared.has(w)) return { kind: "declared" };
        return undefined;
      };
      const allowed = (w: string): WordSource | undefined => {
        const direct = plain(w);
        if (direct !== undefined) return direct;
        for (const ending of lw.endings) {
          for (const base of stems(w, ending)) {
            const from = plain(base);
            if (from !== undefined) return { kind: "ending", ending, base, from };
          }
        }
        if (w.includes("-")) {
          const parts = w.split("-").filter((p) => p.length > 0);
          if (parts.length > 1 && parts.every((p) => allowed(p) !== undefined || nameOf(p, allNames) !== undefined)) return { kind: "parts", parts };
        }
        return undefined;
      };

      captions.forEach((caption, ci) => {
        const where: Where = { ...at, caption: ci + 1 };
        const shape = splitSentences(caption);
        const tokenLists = shape.sentences.map((s) => tokenize(s, symbols));
        const flat = tokenLists.flat();
        const numberSentence = flat.length > 0 && flat.some((t) => t.kind === "symbol") && flat.every((t) => t.kind === "symbol" || t.kind === "slot" || t.kind === "run" || t.kind === "number");
        if (flat.length === 0) {
          add("caption-empty", "an empty caption: nothing to read", where);
          return;
        }
        if (!numberSentence) {
          if (shape.chopped && asWritten.has("...")) add("as-written", "an ellipsis the script keeps as written (asWritten)", where);
          else if (shape.chopped) add("chopped", "an ellipsis: a caption is whole sentences, never a chopped line", where);
          else if (!shape.closed) add("sentence-end", "no closing punctuation: a caption is whole sentences, each ending in . ! or ?", where);
          const max = level.maxSentencesPerCaption;
          if (max !== undefined && shape.sentences.length > max) {
            add("sentences-per-caption", `${shape.sentences.length} sentences on one screen (${level.name}: ${level.onScreen ?? `up to ${max}`}; a warning, never a cut)`, where);
          }
        }
        for (const hit of findSymbols(caption, symbols)) {
          if (isStory && storySymbols.has(hit.symbol)) add("giveaway-symbol", `"${hit.symbol}" in a story: stories never show +, −, = or a box`, where);
          else if (taught !== undefined && !taught.has(hit.symbol)) add("symbol-not-taught", `"${hit.symbol}" is not one of the game's taught symbols (${[...taught].join(" ")})`, where);
          else if ((hit.symbol === "+" || hit.symbol === MINUS) && expectedOps.size > 0 && !expectedOps.has(hit.symbol)) {
            add("op-differs", `"${hit.symbol}" in a ${[...expectedOps].join(" or ")} line`, where);
          }
        }

        tokenLists.forEach((tokens, si) => {
          const sentence = shape.sentences[si] as string;
          const sw: Where = { ...where, sentence: si + 1 };
          sentenceTexts.push(sentence);
          if (!numberSentence) {
            const first = sentence.replace(/^["'(\[]+/, "").charAt(0);
            if (!/[\p{Lu}0-9{]/u.test(first)) add("sentence-start", `starts with "${first}": a sentence starts with a capital letter or a number`, sw);
            const last = tokens[tokens.length - 1];
            if (last?.kind === "word" && danglingEnds.has(lower(last.core))) add("chopped", `ends on "${last.core}": the mark of a chopped line`, sw);
          }
          let count = 0;
          for (const t of tokens) {
            if (t.kind === "symbol") continue;
            if (t.kind === "run") {
              const a = example[t.field as string];
              const b = example[t.to as string];
              if (a === undefined || b === undefined) {
                add("run-length-unknown", `the run {${t.field}..${t.to}} is counted as one word: give item.example values to count its numbers`, { ...sw, word: t.core });
                count += 1;
              } else count += Math.abs(b - a) + 1;
            } else count += 1;
          }
          const maxWords = level.maxWordsPerSentence;
          if (!numberSentence && maxWords !== undefined && count > maxWords) {
            add("words-per-sentence", `${count} words (${level.name}: up to ${maxWords}; a warning, never a cut)`, sw);
          }
          total += count;

          const cores = tokens.map((t) => t.core);
          sentenceCores.push(tokens.filter((t) => t.kind === "word").map((t) => lower(t.core)));
          const fromPhrase = matchPhrases(cores, phrases);
          const forReadability: string[] = [];
          tokens.forEach((tok: Token, ti) => {
            const ww: Where = { ...sw, word: tok.core };
            switch (tok.kind) {
              case "symbol":
                return;
              case "bad-slot":
                add("bad-slot", `"${tok.core}" is not a slot: write a field name in braces, such as {start}, or {first..last} for a run`, ww);
                return;
              case "number":
                forReadability.push("#");
                if (asWritten.has(tok.core)) add("as-written", `"${tok.core}" is typed as the script has it (asWritten)`, ww);
                else add("typed-number", `"${tok.core}" is typed: numbers come from the item, written as {field}`, ww);
                return;
              case "slot":
                forReadability.push("#");
                checkSlot(tok.field as string, ww, usedFields);
                return;
              case "run": {
                const a = example[tok.field as string];
                const b = example[tok.to as string];
                const n = a === undefined || b === undefined ? 1 : Math.abs(b - a) + 1;
                for (let k = 0; k < n; k++) forReadability.push("#");
                checkSlot(tok.field as string, ww, usedFields, "the run's start");
                checkSlot(tok.to as string, ww, usedFields, "the run's end");
                return;
              }
              case "word":
                break;
            }
            const core = tok.core;
            const w = lower(core);
            const phrase = fromPhrase[ti];
            if (phrase !== undefined) {
              if (phrase.source.kind === "name") {
                seenNames.add(phrase.words.join(" "));
                forReadability.push("#");
              } else forReadability.push(w);
              return;
            }
            const parts = w.split("-");
            if ((numberWords.has(w) || (parts.length > 1 && parts.some((p) => numberWords.has(p)))) && !notNumbers.has(w) && !parts.some((p) => notNumbers.has(p))) {
              forReadability.push("#");
              add("number-word", `"${core}" is a number word: numbers show as numerals from the item, written as {field} (or list it in notNumbers if it is not a number here)`, ww);
              return;
            }
            if (isStory && symbolWords.has(w)) {
              forReadability.push(w);
              add("giveaway-word", `"${core}" in a story names a symbol: stories never show +, −, = or a box`, ww);
              return;
            }
            const name = every.has("names") ? nameOf(core, allNames) : undefined;
            if (name !== undefined) {
              seenNames.add(name);
              forReadability.push("#");
              return;
            }
            forReadability.push(w);
            const found = allowed(w);
            if (found === undefined) {
              const lists = [...lw.lists, ...lw.patterns.map((p) => `${p.name} words`)];
              add("word-not-allowed", `"${core}" is not allowed at ${level.name}: not on its words (${lists.join(", ")}${lw.endings.length > 0 ? `, with endings ${lw.endings.map((e) => `-${e}`).join(" ")}` : ""}), nor a name, icon, taught math word or declared word`, ww);
            } else if (found.kind === "declared" && !declaredSeen.has(w)) {
              declaredSeen.add(w);
              add("declared-word", `"${core}" is declared: above the ${level.name} words`, ww);
            }
          });
          sentenceWords.push(forReadability);
        });
      });

      // ---- What never changes, at this level ----
      const nouns = inv.noun === undefined ? [] : typeof inv.noun === "string" ? [inv.noun] : [...inv.noun];
      for (const noun of nouns) if (!hasPhrase(sentenceCores, noun)) add("noun-missing", `the counted noun "${noun}" is missing here: it never changes between levels`, at);
      for (const m of inv.mathWords ?? []) if (!hasPhrase(sentenceCores, m)) add("math-word-missing", `the math word "${m}" is missing here: invariants never change between levels`, at);
      if (inv.question !== undefined) {
        const q = typeof inv.question === "string" ? inv.question : inv.question[level.id];
        if (q === undefined) add("question-missing", `invariants.question has no ${level.name} wording`, at);
        else if (!sentenceTexts.some((s) => normalize(s) === normalize(q)) && !captions.some((c) => normalize(c) === normalize(q))) {
          add("question-missing", `the question "${q}" is not here ${typeof inv.question === "string" ? "word for word, as at every level" : "in this level's own wording"}`, at);
        }
      }
      for (const icon of entry.icons ?? []) if (!hasPhrase(sentenceCores, icon)) add("icon-not-in-text", `"${icon}" is listed as an icon word here but is not in the text`, at);
      for (const d of entry.declared ?? []) if (!declaredSeen.has(lower(d)) && !hasPhrase(sentenceCores, d)) add("declared-unused", `"${d}" is declared but not in the text`, at);
      if (readFirst.has(line.intent) && (total < table.readFirst.minWords || total > table.readFirst.maxWords)) {
        add("read-first-length", `a read-first line of ${total} words (${table.readFirst.minWords}-${table.readFirst.maxWords}; a warning, never a cut)`, at);
      }
      used.set(level.id, usedFields);
      namesAt.set(level.id, seenNames);
      sentencesByLevel.set(level.id, sentenceWords);
      coresByLevel.set(level.id, sentenceCores);
      captionsByLevel.set(level.id, captions.length);
    };

    for (const [id, entry] of Object.entries(line.levels ?? {})) {
      const rule = byId.get(id);
      if (rule === undefined) add("level-not-played", `"${id}" is not in the level table, so it was not checked`);
      else if (!rule.active) add("level-not-played", `${rule.name} is not played in this game, so it was not checked (${isPictureLevel(entry) ? "a strip" : "text"} given)`);
    }
    for (const level of textLevels) {
      const entry = textOf(line, level.id);
      if (entry === undefined) add("level-missing", `no ${level.name} text: write the line at every played level (or once in everyLevel)`, { level: level.id });
      else checkText(level, entry, words.get(level.id) as LevelWords);
    }

    // ---- Numbers and names never change between levels ----
    const shown = new Set<string>();
    for (const set of used.values()) for (const f of set) if (!banned.has(f)) shown.add(f);
    const expected = inv.numbers === undefined ? shown : new Set(inv.numbers.filter((f) => fields.has(f)));
    for (const [id, set] of used) {
      const missing = [...expected].filter((f) => !set.has(f));
      if (missing.length > 0) add("numbers-differ", `shows no ${braces(missing)}, which ${inv.numbers === undefined ? "another level shows" : "invariants.numbers names"}: numbers never change between levels`, { level: id });
      if (inv.numbers !== undefined) {
        const extra = [...set].filter((f) => !expected.has(f) && !banned.has(f));
        if (extra.length > 0) add("numbers-differ", `shows ${braces(extra)}, which invariants.numbers does not name`, { level: id });
      }
    }
    const seenAnywhere = new Set<string>();
    for (const set of namesAt.values()) for (const n of set) seenAnywhere.add(n);
    const expectedNames = inv.names === undefined ? seenAnywhere : lineNames;
    for (const [id, set] of namesAt) {
      const missing = [...expectedNames].filter((n) => !set.has(n));
      if (missing.length > 0) add("names-differ", `${quoteList(missing)} ${missing.length === 1 ? "is" : "are"} missing here: names never change between levels`, { level: id });
      if (inv.names !== undefined) {
        const extra = [...set].filter((n) => !lineNames.has(n));
        if (extra.length > 0) add("name-not-listed", `${quoteList(extra)} ${extra.length === 1 ? "is" : "are"} here but not in invariants.names`, { level: id });
      }
    }

    // ---- The picture strip ----
    const pictureFields = new Set<string>();
    if (pictureLevel !== undefined) {
      const at: Where = { level: pictureLevel.id };
      const entry = line.levels?.[pictureLevel.id];
      const voiced = pictureLevel.voiceFrom;
      const voicedName = voiced === undefined ? undefined : byId.get(voiced)?.name ?? voiced;
      if (!isPictureLevel(entry)) {
        add("picture-missing", `${pictureLevel.name} shows nothing for this line (no strip)${voicedName === undefined ? "" : `; it plays the ${voicedName} recording`}`, at);
      } else {
        const voicedText = voiced === undefined ? undefined : textOf(line, voiced);
        if (voiced !== undefined && voicedText === undefined) add("picture-voice-missing", `${pictureLevel.name} plays the ${voicedName ?? voiced} recording, but the line has no ${voicedName ?? voiced} text`, at);
        const voicedCaptions = voicedText === undefined ? [] : captionsOf(voicedText.text);
        entry.strip.forEach((frame, fi) => {
          const where: Where = { ...at, frame: fi + 1 };
          const withOk = frame.with === undefined || voicedText === undefined || frame.with <= voicedCaptions.length;
          if (!withOk) add("picture-with", `shows with caption ${frame.with}, but the ${voicedName ?? voiced} text has ${voicedCaptions.length}`, where);
          for (const element of frame.show) {
            for (const [role, slot] of slotsOf(element)) {
              const m = SLOT.exec(slot);
              const field = m?.[1];
              if (field === undefined) continue; // the shape check reports it
              if (line.item === undefined) {
                add("no-item", `the ${role} {${field}}: the line names no item, so it has no numbers`, where);
                continue;
              }
              if (!fields.has(field)) {
                add("field-not-named", `the ${role} {${field}} is not one of the line's item fields (${braces(fields)})`, where);
                continue;
              }
              pictureFields.add(field);
              if (banned.has(field)) add("giveaway-answer", `the ${role} shows the answer {${field}}: stories never show it`, where);
            }
            if ("symbol" in element) {
              const s = element.symbol === "-" ? MINUS : element.symbol;
              if (isStory && storySymbols.has(s)) add("giveaway-symbol", `shows "${s}" in a story: stories never show +, −, = or a box`, where);
              else if (!symbols.includes(s)) add("symbol-not-taught", `"${s}" is not a math symbol (${symbols.join(" ")})`, where);
              else if (taught !== undefined && !taught.has(s)) add("symbol-not-taught", `shows "${s}", which is not one of the game's taught symbols (${[...taught].join(" ")})`, where);
              else if ((s === "+" || s === MINUS) && expectedOps.size > 0 && !expectedOps.has(s)) add("op-differs", `shows "${s}" in a ${[...expectedOps].join(" or ")} line`, where);
            }
            if (pictures !== undefined) {
              for (const id of picturesOf(element)) if (!pictures.has(id)) add("picture-unknown", `"${id}" is not one of the game's pictures`, where);
            }
            // A frame whose caption does not exist is reported once (picture-with), not again for each pulse.
            if (element.on !== undefined && voicedText !== undefined && withOk) {
              const within = frame.with === undefined ? voicedCaptions : voicedCaptions.slice(frame.with - 1, frame.with);
              const on = element.on;
              const found = SLOT.test(on) ? within.some((c) => c.includes(on)) : within.some((c) => hasPhrase(splitSentences(c).sentences.map((s) => tokenize(s, symbols).map((t) => lower(t.core))), on));
              if (!found) add("picture-on-word", `pulses on "${on}", which the ${voicedName ?? voiced} text${frame.with === undefined ? "" : ` caption ${frame.with}`} never says`, where);
            }
          }
        });
        const notShown = [...shown].filter((f) => !pictureFields.has(f));
        if (notShown.length > 0) add("picture-number-not-shown", `the strip never shows ${braces(notShown)}, which the text says (the voice still says it)`, at);
      }
    }

    // ---- Item fields named but never shown ----
    for (const f of fields) {
      if (!banned.has(f) && !shown.has(f) && !pictureFields.has(f) && ![...used.values()].some((s) => s.has(f))) add("field-unused", `item field "${f}" is named but never shown`);
    }

    const all = [...general, ...Object.values(perLevel).flat()];
    const report: LineReport = {
      id: line.id,
      sample: line.sample === true,
      general,
      levels: perLevel,
      errors: all.filter((f) => f.severity === "error").length,
      warnings: all.filter((f) => f.severity === "warning").length,
      infos: all.filter((f) => f.severity === "info").length,
    };
    return { report, sentences: sentencesByLevel };
  }

  function summarize(reports: LineReport[], other: Finding[], lines: readonly Line[], scenes: SceneReadability[]): Report {
    const findings = [...reports.flatMap(findingsOf), ...other];
    const levels: LevelSummary[] = table.levels.map((l) => {
      const mine = findings.filter((f) => f.level === l.id);
      const shownCount =
        l.kind === "picture" ? lines.filter((x) => isPictureLevel(x.levels?.[l.id])).length : lines.filter((x) => isTextLevel(x.levels?.[l.id]) || (l.active && x.everyLevel !== undefined)).length;
      return {
        level: l.id,
        name: l.name,
        played: l.active,
        lines: shownCount,
        errors: mine.filter((f) => f.severity === "error").length,
        warnings: mine.filter((f) => f.severity === "warning").length,
        infos: mine.filter((f) => f.severity === "info").length,
      };
    });
    const errors = findings.filter((f) => f.severity === "error").length;
    return {
      lines: reports,
      levels,
      scenes,
      other,
      findings,
      errors,
      warnings: findings.filter((f) => f.severity === "warning").length,
      infos: findings.filter((f) => f.severity === "info").length,
      ok: errors === 0,
    };
  }

  function readability(entries: readonly { line: Line; sentences: Map<LevelId, string[][]> }[], other: Finding[]): SceneReadability[] {
    const scenes = new Map<string, Map<LevelId, string[][]>>();
    for (const { line, sentences } of entries) {
      const scene = line.scene ?? NO_SCENE;
      const byLevel = scenes.get(scene) ?? new Map<LevelId, string[][]>();
      scenes.set(scene, byLevel);
      for (const [level, s] of sentences) byLevel.set(level, [...(byLevel.get(level) ?? []), ...s]);
    }
    const out: SceneReadability[] = [];
    for (const level of textLevels) {
      const r = level.readability;
      if (r === undefined || entries.length === 0) continue;
      if (r.formula === "spache" && spacheWords === undefined) {
        other.push(make("readability-not-run", `no Spache familiar-word list in the game config: ${level.name}'s Spache ${r.min}-${r.max} a scene was not checked`, { level: level.id }));
        continue;
      }
      for (const [scene, byLevel] of scenes) {
        const sentences = byLevel.get(level.id);
        if (sentences === undefined || sentences.length === 0) continue;
        let grade: number;
        let words: number;
        let count: number;
        let sentenceCount: number;
        if (r.formula === "spache") {
          const familiar = spacheWords as Set<string>;
          const isFamiliar = (w: string): boolean => w === "#" || familiar.has(w) || (["s", "es", "ed", "ing"] as const).some((e) => stems(w, e).some((b) => familiar.has(b)));
          const result = spache(sentences, isFamiliar);
          grade = result.grade;
          words = result.words;
          count = result.unfamiliar;
          sentenceCount = result.sentences;
        } else {
          const result = fleschKincaid(sentences.map((s) => s.map((w) => (w === "#" ? "one" : w))));
          grade = result.grade;
          words = result.words;
          count = result.syllables;
          sentenceCount = result.sentences;
        }
        out.push({ scene, level: level.id, formula: r.formula, grade, words, sentences: sentenceCount, count, min: r.min, max: r.max });
        if (grade < r.min || grade > r.max) other.push(make("readability", `scene "${scene}": ${r.formula === "spache" ? "Spache" : "Flesch-Kincaid"} ${grade} (${level.name}: ${r.min}-${r.max} a scene)`, { level: level.id, scene }));
      }
    }
    return out;
  }

  function checkAll(entries: readonly { line?: Line; file?: string; issues?: readonly Issue[]; index: number; rawId?: string }[], fileFindings: Finding[]): Report {
    const reports: LineReport[] = [];
    const inspected: { line: Line; sentences: Map<LevelId, string[][]> }[] = [];
    const seen = new Map<string, number>();
    const checkedLines: Line[] = [];
    for (const e of entries) {
      const fileWhere = e.file === undefined ? {} : { file: e.file };
      if (e.line === undefined) {
        const id = e.rawId ?? `(line ${e.index + 1})`;
        const general = (e.issues ?? []).map((i) => make("schema", `${i.path} ${i.message}`, { ...fileWhere, path: i.path }, id));
        reports.push({ id, ...fileWhere, sample: false, general, levels: {}, errors: general.filter((f) => f.severity === "error").length, warnings: general.filter((f) => f.severity === "warning").length, infos: general.filter((f) => f.severity === "info").length });
        if (e.rawId !== undefined) seen.set(e.rawId, (seen.get(e.rawId) ?? 0) + 1);
        continue;
      }
      const { report, sentences } = inspect(e.line);
      let general = [...report.general];
      const count = (seen.get(e.line.id) ?? 0) + 1;
      seen.set(e.line.id, count);
      if (count > 1) general.push(make("duplicate-id", `the id "${e.line.id}" is used ${count} times`, {}, e.line.id));
      let levels: Record<LevelId, Finding[]> = Object.fromEntries(Object.entries(report.levels).map(([k, v]) => [k, [...v]]));
      if (e.file !== undefined) {
        const file = e.file;
        general = general.map((f) => ({ ...f, file }));
        levels = Object.fromEntries(Object.entries(levels).map(([k, v]) => [k, v.map((f) => ({ ...f, file }))]));
      }
      const all = [...general, ...Object.values(levels).flat()];
      reports.push({
        id: report.id,
        ...fileWhere,
        sample: report.sample,
        general,
        levels,
        errors: all.filter((f) => f.severity === "error").length,
        warnings: all.filter((f) => f.severity === "warning").length,
        infos: all.filter((f) => f.severity === "info").length,
      });
      inspected.push({ line: e.line, sentences });
      checkedLines.push(e.line);
    }
    const other = [...fileFindings];
    const scenes = readability(inspected, other);
    return summarize(reports, other, checkedLines, scenes);
  }

  function checkFilesImpl(files: readonly FileInput[]): Report {
    const entries: { line?: Line; file?: string; issues?: readonly Issue[]; index: number; rawId?: string }[] = [];
    const fileFindings: Finding[] = [];
    for (const input of files) {
      const fileWhere = input.name === undefined ? {} : { file: input.name };
      const { lines, fileIssues, lineIssues } = validateLinesFile(input.data);
      for (const i of fileIssues) fileFindings.push(make("schema", `${i.path} ${i.message}`, { ...fileWhere, path: i.path }));
      const raw = typeof input.data === "object" && input.data !== null && Array.isArray((input.data as { lines?: unknown }).lines) ? ((input.data as { lines: unknown[] }).lines) : [];
      let valid = 0;
      raw.forEach((r, index) => {
        const issues = lineIssues.get(index);
        if (issues === undefined) {
          entries.push({ line: lines[valid] as Line, ...(input.name === undefined ? {} : { file: input.name }), index });
          valid++;
        } else {
          const id = typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string" ? ((r as { id: string }).id) : undefined;
          entries.push({ issues, ...(input.name === undefined ? {} : { file: input.name }), index, ...(id === undefined ? {} : { rawId: id }) });
        }
      });
    }
    return checkAll(entries, fileFindings);
  }

  return {
    table,
    played,
    game,
    checkLine: (line) => inspect(line).report,
    checkLines(lines, file) {
      return checkFilesImpl([{ ...(file === undefined ? {} : { name: file }), data: { lines } }]);
    },
    checkFiles: (files) => checkFilesImpl(files),
    wordSource(word, level) {
      const lw = words.get(level);
      if (lw === undefined) throw new Error(`no played text level "${level}"`);
      const w = lower(word);
      if (every.has("names") && nameOf(word, gameNames) !== undefined) return { kind: "name" };
      const plain = (x: string): WordSource | undefined => {
        if (every.has("mathWords") && gameMath.singles.has(x)) return { kind: "math" };
        if (every.has("icons") && [...gameIcons].some((i) => sameNoun(i, x))) return { kind: "icon" };
        return lw.direct(x);
      };
      const direct = plain(w);
      if (direct !== undefined) return direct;
      for (const ending of lw.endings) for (const base of stems(w, ending)) {
        const from = plain(base);
        if (from !== undefined) return { kind: "ending", ending, base, from };
      }
      return undefined;
    },
    resolveLevel(nameOrId) {
      const key = nameOrId.trim().toLowerCase();
      return table.levels.find((l) => l.id.toLowerCase() === key || l.name.toLowerCase() === key || (l.aliases ?? []).some((a) => a.toLowerCase() === key));
    },
  };

}

/** The slot values a picture element holds, with what each one is. */
function slotsOf(element: PictureElement): Array<[string, string]> {
  if ("countRun" in element) {
    const from = element.countRun.from;
    return [...(from === undefined ? [] : [["count's start", from] as [string, string]]), ["count's end", element.countRun.to]];
  }
  if ("group" in element) return [["group count", element.count], ...(element.label === undefined ? [] : [["label", element.label] as [string, string]])];
  if ("numeral" in element) return [["numeral", element.numeral]];
  return [];
}

/** The picture ids an element draws. */
function picturesOf(element: PictureElement): string[] {
  if ("countRun" in element) return element.icon === undefined ? [] : [element.icon];
  if ("group" in element) return [element.group];
  if ("icon" in element) return [element.icon];
  return [];
}

export function findingsOf(report: LineReport): Finding[] {
  return [...report.general, ...Object.values(report.levels).flat()];
}

