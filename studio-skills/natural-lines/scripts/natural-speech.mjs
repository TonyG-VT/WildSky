#!/usr/bin/env node
/**
 * natural-speech: the short stock-phrase lint for spoken lines. It flags the signs of machine-written
 * speech (praise that fits any screen, storybook words, announcing the lesson, poster talk, writing
 * tricks, hype openers, dashes and semicolons) in every spoken line, at every reading level. The
 * phrases are data, in natural-speech.json beside this file (or --rules FILE).
 *
 * A list only catches what a list can catch. Reading every line aloud, and one cold read by a
 * different AI, are still the real check (the natural-lines skill, SKILL.md).
 *
 *   node natural-speech.mjs [--rules FILE] [--json] <file or folder>...
 *
 * Inputs: lines files, JSON lists and text files, as lines-input.mjs (beside this file) describes.
 * Words on screen ({"texts": [...]}) are skipped here: slop-check.mjs reads them. Slots such as
 * {start}, {name} or {a..b} are read as a plain number.
 * Output: one block per finding and a summary line; --json prints one JSON report instead.
 * Exit code: 0 clean (warnings allowed), 1 stock phrases found, 2 could not run (bad usage, a path
 * or file that can't be read, or no spoken lines anywhere in the inputs).
 *
 * From Riverheart's tools/lines/natural-speech.mjs (2026-11-24, read 2026-11-26), made general for
 * the studio's natural-lines skill on 2026-11-26: the inputs, the rules file and the output form are
 * arguments, plain lists and text files are read too, and slots are read as a number. Proven by
 * selftest.mjs beside it.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { displayName, escape, inputFiles, parseInput, unslot, wordPattern } from "./lines-input.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RULES = join(here, "natural-speech.json");

const USAGE = `usage: node natural-speech.mjs [--rules FILE] [--json] <file or folder>...
  --rules FILE  the phrase lists (default: natural-speech.json beside this script)
  --json        print one JSON report instead of text
exit 0: clean (warnings allowed); 1: stock phrases found; 2: could not run`;

export function loadRules(path = DEFAULT_RULES) {
  const rules = JSON.parse(readFileSync(path, "utf8"));
  for (const key of ["phrases", "openers", "marks"]) {
    if (typeof rules[key] !== "object" || rules[key] === null) throw new Error(`${path} has no "${key}" lists`);
  }
  if (typeof rules.exclaim?.minLines !== "number" || typeof rules.exclaim?.maxShare !== "number") throw new Error(`${path} has no "exclaim" { minLines, maxShare }`);
  return rules;
}

/** The stock phrases in one piece of spoken text: [{ kind, phrase }]. Openers count only at the very start. */
export function findStockPhrases(text, rules) {
  const found = [];
  const plain = unslot(text);
  for (const [kind, phrases] of Object.entries(rules.phrases)) {
    for (const phrase of phrases) if (wordPattern(phrase).test(plain)) found.push({ kind, phrase });
  }
  for (const [kind, openers] of Object.entries(rules.openers)) {
    for (const opener of openers) {
      if (new RegExp(`^[\\s"']*${escape(opener)}(?![\\p{L}\\p{N}'])`, "iu").test(plain)) found.push({ kind, phrase: opener });
    }
  }
  for (const [kind, marks] of Object.entries(rules.marks)) {
    for (const mark of marks) if (plain.includes(mark)) found.push({ kind, phrase: mark.trim() });
  }
  return found;
}

/**
 * Checks the spoken lines of one file (as lines-input.mjs's toLine gives them).
 * Returns { findings: [{ id, level, kind, phrase, text }], warnings: [string] }.
 */
export function checkNaturalSpeech(lines, rules) {
  const findings = [];
  const warnings = [];
  let shouted = 0;
  for (const line of lines) {
    const texts = line.levels.flatMap(({ level, captions }) => captions.map((text) => ({ level, text })));
    for (const { level, text } of texts) {
      for (const hit of findStockPhrases(text, rules)) findings.push({ id: line.id, level, ...hit, text });
    }
    if (texts.length > 0 && texts.every(({ text }) => /!["')\]]*\s*$/.test(text))) shouted++;
  }
  if (lines.length >= rules.exclaim.minLines && shouted / lines.length > rules.exclaim.maxShare) {
    warnings.push(`${shouted} of ${lines.length} lines end in "!". Most real lines end in a full stop; save "!" for real shouts.`);
  }
  return { findings, warnings };
}

function parseArgs(argv) {
  const args = { rules: DEFAULT_RULES, json: false, help: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--rules") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error("--rules needs a file");
      args.rules = v;
    } else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else args.paths.push(a);
  }
  if (!args.help && args.paths.length === 0) throw new Error("give at least one file or folder of lines");
  return args;
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(`natural-speech: ${e.message}\n${USAGE}`);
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
    console.error(`natural-speech: ${e.message}`);
    return 2;
  }
  const report = { tool: "natural-speech", files: [], skipped: [], lines: 0, findings: [], warnings: [] };
  for (const file of files) {
    const name = displayName(file);
    let parsed;
    try {
      parsed = parseInput(file, readFileSync(file, "utf8"));
    } catch (e) {
      console.error(`natural-speech: ${name} is not readable: ${e.message}`);
      return 2;
    }
    if (parsed.lines.length === 0) {
      report.skipped.push(name);
      continue;
    }
    const { findings, warnings } = checkNaturalSpeech(parsed.lines, rules);
    report.files.push(name);
    report.lines += parsed.lines.length;
    for (const f of findings) report.findings.push({ file: name, ...f });
    for (const w of warnings) report.warnings.push({ file: name, message: w });
  }
  if (report.files.length === 0) {
    console.error(`natural-speech: no spoken lines in ${args.paths.join(", ")}${report.skipped.length > 0 ? ` (skipped: ${report.skipped.join(", ")})` : ""}`);
    return 2;
  }
  report.ok = report.findings.length === 0;
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const f of report.findings) console.log(`${f.file}  ${f.id}  ${f.level}: "${f.phrase}" is ${f.kind}\n    ${f.text}`);
    for (const w of report.warnings) console.log(`${w.file}  warning: ${w.message}`);
    const n = report.findings.length;
    console.log(
      `natural-speech: ${report.files.length} file${report.files.length === 1 ? "" : "s"}, ${report.lines} lines, ${n} stock phrase${n === 1 ? "" : "s"}` +
        (n > 0 ? " (fails): say it the way a real person would" : "") +
        (report.skipped.length > 0 ? `; skipped ${report.skipped.length} file${report.skipped.length === 1 ? "" : "s"} with no spoken lines` : ""),
    );
  }
  return report.ok ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
