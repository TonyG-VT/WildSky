/**
 * lines-input: how natural-speech.mjs, slop-check.mjs and readaloud.mjs read their inputs. Copy it
 * with them.
 *
 * A path is a file, or a folder searched for .json and .txt files (not inside dot-folders or
 * node_modules). What a file can hold:
 *   - A lines file: {"lines": [{"id", "speaker", "intent", "levels": {"<level>": {"text": "..." or
 *     ["caption", "caption"]}}, "everyLevel": {"text": ...}, "text": ...}]}. levels, everyLevel and
 *     text are each optional. A level entry without text (a picture-only level, say) has no words.
 *   - Words on screen: {"texts": [{"id", "kind", "text"}]}.
 *   - A JSON list of strings, or of objects shaped like a line (spoken), or like a screen text when
 *     the tool is given --screen.
 *   - Any other file (.txt): one line per row; blank rows and rows starting with # are skipped.
 *     Spoken, or screen words with --screen.
 * JSON holding none of these (a game config, say) gives nothing, and the tools skip it.
 *
 * Written for the natural-lines skill on 2026-11-26 from the readers in Riverheart's
 * tools/lines/natural-speech.mjs and slop-check.mjs (2026-11-24).
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const captionsOf = (entry) =>
  entry === undefined || entry === null || entry.text === undefined ? [] : (Array.isArray(entry.text) ? entry.text : [entry.text]).filter((t) => typeof t === "string");

/** One spoken line as { id, speaker, intent, levels: [{ level, captions }], raw }: only levels with words. */
export function toLine(x, i) {
  const levels = [];
  for (const [level, entry] of Object.entries(x.levels ?? {})) {
    const captions = captionsOf(entry);
    if (captions.length > 0) levels.push({ level, captions });
  }
  const every = captionsOf(x.everyLevel);
  if (every.length > 0) levels.push({ level: "every level", captions: every });
  const own = captionsOf(x);
  if (own.length > 0) levels.push({ level: "text", captions: own });
  return { id: x.id ?? `#${i + 1}`, speaker: x.speaker, intent: x.intent, levels, raw: x };
}

/** One screen text as { id, kind, text }; text is undefined when it isn't a string. */
export function toText(x, i) {
  return { id: x.id ?? `#${i + 1}`, kind: x.kind ?? "screen", text: typeof x.text === "string" ? x.text : undefined };
}

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isItem = (x) => isObject(x) && (x.text !== undefined || x.levels !== undefined || x.everyLevel !== undefined);

/** What one file holds: { lines, texts }. `screen` reads plain lists and text files as words on screen. */
export function parseInput(file, raw, { screen = false } = {}) {
  if (/\.json$/i.test(file)) {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) {
      const items = data
        .map((x, i) => (typeof x === "string" ? { id: `#${i + 1}`, text: x } : isItem(x) ? { ...x, id: x.id ?? `#${i + 1}` } : null))
        .filter((x) => x !== null);
      return screen ? { lines: [], texts: items.map(toText) } : { lines: items.map(toLine), texts: [] };
    }
    if (isObject(data)) {
      return {
        lines: Array.isArray(data.lines) ? data.lines.filter(isObject).map(toLine) : [],
        texts: Array.isArray(data.texts) ? data.texts.filter(isObject).map(toText) : [],
      };
    }
    return { lines: [], texts: [] };
  }
  const rows = raw
    .split(/\r?\n/)
    .map((t, i) => ({ id: `row ${i + 1}`, text: t.trim() }))
    .filter((r) => r.text !== "" && !r.text.startsWith("#"));
  return screen ? { lines: [], texts: rows.map(toText) } : { lines: rows.map(toLine), texts: [] };
}

/** Every file the paths name: files as given, folders searched. Throws on a missing path. */
export function inputFiles(paths) {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((e) => {
        const full = join(dir, e.name);
        if (e.isDirectory()) return e.name.startsWith(".") || e.name === "node_modules" ? [] : walk(full);
        return /\.(json|txt)$/i.test(e.name) ? [full] : [];
      });
  return paths.flatMap((p) => {
    const full = resolve(p);
    let stat;
    try {
      stat = statSync(full);
    } catch {
      throw new Error(`no such file or folder: ${p}`);
    }
    return stat.isFile() ? [full] : walk(full);
  });
}

/** A file's name for messages: relative to the current folder when it is inside it. */
export const displayName = (file) => {
  const rel = relative(process.cwd(), file);
  return rel === "" || rel.startsWith("..") ? file : rel;
};

/** Text as the lists see it: curly quotes made straight, slots ({start}, {name}, {a..b}) read as one plain number. */
export const straight = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
export const unslot = (s) => straight(s).replace(/\{[^}]*\}/g, "7");
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export { escape };
/** A phrase as a whole-word pattern; its last word may end in -s, -es, -ed or -ing. */
export const wordPattern = (phrase) => new RegExp(`(?<![\\p{L}\\p{N}'])${escape(phrase)}(?:s|es|ed|ing)?(?![\\p{L}\\p{N}'])`, "iu");
