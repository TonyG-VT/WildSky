#!/usr/bin/env node
/**
 * slop-check: the longer check for words that read as machine-written. It reads every spoken line at
 * every reading level, and the words on screen (buttons, menus, cards, grown-up text). The lists and
 * limits are data, in slop.json beside this file (or --rules FILE); references/rule-lists.md explains
 * each one.
 *
 * Errors (exit 1): a stock phrase; a hype opener at the start of any sentence; a dash or semicolon in a
 * spoken line; grown-up words in a child's mouth (speakers in checks.childSpeakers); a sales word or
 * team jargon on screen.
 * Warnings (a second look, exit 0): more than one "!" in a line (not for checks.loudSpeakers), many
 * lines ending in "!", a question with more after it, a list of three, an ellipsis, a long sentence,
 * one sentence joined many times, lesson talk or written-caption words in a character's mouth, the
 * same first word on too many beats; on screen, a dash or "!". `allow` in the rules silences one id's
 * warnings, with the reason written there.
 *
 * A list only catches what a list can catch. Reading every line aloud, and one cold read by a
 * different AI, are still the real check (the natural-lines skill, SKILL.md).
 *
 *   node slop-check.mjs [--rules FILE] [--screen] [--json] <file or folder>...
 *
 * Inputs: lines files, {"texts": [...]} screen files, JSON lists and text files, as lines-input.mjs
 * (beside this file) describes. Plain lists and text files are spoken lines, or words on screen with
 * --screen. Slots such as {start} or {a..b} are read as a plain number.
 * Output: one block per finding and a summary line; --json prints one JSON report instead, each
 * finding with a `rule` code (see references/rule-lists.md).
 * Exit code: 0 no errors (warnings allowed), 1 errors, 2 could not run (bad usage, a path or file
 * that can't be read, or nothing to check anywhere in the inputs).
 *
 * From Riverheart's tools/lines/slop-check.mjs (content lane, 2026-11-24, read 2026-11-26), made
 * general for the studio's natural-lines skill on 2026-11-26: the inputs, rules file and output form
 * are arguments; Riverheart's speaker names and level name became checks.childSpeakers,
 * checks.loudSpeakers and checks.openerLevel; its line-id convention became checks.beatIdParts; allow
 * also covers screen texts. Proven by selftest.mjs beside it.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { displayName, escape, inputFiles, parseInput, straight, unslot, wordPattern } from "./lines-input.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RULES = join(here, "slop.json");

const USAGE = `usage: node slop-check.mjs [--rules FILE] [--screen] [--json] <file or folder>...
  --rules FILE  the lists and limits (default: slop.json beside this script)
  --screen      read plain lists and text files as words on screen, not spoken lines
  --json        print one JSON report instead of text
exit 0: no errors (warnings allowed); 1: errors; 2: could not run`;

const CHECK_DEFAULTS = {
  maxExclaimsPerLine: 1,
  loudSpeakers: [],
  childSpeakers: [],
  longSentenceWords: 13,
  maxJoinsPerSentence: 1,
  joins: [],
  sameOpenerMax: 3,
  openerIgnore: [],
  openerLevel: "",
  beatIdParts: 0,
  exclaimWatchShare: 0.3,
};

export function loadRules(path = DEFAULT_RULES) {
  const rules = JSON.parse(readFileSync(path, "utf8"));
  for (const key of ["phrases", "openers", "marks"]) {
    if (typeof rules[key] !== "object" || rules[key] === null) throw new Error(`${path} has no "${key}" lists`);
  }
  if (typeof rules.exclaim?.minLines !== "number" || typeof rules.exclaim?.maxShare !== "number") throw new Error(`${path} has no "exclaim" { minLines, maxShare }`);
  rules.checks = { ...CHECK_DEFAULTS, ...(rules.checks ?? {}) };
  rules.allow = rules.allow ?? {};
  return rules;
}

const openerPattern = (opener) => new RegExp(`^[\\s"'(]*${escape(opener)}(?![\\p{L}\\p{N}'])`, "iu");
const sentences = (text) => unslot(text).split(/(?<=[.!?])\s+/).filter((s) => s.trim() !== "");
const wordsOf = (sentence) => sentence.match(/[\p{L}\p{N}']+/gu) ?? [];

function phraseHits(text, lists) {
  const hits = [];
  const plain = unslot(text);
  for (const [kind, phrases] of Object.entries(lists ?? {})) {
    for (const phrase of phrases) if (wordPattern(phrase).test(plain)) hits.push({ kind, phrase });
  }
  return hits;
}
function openerHits(text, rules) {
  const hits = [];
  for (const sentence of sentences(text)) {
    for (const [kind, openers] of Object.entries(rules.openers)) {
      for (const opener of openers) if (openerPattern(opener).test(sentence)) hits.push({ kind, phrase: opener });
    }
  }
  return hits;
}
function markHits(text, lists) {
  const hits = [];
  for (const [kind, marks] of Object.entries(lists ?? {})) {
    for (const mark of marks) if (straight(text).includes(mark)) hits.push({ kind, phrase: mark.trim() });
  }
  return hits;
}

/**
 * Checks spoken lines (as lines-input.mjs's toLine gives them). `report` gets error(), warn() and warnFile() calls.
 * Returns { lines, shouted }.
 */
export function checkLines(lines, rules, report) {
  const C = rules.checks;
  const beatOf = (id) => (C.beatIdParts > 0 ? String(id).split(".").slice(0, C.beatIdParts).join(".") : String(id));
  let shouted = 0;
  const openers = new Map();
  for (const line of lines) {
    const allowed = rules.allow[line.id] !== undefined;
    const child = C.childSpeakers.includes(line.speaker);
    const loud = C.loudSpeakers.includes(line.speaker);
    for (const { level, captions } of line.levels) {
      const joined = captions.join(" ");
      for (const caption of captions) {
        for (const hit of phraseHits(caption, rules.phrases)) report.error(line.id, level, "phrase", hit, caption);
        for (const hit of openerHits(caption, rules)) report.error(line.id, level, "opener", hit, caption);
        for (const hit of markHits(caption, rules.marks)) report.error(line.id, level, "mark", hit, caption);
        if (child) for (const hit of phraseHits(caption, rules.child)) report.error(line.id, level, "child", hit, caption);
        if (!child) for (const hit of phraseHits(caption, rules.warn)) report.warn(line.id, level, "warn-word", hit.phrase, `"${hit.phrase}" is ${hit.kind}`, caption, allowed);
      }
      const bangs = (joined.match(/!/g) ?? []).length;
      if (!loud && bangs > C.maxExclaimsPerLine) report.warn(line.id, level, "exclaims", String(bangs), `${bangs} "!" in one line: save "!" for real shouts`, joined, allowed);
      if (/\?\s*\S/.test(joined)) report.warn(line.id, level, "question-then-more", "", "a question with more after it: check the speaker isn't answering it", joined, allowed);
      if (/[\p{L}']+, [\p{L}']+,? (and|or) [\p{L}']+/iu.test(unslot(joined))) report.warn(line.id, level, "list-of-three", "", "a list of three", joined, allowed);
      if (/\.\.\.|…/.test(joined)) report.warn(line.id, level, "ellipsis", "", "an ellipsis", joined, allowed);
      for (const sentence of sentences(joined)) {
        const words = wordsOf(sentence);
        // A join word that starts the sentence ("So seven and three.") opens it; it doesn't join it.
        const joins = words.slice(1).filter((w) => C.joins.includes(w.toLowerCase())).length;
        if (words.length > C.longSentenceWords) report.warn(line.id, level, "long-sentence", String(words.length), `a ${words.length}-word sentence`, sentence, allowed);
        if (joins > C.maxJoinsPerSentence) report.warn(line.id, level, "many-joins", String(joins), `one sentence joined ${joins} times`, sentence, allowed);
      }
    }
    if (line.levels.length > 0 && line.levels.every(({ captions }) => /!["')\]]*\s*$/.test(captions.at(-1)))) shouted++;
    const first = line.levels.find((l) => l.level === C.openerLevel) ?? line.levels.find((l) => l.level === "every level") ?? line.levels[0];
    if (first !== undefined && !child) {
      const word = (wordsOf(sentences(first.captions.join(" "))[0] ?? "")[0] ?? "").toLowerCase();
      if (word !== "" && !/^\d+$/.test(word) && !C.openerIgnore.includes(word)) {
        // Lines of one beat are alternatives and only one plays, so a beat counts once (checks.beatIdParts).
        const beats = openers.get(word) ?? new Set();
        beats.add(beatOf(line.id));
        openers.set(word, beats);
      }
    }
  }
  const share = lines.length === 0 ? 0 : shouted / lines.length;
  if (lines.length >= rules.exclaim.minLines && share > C.exclaimWatchShare) {
    report.warnFile(
      "file-exclaim",
      `${shouted}/${lines.length}`,
      `${shouted} of ${lines.length} lines end in "!" (natural-speech.mjs warns over ${rules.exclaim.maxShare}; this check looks again over ${C.exclaimWatchShare})`,
    );
  }
  for (const [word, beats] of openers) {
    if (beats.size > C.sameOpenerMax) report.warnFile("same-opener", word, `${beats.size} beats start with "${word}": ${[...beats].join(", ")}`);
  }
  return { lines: lines.length, shouted };
}

/** Checks words on screen ({ id, kind, text }). Returns { texts }. */
export function checkTexts(texts, rules, report) {
  let count = 0;
  for (const t of texts) {
    if (typeof t.text !== "string") continue;
    count++;
    const allowed = rules.allow[t.id] !== undefined;
    for (const hit of phraseHits(t.text, rules.phrases)) report.error(t.id, t.kind, "phrase", hit, t.text);
    for (const hit of phraseHits(t.text, rules.screen)) report.error(t.id, t.kind, "screen", hit, t.text);
    for (const hit of markHits(t.text, rules.screenMarks)) report.error(t.id, t.kind, "screen-mark", hit, t.text);
    for (const hit of openerHits(t.text, rules)) report.error(t.id, t.kind, "opener", hit, t.text);
    for (const hit of markHits(t.text, rules.marks)) report.warn(t.id, t.kind, "mark", hit.phrase, `"${hit.phrase}" on screen: plain sentences read better without it`, t.text, allowed);
    if (t.text.includes("!")) report.warn(t.id, t.kind, "screen-exclaim", "", `"!" on screen`, t.text, allowed);
  }
  return { texts: count };
}

function parseArgs(argv) {
  const args = { rules: DEFAULT_RULES, screen: false, json: false, help: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--rules") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error("--rules needs a file");
      args.rules = v;
    } else if (a === "--screen") args.screen = true;
    else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else args.paths.push(a);
  }
  if (!args.help && args.paths.length === 0) throw new Error("give at least one file or folder of lines or screen words");
  return args;
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(`slop-check: ${e.message}\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  let rules;
  let files;
  try {
    rules = loadRules(resolve(args.rules));
    files = inputFiles(args.paths);
  } catch (e) {
    console.error(`slop-check: ${e.message}`);
    return 2;
  }
  const out = { tool: "slop-check", files: [], skipped: [], lines: 0, texts: 0, errors: 0, warnings: 0, allowed: 0, findings: [] };
  for (const file of files) {
    const name = displayName(file);
    let parsed;
    try {
      parsed = parseInput(file, readFileSync(file, "utf8"), { screen: args.screen });
    } catch (e) {
      console.error(`slop-check: ${name} is not readable: ${e.message}`);
      return 2;
    }
    if (parsed.lines.length === 0 && parsed.texts.length === 0) {
      out.skipped.push(name);
      continue;
    }
    const report = {
      error(id, level, rule, hit, text) {
        out.errors++;
        out.findings.push({ file: name, severity: "error", id, level, rule, kind: hit.kind, detail: hit.phrase, text });
      },
      warn(id, level, rule, detail, message, text, allowed = false) {
        if (allowed) {
          out.allowed++;
          return;
        }
        out.warnings++;
        out.findings.push({ file: name, severity: "warning", id, level, rule, detail, message, text });
      },
      warnFile(rule, detail, message) {
        out.warnings++;
        out.findings.push({ file: name, severity: "warning", rule, detail, message });
      },
    };
    out.files.push(name);
    if (parsed.lines.length > 0) out.lines += checkLines(parsed.lines, rules, report).lines;
    if (parsed.texts.length > 0) out.texts += checkTexts(parsed.texts, rules, report).texts;
  }
  if (out.files.length === 0) {
    console.error(`slop-check: nothing to check in ${args.paths.join(", ")}${out.skipped.length > 0 ? ` (skipped: ${out.skipped.join(", ")})` : ""}`);
    return 2;
  }
  out.ok = out.errors === 0;
  if (args.json) {
    console.log(JSON.stringify(out, null, 2));
  } else {
    for (const f of out.findings) {
      if (f.id === undefined) console.log(`${f.file}  warning: ${f.message}`);
      else if (f.severity === "error") console.log(`${f.file}  ${f.id}  ${f.level}: "${f.detail}" is ${f.kind}\n    ${f.text}`);
      else console.log(`${f.file}  ${f.id}  ${f.level}: warning, ${f.message}\n    ${f.text}`);
    }
    console.log(
      `slop-check: ${out.files.length} file${out.files.length === 1 ? "" : "s"}, ${out.lines} lines at every level, ${out.texts} screen texts, ` +
        `${out.errors} error${out.errors === 1 ? "" : "s"}, ${out.warnings} warning${out.warnings === 1 ? "" : "s"}` +
        (out.allowed > 0 ? `, ${out.allowed} allowed by the rules' allow list` : "") +
        (out.skipped.length > 0 ? `; skipped ${out.skipped.length} file${out.skipped.length === 1 ? "" : "s"} with nothing to check` : ""),
    );
  }
  return out.ok ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
