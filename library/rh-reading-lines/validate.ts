/**
 * Structural checks for lines files and game configs, mirroring lines.schema.json
 * and game.schema.json, so the checker can take any JSON and report what is wrong
 * instead of failing. test/schema.test.ts holds the two in step with Ajv.
 */
import type { GameConfig, Line } from "./types.ts";

export interface Issue {
  /** Where, such as "lines[2].levels.early.text". */
  readonly path: string;
  readonly message: string;
}

export const LEVEL_IDS: readonly string[] = ["picture", "firstWords", "early", "reader", "fluent", "advanced"];
const PICTURE_LEVELS = new Set(["picture"]);

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const FIELD = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SLOT_ONLY = /^\{[A-Za-z_][A-Za-z0-9_]*\}$/;
const TEMPLATE = /^[A-Z][A-Z0-9_]*$/;
const MODE = /^[a-z][a-z0-9-]*$/;
const PICTURE_ID = /^[a-z0-9][a-z0-9-]*$/;

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const describe = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "an array" : typeof v === "string" ? "a string" : typeof v);

class Checks {
  readonly issues: Issue[] = [];

  add(path: string, message: string): void {
    this.issues.push({ path, message });
  }

  object(v: unknown, path: string): v is Obj {
    if (isObject(v)) return true;
    this.add(path, `must be an object, not ${describe(v)}`);
    return false;
  }

  keys(o: Obj, path: string, allowed: readonly string[], required: readonly string[] = [], hint?: (key: string) => string | undefined): void {
    for (const k of required) if (o[k] === undefined) this.add(path, `needs "${k}"`);
    for (const k of Object.keys(o)) {
      if (!allowed.includes(k)) this.add(`${path}.${k}`, hint?.(k) ?? `is not a known key here (${allowed.join(", ")})`);
    }
  }

  string(v: unknown, path: string, pattern?: RegExp, what?: string): v is string {
    if (typeof v !== "string") {
      this.add(path, `must be a string, not ${describe(v)}`);
      return false;
    }
    if (v.length === 0) {
      this.add(path, "must not be empty");
      return false;
    }
    if (pattern !== undefined && !pattern.test(v)) {
      this.add(path, `"${v}" is not ${what ?? `like ${String(pattern)}`}`);
      return false;
    }
    return true;
  }

  optionalString(o: Obj, key: string, path: string, allowEmpty = true): void {
    const v = o[key];
    if (v === undefined) return;
    if (typeof v !== "string") this.add(`${path}.${key}`, `must be a string, not ${describe(v)}`);
    else if (!allowEmpty && v.length === 0) this.add(`${path}.${key}`, "must not be empty");
  }

  boolean(o: Obj, key: string, path: string): void {
    const v = o[key];
    if (v !== undefined && typeof v !== "boolean") this.add(`${path}.${key}`, `must be true or false, not ${describe(v)}`);
  }

  /** A list of distinct non-empty strings, each matching `pattern` if given. */
  strings(v: unknown, path: string, options: { pattern?: RegExp; what?: string; minItems?: number } = {}): void {
    if (!Array.isArray(v)) {
      this.add(path, `must be a list of strings, not ${describe(v)}`);
      return;
    }
    if (options.minItems !== undefined && v.length < options.minItems) this.add(path, `needs at least ${options.minItems}`);
    const seen = new Set<string>();
    v.forEach((s, i) => {
      if (this.string(s, `${path}[${i}]`, options.pattern, options.what)) {
        if (seen.has(s)) this.add(`${path}[${i}]`, `"${s}" is listed twice`);
        seen.add(s);
      }
    });
  }
}

/** Checks the shape of a lines file. Each line with an issue is reported by index (and id when it has one). */
export function validateLinesFile(data: unknown): { lines: Line[]; fileIssues: Issue[]; lineIssues: Map<number, Issue[]> } {
  const file = new Checks();
  const lineIssues = new Map<number, Issue[]>();
  const lines: Line[] = [];
  if (!file.object(data, "(file)")) return { lines, fileIssues: file.issues, lineIssues };
  file.keys(data, "(file)", ["$schema", "sample", "note", "lines"], ["lines"]);
  file.optionalString(data, "$schema", "(file)");
  file.boolean(data, "sample", "(file)");
  file.optionalString(data, "note", "(file)");
  const list = data.lines;
  if (list !== undefined && !Array.isArray(list)) file.add("lines", `must be a list of lines, not ${describe(list)}`);
  if (Array.isArray(list)) {
    list.forEach((raw: unknown, i) => {
      const issues = validateLine(raw, `lines[${i}]`);
      if (issues.length === 0) lines.push(raw as Line);
      else lineIssues.set(i, issues);
    });
  }
  return { lines, fileIssues: file.issues, lineIssues };
}

/** Checks the shape of one line. */
export function validateLine(raw: unknown, path = "line"): Issue[] {
  const c = new Checks();
  if (!c.object(raw, path)) return c.issues;
  c.keys(raw, path, ["id", "sample", "speaker", "intent", "scene", "item", "invariants", "levels", "everyLevel", "icons", "notNumbers", "asWritten", "minute", "voice", "checks", "note"], ["id", "speaker", "intent"]);
  if (raw.id !== undefined) c.string(raw.id, `${path}.id`, ID, "an id (letters, digits, and . _ : -)");
  c.boolean(raw, "sample", path);
  if (raw.speaker !== undefined) c.string(raw.speaker, `${path}.speaker`);
  if (raw.intent !== undefined) c.string(raw.intent, `${path}.intent`);
  if (raw.scene !== undefined) c.string(raw.scene, `${path}.scene`);
  if (raw.item !== undefined) item(c, raw.item, `${path}.item`);
  if (raw.invariants !== undefined) invariants(c, raw.invariants, `${path}.invariants`);
  if (raw.levels !== undefined && c.object(raw.levels, `${path}.levels`)) {
    const levels = raw.levels;
    for (const [id, entry] of Object.entries(levels)) {
      const p = `${path}.levels.${id}`;
      if (!LEVEL_IDS.includes(id)) c.add(p, `is not a level (${LEVEL_IDS.join(", ")})`);
      else if (PICTURE_LEVELS.has(id)) pictureLevel(c, entry, p);
      else textLevel(c, entry, p);
    }
  }
  if (raw.everyLevel !== undefined) textLevel(c, raw.everyLevel, `${path}.everyLevel`);
  if (raw.icons !== undefined) c.strings(raw.icons, `${path}.icons`);
  if (raw.notNumbers !== undefined) c.strings(raw.notNumbers, `${path}.notNumbers`);
  if (raw.asWritten !== undefined) c.strings(raw.asWritten, `${path}.asWritten`);
  if (raw.minute !== undefined) c.string(raw.minute, `${path}.minute`, /^\d+:\d\d$/, "a minute such as \"2:35\"");
  if (raw.voice !== undefined && c.object(raw.voice, `${path}.voice`)) {
    for (const [id, clip] of Object.entries(raw.voice)) {
      const p = `${path}.voice.${id}`;
      if (!LEVEL_IDS.includes(id)) c.add(p, `is not a level (${LEVEL_IDS.join(", ")})`);
      if (c.object(clip, p)) {
        c.keys(clip, p, ["clip", "alignment", "voiceId", "model", "hash"]);
        for (const k of ["clip", "voiceId", "model", "hash"]) c.optionalString(clip, k, p);
        const a = clip.alignment;
        if (a !== undefined && typeof a !== "string" && !isObject(a)) c.add(`${p}.alignment`, `must be a string or an object, not ${describe(a)}`);
      }
    }
  }
  if (raw.checks !== undefined) c.object(raw.checks, `${path}.checks`);
  c.optionalString(raw, "note", path);
  return c.issues;
}

function item(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  c.keys(v, path, ["template", "mode", "fields", "spec", "example"], ["template", "mode", "fields"]);
  if (v.template !== undefined) c.string(v.template, `${path}.template`, TEMPLATE, "a MathCore template name such as TEN");
  if (v.mode !== undefined) c.string(v.mode, `${path}.mode`, MODE, "a MathCore mode name such as complete-ten");
  if (v.fields !== undefined) c.strings(v.fields, `${path}.fields`, { pattern: FIELD, what: "a field name" });
  if (v.spec !== undefined) c.object(v.spec, `${path}.spec`);
  if (v.example !== undefined && c.object(v.example, `${path}.example`)) {
    for (const [k, n] of Object.entries(v.example)) {
      if (!FIELD.test(k)) c.add(`${path}.example.${k}`, "is not a field name");
      if (typeof n !== "number" || !Number.isInteger(n)) c.add(`${path}.example.${k}`, `must be a whole number, not ${describe(n)}`);
    }
  }
}

function invariants(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  c.keys(v, path, ["numbers", "unknown", "op", "situation", "answerForm", "question", "names", "noun", "mathWords", "events"]);
  if (v.numbers !== undefined) c.strings(v.numbers, `${path}.numbers`, { pattern: FIELD, what: "a field name" });
  if (v.unknown !== undefined) c.string(v.unknown, `${path}.unknown`, FIELD, "a field name");
  if (v.op !== undefined && v.op !== "+" && v.op !== "-" && v.op !== "−") c.add(`${path}.op`, `must be "+" or "−", not ${JSON.stringify(v.op)}`);
  if (v.situation !== undefined) c.string(v.situation, `${path}.situation`);
  if (v.answerForm !== undefined && v.answerForm !== "number" && v.answerForm !== "sentence" && v.answerForm !== "groups") {
    c.add(`${path}.answerForm`, `must be number, sentence or groups, not ${JSON.stringify(v.answerForm)}`);
  }
  const q = v.question;
  if (q !== undefined) {
    if (typeof q === "string") c.string(q, `${path}.question`);
    else if (isObject(q)) {
      if (Object.keys(q).length === 0) c.add(`${path}.question`, "needs at least one level's wording");
      for (const [id, s] of Object.entries(q)) {
        if (!LEVEL_IDS.includes(id)) c.add(`${path}.question.${id}`, `is not a level (${LEVEL_IDS.join(", ")})`);
        c.string(s, `${path}.question.${id}`);
      }
    } else c.add(`${path}.question`, `must be a string, or one string per level, not ${describe(q)}`);
  }
  if (v.names !== undefined) c.strings(v.names, `${path}.names`);
  if (v.noun !== undefined) {
    if (typeof v.noun === "string") c.string(v.noun, `${path}.noun`);
    else c.strings(v.noun, `${path}.noun`, { minItems: 1 });
  }
  if (v.mathWords !== undefined) c.strings(v.mathWords, `${path}.mathWords`);
  if (v.events !== undefined) {
    if (!Array.isArray(v.events)) c.add(`${path}.events`, `must be a list of strings, not ${describe(v.events)}`);
    else v.events.forEach((e, i) => typeof e !== "string" && c.add(`${path}.events[${i}]`, `must be a string, not ${describe(e)}`));
  }
}

function textLevel(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  c.keys(v, path, ["text", "icons", "declared", "note"], ["text"], (k) =>
    k === "strip" ? "a picture strip belongs to the picture level; a text level has text" : undefined,
  );
  const t = v.text;
  if (t !== undefined) {
    if (typeof t === "string") c.string(t, `${path}.text`);
    else if (Array.isArray(t)) {
      if (t.length === 0) c.add(`${path}.text`, "needs at least one caption");
      t.forEach((s, i) => c.string(s, `${path}.text[${i}]`));
    } else c.add(`${path}.text`, `must be a caption or a list of captions, not ${describe(t)}`);
  }
  if (v.icons !== undefined) c.strings(v.icons, `${path}.icons`);
  if (v.declared !== undefined) c.strings(v.declared, `${path}.declared`);
  c.optionalString(v, "note", path);
}

function pictureLevel(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  c.keys(v, path, ["strip", "note"], ["strip"], (k) =>
    k === "text" ? "Picture has nothing to read: it shows the strip and plays the Early recording" : k === "icons" || k === "declared" ? "Picture has no words; put pictures in the strip" : undefined,
  );
  const strip = v.strip;
  if (strip !== undefined) {
    if (!Array.isArray(strip)) c.add(`${path}.strip`, `must be a list of frames, not ${describe(strip)}`);
    else {
      if (strip.length === 0) c.add(`${path}.strip`, "needs at least one frame");
      strip.forEach((f, i) => frame(c, f, `${path}.strip[${i}]`));
    }
  }
  c.optionalString(v, "note", path);
}

function frame(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  c.keys(v, path, ["show", "with", "note"], ["show"]);
  const show = v.show;
  if (show !== undefined) {
    if (!Array.isArray(show)) c.add(`${path}.show`, `must be a list of things to show, not ${describe(show)}`);
    else {
      if (show.length === 0) c.add(`${path}.show`, "needs at least one thing to show");
      show.forEach((e, i) => element(c, e, `${path}.show[${i}]`));
    }
  }
  const w = v.with;
  if (w !== undefined && (typeof w !== "number" || !Number.isInteger(w) || w < 1)) c.add(`${path}.with`, `must be a caption number from 1, not ${JSON.stringify(w)}`);
  c.optionalString(v, "note", path);
}

const ELEMENT_KINDS = ["numeral", "group", "icon", "symbol", "countRun"] as const;

function element(c: Checks, v: unknown, path: string): void {
  if (!c.object(v, path)) return;
  // A counted run may carry an icon ("rings count themselves"), so icon beside countRun is not a second kind.
  const kinds = ELEMENT_KINDS.filter((k) => v[k] !== undefined && !(k === "icon" && v.countRun !== undefined));
  if (kinds.length !== 1) {
    c.add(path, kinds.length === 0 ? `needs one of ${ELEMENT_KINDS.join(", ")}` : `has ${kinds.join(" and ")}: give one`);
    return;
  }
  const slot = (key: string): void => {
    const s = v[key];
    if (s !== undefined && c.string(s, `${path}.${key}`) && !SLOT_ONLY.test(s)) c.add(`${path}.${key}`, `"${s}" is not a slot: a number comes from the item, written as {field}`);
  };
  const on = (): void => {
    if (v.on !== undefined) c.string(v.on, `${path}.on`);
  };
  const picture = (key: string): void => {
    if (v[key] !== undefined) c.string(v[key], `${path}.${key}`, PICTURE_ID, "a picture id (lowercase letters, digits and -)");
  };
  const state = (): void => {
    if (v.state !== undefined) c.string(v.state, `${path}.state`);
  };
  switch (kinds[0]) {
    case "numeral":
      c.keys(v, path, ["numeral", "on"]);
      slot("numeral");
      on();
      break;
    case "group":
      c.keys(v, path, ["group", "count", "label", "state", "on"], ["count"]);
      picture("group");
      slot("count");
      slot("label");
      state();
      on();
      break;
    case "icon":
      c.keys(v, path, ["icon", "state", "on"]);
      picture("icon");
      state();
      on();
      break;
    case "symbol":
      c.keys(v, path, ["symbol", "on"]);
      c.string(v.symbol, `${path}.symbol`);
      on();
      break;
    case "countRun": {
      c.keys(v, path, ["countRun", "icon", "on"]);
      const run = v.countRun;
      if (c.object(run, `${path}.countRun`)) {
        c.keys(run, `${path}.countRun`, ["from", "to"], ["to"]);
        for (const key of ["from", "to"]) {
          const s = run[key];
          if (s !== undefined && c.string(s, `${path}.countRun.${key}`) && !SLOT_ONLY.test(s)) c.add(`${path}.countRun.${key}`, `"${s}" is not a slot: write {field}`);
        }
      }
      picture("icon");
      on();
      break;
    }
    default:
      break;
  }
}

/** Checks the shape of a game config. */
export function validateGame(data: unknown): Issue[] {
  const c = new Checks();
  if (!c.object(data, "(game)")) return c.issues;
  const lists = ["speakers", "intents", "names", "icons", "mathWords", "taughtSymbols", "pictures", "spacheWords"];
  c.keys(data, "(game)", ["$schema", "sample", "note", "levels", "words", ...lists]);
  c.optionalString(data, "$schema", "(game)");
  c.boolean(data, "sample", "(game)");
  c.optionalString(data, "note", "(game)");
  if (data.levels !== undefined) {
    c.strings(data.levels, "levels", { minItems: 1 });
    if (Array.isArray(data.levels)) data.levels.forEach((l, i) => typeof l === "string" && !LEVEL_IDS.includes(l) && c.add(`levels[${i}]`, `"${l}" is not a level (${LEVEL_IDS.join(", ")})`));
  }
  for (const key of lists) if (data[key] !== undefined) c.strings(data[key], key);
  if (data.words !== undefined && c.object(data.words, "words")) for (const [k, v] of Object.entries(data.words)) c.strings(v, `words.${k}`);
  return c.issues;
}

/** Reads a game config, throwing with every problem if its shape is wrong. */
export function parseGame(data: unknown): GameConfig {
  const issues = validateGame(data);
  if (issues.length > 0) throw new Error(`game config: ${issues.map((i) => `${i.path} ${i.message}`).join("; ")}`);
  return data as GameConfig;
}
