#!/usr/bin/env node
/**
 * check-lines: checks lines files against the level table (levels.json),
 * the word data (words.json) and MathCore's item fields (items.json), and
 * reports per line and per level.
 *
 *   node library/rh-reading-lines/check-lines.mjs [--game game.json] [--rules folder] [--json] [--notes] path...
 *
 * A path is a *.lines.json file or a folder searched for them. Run with Node 22.18.
 * Exit 0: no errors (warnings and notes allowed). 1: errors. 2: could not run.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const USAGE = `usage: node library/rh-reading-lines/check-lines.mjs [--game game.json] [--rules folder] [--json] [--notes] path...
  path      a *.lines.json file, or a folder searched for *.lines.json
  --game    the game config (game.schema.json): levels played, speakers, names, icons, math words...
  --rules   a folder with levels.json, words.json and items.json (default: the folder containing this command)
  --json    print the report as JSON
  --notes   also print info notes (declared words, unused fields, readability not run)
exit 0: no errors; 1: errors; 2: could not run`;

class UsageError extends Error {}

function parseArgs(argv) {
  const args = { game: undefined, rules: root, json: false, notes: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new UsageError(`${a} needs a value`);
      return v;
    };
    if (a === "--game") args.game = value();
    else if (a === "--rules") args.rules = value();
    else if (a === "--json") args.json = true;
    else if (a === "--notes") args.notes = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a.startsWith("-")) throw new UsageError(`unknown option ${a}`);
    else args.paths.push(a);
  }
  if (!args.help && args.paths.length === 0) throw new UsageError("give at least one lines file or folder");
  return args;
}

function readJson(path, what) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    throw new UsageError(`cannot read ${what} ${path}: ${e.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new UsageError(`${what} ${path} is not JSON: ${e.message}`);
  }
}

function linesFiles(path) {
  let stat;
  try {
    stat = statSync(path);
  } catch {
    throw new UsageError(`no such file or folder: ${path}`);
  }
  if (stat.isFile()) return [path];
  const out = [];
  for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && !entry.name.startsWith(".")) out.push(...linesFiles(full));
    } else if (entry.name.endsWith(".lines.json")) out.push(full);
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  let lib;
  try {
    lib = await import("./index.ts");
  } catch (e) {
    throw new UsageError(`cannot load ./index.ts (use Node 22.18): ${e.message}`);
  }
  const rules = {
    levels: readJson(join(args.rules, "levels.json"), "level table"),
    words: readJson(join(args.rules, "words.json"), "word data"),
    items: readJson(join(args.rules, "items.json"), "item table"),
  };
  const game = args.game === undefined ? undefined : readJson(args.game, "game config");
  let checker;
  try {
    checker = lib.createChecker({ ...rules, ...(game === undefined ? {} : { game }) });
  } catch (e) {
    throw new UsageError(e.message);
  }

  const files = [];
  const unreadable = [];
  for (const p of args.paths) {
    for (const file of linesFiles(p)) {
      const rel = relative(process.cwd(), file);
      const name = rel === "" || rel.startsWith("..") ? resolve(file) : rel;
      try {
        files.push({ name, data: JSON.parse(readFileSync(file, "utf8")) });
      } catch (e) {
        unreadable.push({ file: name, message: e.message });
      }
    }
  }
  if (files.length === 0 && unreadable.length === 0) throw new UsageError(`no *.lines.json files in ${args.paths.join(", ")}`);
  const report = checker.checkFiles(files);
  const ok = report.ok && unreadable.length === 0;

  if (args.json) {
    console.log(JSON.stringify({ ...report, unreadable, ok }, null, 2));
  } else {
    for (const u of unreadable) console.log(`${u.file}  not readable as JSON: ${u.message}`);
    if (unreadable.length > 0) console.log("");
    console.log(lib.formatReport(report, { notes: args.notes }));
    if (unreadable.length > 0) console.log(`check-lines: ${unreadable.length} file${unreadable.length === 1 ? "" : "s"} not readable (fails)`);
  }
  return ok ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    if (e instanceof UsageError) {
      console.error(`check-lines: ${e.message}`);
      if (/give at least one|unknown option|needs a value/.test(e.message)) console.error(USAGE);
    } else console.error(e);
    process.exitCode = 2;
  },
);
