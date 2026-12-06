#!/usr/bin/env node
/**
 * Timer lint: fails if any source file under a folder uses setTimeout,
 * setInterval or requestAnimationFrame outside the clock's own driver file, so
 * all game timing stays on the pausable game clock.
 *
 * Plain Node, no dependencies: a small scanner skips comments, strings,
 * template text and regular expressions, so only code counts. Flagged: calls,
 * plain references (`const t = setTimeout`), members of any object
 * (`window.setTimeout`, `xrSession.requestAnimationFrame`), `obj["setTimeout"]`
 * and imports. Not flagged: `typeof setTimeout` feature checks and type queries.
 * Files: .ts .tsx .mts .cts .js .jsx .mjs .cjs, skipping .d.ts, node_modules
 * and folders starting with a dot.
 *
 * Usage:
 *   node lint-timers.mjs <src-folder> [--allow <file>]... [--ban <name>]... [--exclude <text>]... [--json]
 * Riverheart's gate runs it as
 *   node tools/lint/lint-timers.mjs src --allow src/core/clock/driver.ts --allow src/core/today.ts --ban Date
 * so the clock's driver is the one file with wall-time timers and today.ts the one file that reads the date.
 * --allow    a file that may use them (default: <src-folder>/clock/driver.ts); repeat for more
 * --ban      another name to ban, on top of the three
 * --exclude  skip files whose path contains this text
 * Exit code: 0 clean, 1 uses found, 2 usage error.
 *
 * Copied unchanged in its code 2026-11-26 from Riverheart's tools/lint/lint-timers.mjs (it already
 * takes everything as arguments; its own vitest suite is tools/lint/test/lint-timers.test.ts there).
 * scripts/selftest.mjs here proves it offline on made-up folders.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_BANNED = ["setTimeout", "setInterval", "requestAnimationFrame"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
const REGEX_AFTER_WORDS = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
const MULTI_PUNCT = ["...", "?.", "++", "--"];
const NAME_START = /[\p{ID_Start}$_]/u;
const NAME_PART = /[\p{ID_Continue}$‌‍]/u;

/**
 * @typedef {{ type: "name" | "number" | "string" | "template" | "regex" | "punct", value: string, index: number, head?: boolean, open?: boolean }} Token
 * @typedef {{ name: string, how: "call" | "reference" | "element access", line: number, column: number }} TimerUse
 * @typedef {TimerUse & { file: string }} Finding
 * @typedef {{ root: string, allow?: string[], banned?: string[], exclude?: string[], cwd?: string }} LintOptions
 * @typedef {{ files: string[], findings: Finding[], missingAllowed: string[] }} LintResult
 */

/**
 * Splits JavaScript or TypeScript into tokens: { type, value, index, open? }.
 * type is name, number, string, template, regex or punct. A template token is
 * static text of a template literal: `head` means it starts the literal, `open`
 * means a `${` follows it, so a plain `text` template is head and not open.
 * @param {string} source
 * @returns {Token[]}
 */
export function tokenize(source) {
  const tokens = [];
  const templates = []; // brace depth inside each open ${ ... }
  let i = 0;
  const n = source.length;
  if (source.startsWith("#!")) i = source.indexOf("\n") === -1 ? n : source.indexOf("\n");

  const regexAllowed = () => {
    const prev = tokens[tokens.length - 1];
    if (prev === undefined) return true;
    if (prev.type === "punct") return ![")", "]", "++", "--"].includes(prev.value);
    if (prev.type === "name") {
      // `obj.in / 2` divides: a keyword used as a property name is just a name.
      const before = tokens[tokens.length - 2];
      if (before !== undefined && before.type === "punct" && (before.value === "." || before.value === "?.")) return false;
      return REGEX_AFTER_WORDS.has(prev.value);
    }
    if (prev.type === "template") return prev.open === true;
    return false;
  };

  /** Reads template text from `start` (just after ` or }) to the closing ` or the next ${. */
  const readTemplate = (start, head) => {
    let j = start;
    let text = "";
    while (j < n) {
      const c = source[j];
      if (c === "\\") {
        text += source.slice(j, j + 2);
        j += 2;
        continue;
      }
      if (c === "`") {
        tokens.push({ type: "template", value: text, index: start, head, open: false });
        return j + 1;
      }
      if (c === "$" && source[j + 1] === "{") {
        tokens.push({ type: "template", value: text, index: start, head, open: true });
        templates.push(0);
        return j + 2;
      }
      text += c;
      j += 1;
    }
    tokens.push({ type: "template", value: text, index: start, head, open: false });
    return n;
  };

  while (i < n) {
    const c = source[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v" || c === " " || c === "﻿") {
      i += 1;
      continue;
    }
    if (c === "/" && source[i + 1] === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? n : end;
      continue;
    }
    if (c === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let text = "";
      while (j < n && source[j] !== c && source[j] !== "\n") {
        if (source[j] === "\\") {
          text += source.slice(j, j + 2);
          j += 2;
        } else {
          text += source[j];
          j += 1;
        }
      }
      tokens.push({ type: "string", value: text, index: i });
      i = j + 1;
      continue;
    }
    if (c === "`") {
      i = readTemplate(i + 1, true);
      continue;
    }
    if (c === "{" && templates.length > 0) {
      templates[templates.length - 1] += 1;
      tokens.push({ type: "punct", value: c, index: i });
      i += 1;
      continue;
    }
    if (c === "}" && templates.length > 0) {
      if (templates[templates.length - 1] === 0) {
        templates.pop();
        i = readTemplate(i + 1, false);
        continue;
      }
      templates[templates.length - 1] -= 1;
      tokens.push({ type: "punct", value: c, index: i });
      i += 1;
      continue;
    }
    if (c === "/" && regexAllowed()) {
      let j = i + 1;
      let inClass = false;
      let ok = false;
      while (j < n && source[j] !== "\n") {
        const d = source[j];
        if (d === "\\") j += 2;
        else {
          if (d === "[") inClass = true;
          else if (d === "]") inClass = false;
          else if (d === "/" && !inClass) {
            ok = true;
            break;
          }
          j += 1;
        }
      }
      if (ok) {
        j += 1;
        while (j < n && /[a-z]/i.test(source[j])) j += 1;
        tokens.push({ type: "regex", value: source.slice(i, j), index: i });
        i = j;
        continue;
      }
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(source[i + 1] ?? ""))) {
      let j = i + 1;
      while (j < n && /[0-9a-zA-Z_.]/.test(source[j])) j += 1;
      tokens.push({ type: "number", value: source.slice(i, j), index: i });
      i = j;
      continue;
    }
    if (NAME_START.test(c)) {
      let j = i + 1;
      while (j < n && NAME_PART.test(source[j])) j += 1;
      tokens.push({ type: "name", value: source.slice(i, j), index: i });
      i = j;
      continue;
    }
    const multi = MULTI_PUNCT.find((p) => source.startsWith(p, i));
    if (multi !== undefined && !(multi === "?." && /[0-9]/.test(source[i + 2] ?? ""))) {
      tokens.push({ type: "punct", value: multi, index: i });
      i += multi.length;
      continue;
    }
    tokens.push({ type: "punct", value: c, index: i });
    i += 1;
  }
  return tokens;
}

function lineAndColumn(source, index) {
  let line = 1;
  let lineStart = 0;
  for (let k = 0; k < index; k++) {
    if (source[k] === "\n") {
      line += 1;
      lineStart = k + 1;
    }
  }
  return { line, column: index - lineStart + 1 };
}

const isPunct = (tok, value) => tok !== undefined && tok.type === "punct" && tok.value === value;

/**
 * Finds banned timer uses in one source text. Returns [{ name, how, line, column }].
 * @param {string} source
 * @param {string[]} [banned]
 * @returns {TimerUse[]}
 */
export function findTimerUses(source, banned = DEFAULT_BANNED) {
  const tokens = tokenize(source);
  const hits = [];
  for (let k = 0; k < tokens.length; k++) {
    const tok = tokens[k];
    const isStaticText = tok.type === "string" || (tok.type === "template" && tok.head === true && tok.open === false);
    if (tok.type === "name" && banned.includes(tok.value)) {
      // Walk back over a member chain (a.b.setTimeout) to see if it is a typeof check.
      let j = k - 1;
      while ((isPunct(tokens[j], ".") || isPunct(tokens[j], "?.")) && tokens[j - 1]?.type === "name") j -= 2;
      if (tokens[j]?.type === "name" && tokens[j].value === "typeof") continue;
      const next = tokens[k + 1];
      const call = isPunct(next, "(") || (isPunct(next, "?.") && isPunct(tokens[k + 2], "("));
      hits.push({ name: tok.value, how: call ? "call" : "reference", ...lineAndColumn(source, tok.index) });
    } else if (isStaticText && banned.includes(tok.value) && isPunct(tokens[k - 1], "[") && isPunct(tokens[k + 1], "]")) {
      hits.push({ name: tok.value, how: "element access", ...lineAndColumn(source, tok.index) });
    }
  }
  return hits;
}

function listSources(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) listSources(path, out);
    else if (SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext)) && !DECLARATION_FILE.test(entry.name)) out.push(path);
  }
  return out;
}

/** The clock's driver file, the one file allowed to touch wall-time timers by default. */
export const DEFAULT_ALLOWED = join("clock", "driver.ts");

/**
 * Lints every source file under `root`. Returns { files, findings, missingAllowed }.
 * `allow` paths are files that may use the banned names (resolved against cwd);
 * by default only <root>/clock/driver.ts.
 * @param {LintOptions} options
 * @returns {LintResult}
 */
export function lintTimers({ root, allow, banned = DEFAULT_BANNED, exclude = [], cwd = process.cwd() }) {
  const rootPath = resolve(cwd, root);
  const allowPaths = (allow ?? [join(root, DEFAULT_ALLOWED)]).map((p) => resolve(cwd, p));
  const missingAllowed = allowPaths.filter((p) => !existsSync(p)).map((p) => relative(cwd, p));
  const files = listSources(rootPath).filter((f) => !exclude.some((text) => f.includes(text)));
  const findings = [];
  for (const file of files) {
    if (allowPaths.includes(file)) continue;
    for (const hit of findTimerUses(readFileSync(file, "utf8"), banned)) findings.push({ file: relative(cwd, file), ...hit });
  }
  return { files: files.map((f) => relative(cwd, f)), findings, missingAllowed };
}

function parseArgs(argv) {
  const options = { root: undefined, allow: undefined, banned: [...DEFAULT_BANNED], exclude: [], json: false };
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k];
    const value = () => {
      const v = argv[++k];
      if (v === undefined) throw new Error(`${arg} needs a value`);
      return v;
    };
    if (arg === "--allow") (options.allow ??= []).push(value());
    else if (arg === "--ban") options.banned.push(value());
    else if (arg === "--exclude") options.exclude.push(value());
    else if (arg === "--json") options.json = true;
    else if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
    else if (options.root === undefined) options.root = arg;
    else throw new Error(`only one folder, got ${options.root} and ${arg}`);
  }
  if (options.root === undefined) throw new Error("give the src folder to check");
  return options;
}

function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
    if (!existsSync(options.root) || !statSync(options.root).isDirectory()) throw new Error(`no such folder: ${options.root}`);
  } catch (error) {
    console.error(`lint-timers: ${error.message}`);
    console.error("usage: node lint-timers.mjs <src-folder> [--allow <file>]... [--ban <name>]... [--exclude <text>]... [--json]");
    return 2;
  }
  const result = lintTimers(options);
  for (const path of result.missingAllowed) console.error(`lint-timers: warning: allowed file ${path} does not exist (did the clock's driver move? pass --allow)`);
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else if (result.findings.length === 0) console.log(`lint-timers: ok, ${result.files.length} files, no ${options.banned.join(", ")} outside the clock's driver`);
  else {
    for (const f of result.findings) console.log(`${f.file}:${f.line}:${f.column}  ${f.name} (${f.how}) outside the clock's driver: schedule it on the game clock instead`);
    console.log(`lint-timers: ${result.findings.length} use${result.findings.length === 1 ? "" : "s"} of wall-time timers outside the clock's driver`);
  }
  return result.findings.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
