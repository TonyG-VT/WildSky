#!/usr/bin/env node
/**
 * readaloud: the read-aloud pass. Writes every spoken line at every level, with its slots filled by
 * example values, to OUT/<file>.txt; with --say it also speaks each level of each file into
 * OUT/<file>-<level>.m4a with macOS `say`, a short silence between lines, so the writer can listen
 * to every line as a player would hear it and rewrite what a real person wouldn't say. The .txt is
 * also the starting point of the cold read's input (references/cold-read.md).
 *
 *   node readaloud.mjs --out DIR [--say] [--voice Samantha] [--rate 175] [--gap 700]
 *                      [--levels a,b,c] [--values values.json] <file or folder>...
 *
 *   --out DIR       where the .txt and .m4a files go (made if missing; files of the same name are replaced)
 *   --say           also make the recordings (needs /usr/bin/say and /usr/bin/afconvert)
 *   --voice, --rate the `say` voice and words a minute (Riverheart used Samantha at 175)
 *   --gap MS        silence after each line in the recordings (default 700)
 *   --levels a,b    which levels, in this order (default: every level with words, in the order first seen;
 *                   a line with everyLevel or plain text is read at every level)
 *   --values FILE   a JSON object of slot values used when a line has no example of its own ({"name": "Sam"})
 *
 * Inputs: lines files, JSON lists and text files, as lines-input.mjs (beside this file) describes;
 * words on screen are skipped. Slots: {field} takes the line's example value (line.example, or
 * line.item.example), then --values; {a..b} is a counted run ("3, 4, 5, 6"). A slot with no value is
 * left as written and listed in the summary, since `say` would read its name.
 * Exit code: 0 done, 2 could not run (bad usage, unreadable input, no spoken lines, `say` failed).
 *
 * From Riverheart's ~/ai-runs/riverheart/content/tools/readaloud.mjs (lines lane, 2026-11-24), made
 * general for the studio's natural-lines skill on 2026-11-26: inputs, output folder, levels, voice,
 * rate and gap are arguments, and slot values can come from a file. Proven by selftest.mjs beside it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { displayName, inputFiles, parseInput } from "./lines-input.mjs";

const USAGE = `usage: node readaloud.mjs --out DIR [--say] [--voice Samantha] [--rate 175] [--gap 700] [--levels a,b] [--values FILE] <file or folder>...
exit 0: done; 2: could not run`;

function parseArgs(argv) {
  const args = { out: undefined, say: false, voice: "Samantha", rate: 175, gap: 700, levels: undefined, values: undefined, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--out") args.out = value();
    else if (a === "--say") args.say = true;
    else if (a === "--voice") args.voice = value();
    else if (a === "--rate") args.rate = Number(value());
    else if (a === "--gap") args.gap = Number(value());
    else if (a === "--levels") args.levels = value().split(",").map((s) => s.trim()).filter((s) => s !== "");
    else if (a === "--values") args.values = value();
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else args.paths.push(a);
  }
  if (args.help) return args;
  if (args.out === undefined) throw new Error("--out DIR is needed");
  if (args.paths.length === 0) throw new Error("give at least one file or folder of lines");
  if (!(args.rate > 0) || !(args.gap >= 0)) throw new Error("--rate must be above 0 and --gap 0 or more");
  return args;
}

/** Fills {field} and {from..to} from the values; returns { text, missing: [slot] }. */
export function fill(text, values) {
  const missing = [];
  const out = text.replace(/\{([A-Za-z_]\w*)(?:\.\.([A-Za-z_]\w*))?\}/g, (whole, a, b) => {
    if (b === undefined) {
      if (values[a] === undefined) {
        missing.push(whole);
        return whole;
      }
      return String(values[a]);
    }
    const from = Number(values[a]);
    const to = Number(values[b]);
    if (!Number.isInteger(from) || !Number.isInteger(to)) {
      missing.push(whole);
      return whole;
    }
    const step = from <= to ? 1 : -1;
    const run = [];
    for (let n = from; n !== to + step; n += step) run.push(n);
    return run.join(", ");
  });
  return { text: out, missing };
}

const stemOf = (file) => basename(file).replace(/\.lines\.json$/i, "").replace(/\.(json|txt)$/i, "");
const safe = (s) => s.replace(/[^A-Za-z0-9_-]+/g, "-");

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(`readaloud: ${e.message}\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  let defaults = {};
  let files;
  try {
    if (args.values !== undefined) defaults = JSON.parse(readFileSync(args.values, "utf8"));
    files = inputFiles(args.paths);
  } catch (e) {
    console.error(`readaloud: ${e.message}`);
    return 2;
  }
  if (args.say && (!existsSync("/usr/bin/say") || !existsSync("/usr/bin/afconvert"))) {
    console.error("readaloud: --say needs macOS /usr/bin/say and /usr/bin/afconvert");
    return 2;
  }
  const outDir = resolve(args.out);
  mkdirSync(outDir, { recursive: true });
  let made = 0;
  for (const file of files) {
    const name = displayName(file);
    let lines;
    try {
      lines = parseInput(file, readFileSync(file, "utf8")).lines;
    } catch (e) {
      console.error(`readaloud: ${name} is not readable: ${e.message}`);
      return 2;
    }
    if (lines.length === 0) continue;
    // Levels: as asked, else every named level with words, in the order first seen.
    const named = [];
    for (const line of lines) for (const { level } of line.levels) if (level !== "every level" && level !== "text" && !named.includes(level)) named.push(level);
    const levels = args.levels ?? (named.length > 0 ? named : ["every level"]);
    const width = Math.max(...levels.map((l) => l.length));
    const report = [`# ${basename(file)}: every line as it would be spoken, slots filled with example values`, ""];
    const spoken = Object.fromEntries(levels.map((l) => [l, []]));
    const missing = new Set();
    for (const line of lines) {
      const values = { ...defaults, ...(line.raw.item?.example ?? {}), ...(line.raw.example ?? {}) };
      const who = [line.speaker, line.intent].filter((x) => typeof x === "string" && x !== "").join(", ");
      report.push(`${line.id}${who === "" ? "" : `  (${who})`}`);
      for (const level of levels) {
        const entry = line.levels.find((l) => l.level === level) ?? line.levels.find((l) => l.level === "every level") ?? line.levels.find((l) => l.level === "text");
        if (entry === undefined) {
          report.push(`  ${level.padEnd(width)}  (no words at this level)`);
          continue;
        }
        const said = entry.captions.map((c) => {
          const f = fill(c, values);
          for (const m of f.missing) missing.add(m);
          return f.text;
        });
        report.push(`  ${level.padEnd(width)}  ${said.join(" | ")}`);
        spoken[level].push(`${said.join(" ")} [[slnc ${Math.round(args.gap)}]]`);
      }
      report.push("");
    }
    const stem = stemOf(file);
    writeFileSync(join(outDir, `${stem}.txt`), report.join("\n"));
    let recordings = 0;
    if (args.say) {
      for (const level of levels) {
        if (spoken[level].length === 0) continue;
        const base = join(outDir, `${stem}-${safe(level)}`);
        const text = join(outDir, `.${stem}-${safe(level)}.txt`);
        const aiff = `${base}.aiff`;
        writeFileSync(text, spoken[level].join("\n"));
        try {
          execFileSync("/usr/bin/say", ["-v", args.voice, "-r", String(args.rate), "-o", aiff, "-f", text], { stdio: ["ignore", "ignore", "pipe"] });
          execFileSync("/usr/bin/afconvert", ["-f", "m4af", "-d", "aac", aiff, `${base}.m4a`], { stdio: ["ignore", "ignore", "pipe"] });
        } catch (e) {
          console.error(`readaloud: say or afconvert failed for ${stem} ${level}: ${String(e.stderr ?? e.message).trim()}`);
          return 2;
        } finally {
          rmSync(aiff, { force: true });
          rmSync(text, { force: true });
        }
        recordings++;
      }
    }
    made++;
    console.log(
      `readaloud: ${displayName(join(outDir, `${stem}.txt`))}, ${lines.length} lines at ${levels.length} level${levels.length === 1 ? "" : "s"}` +
        (args.say ? `, ${recordings} recording${recordings === 1 ? "" : "s"}` : "") +
        (missing.size > 0 ? `; slots left as written (no example value): ${[...missing].join(" ")}` : ""),
    );
  }
  if (made === 0) {
    console.error(`readaloud: no spoken lines in ${args.paths.join(", ")}`);
    return 2;
  }
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
