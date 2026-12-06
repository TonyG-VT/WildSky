import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const jsonText = value => JSON.stringify(value, null, 2) + '\n';
export const readText = file => fs.readFileSync(file, 'utf8');
export const relativeFile = (root, file) => path.relative(root, file).split(path.sep).join('/');

export function readJson(file) {
  const source = readText(file);
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new Error(`${file}: invalid JSON (${error.message})`);
  }
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

export function writeJson(file, value) {
  writeText(file, jsonText(value));
}

// Only absence is a stale build. Permission errors and directories are input errors.
export function matchesFile(file, expected) {
  try {
    return fs.readFileSync(file).equals(Buffer.from(expected, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export function filesIn(folder, suffix) {
  return fs.readdirSync(folder, { withFileTypes: true })
    .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(suffix))
    .map(entry => entry.name).sort(compare);
}

function optionsFrom(args, spec) {
  const options = Object.create(null);
  options.off = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    const name = token.slice(2);
    if (!token.startsWith('--') || !Object.hasOwn(spec, name)) {
      throw new Error(`Unknown argument ${token}.`);
    }
    if (spec[name] === 'flag') {
      options[name] = true;
      continue;
    }
    if (i + 1 === args.length || args[i + 1].startsWith('--')) {
      throw new Error(`Give ${token} a value.`);
    }
    if (spec[name] === 'many') {
      options[name] ??= [];
      do { options[name].push(args[++i]); }
      while (i + 1 < args.length && !args[i + 1].startsWith('--'));
    } else if (name === 'off') {
      options.off.push(args[++i]);
    } else {
      options[name] = args[++i];
    }
  }
  return options;
}

export async function runCli(name, spec, work) {
  const args = process.argv.slice(2);
  const findings = [];
  const ctx = {
    extra: {}, details: [],
    path(file) {
      if (typeof file !== 'string' || !file.trim()) throw new Error('Expected a file or folder path.');
      return path.resolve(this.root, file);
    },
    find(file, where, check, level, message) {
      if (!this.off.has(check)) findings.push({ file, where: String(where), check, level, message });
    },
    report() {
      const fails = findings.filter(row => row.level === 'fail').length;
      const warnings = findings.filter(row => row.level === 'warn').length;
      return { ok: fails === 0, fails, warnings, findings, ...this.extra };
    }
  };
  let inputError = false;
  try {
    ctx.options = optionsFrom(args, { root: 'value', config: 'value', json: 'flag', off: 'value', ...spec });
    ctx.root = path.resolve(ctx.options.root ?? '.');
    ctx.off = new Set(ctx.options.off);
    await work(ctx);
  } catch (error) {
    inputError = true;
    findings.push({ file: error.path ?? name, where: 'input', check: 'input-error', level: 'fail',
      message: String(error.message ?? error).replace(/\s*\r?\n\s*/g, ' ') });
  }
  const report = ctx.report();
  if (args.includes('--json')) {
    process.stdout.write(jsonText(report));
  } else {
    const stream = ctx.stdout !== undefined ? process.stderr : process.stdout;
    if (report.ok && ctx.stdout !== undefined) process.stdout.write(ctx.stdout);
    for (const line of ctx.details) stream.write(line + '\n');
    let infoRows = findings;
    const printFinding = row => {
      const oneLine = `${row.file}:${row.where}  ${row.check}: ${row.message}`.replace(/[\r\n]+/g, ' ');
      stream.write(oneLine + '\n');
    };
    if (ctx.infoHeading) {
      findings.filter(row => row.level !== 'info').forEach(printFinding);
      infoRows = findings.filter(row => row.level === 'info');
      if (infoRows.length) stream.write(ctx.infoHeading + '\n');
    }
    infoRows.forEach(printFinding);
    stream.write(`${name}: ${report.fails} failed, ${report.warnings} warnings\n`);
  }
  process.exitCode = inputError ? 2 : report.ok ? 0 : 1;
}

const defaultPaths = {
  beats: 'content/story/beats.json', people: 'content/story/people',
  scenes: 'content/story/scenes', ink: 'content/story/ink',
  lines: 'content/lines', index: 'content/lines/index.json', changes: 'content/lines/changes'
};

export function loadConfig(ctx) {
  const file = ctx.path(ctx.options.config ?? 'tools/story/story.config.json');
  const config = readJson(file);
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error(`${file}: expected a configuration object.`);
  }
  return { ...defaultPaths, ...config };
}

function records(file, field) {
  const list = readJson(file)?.[field];
  if (!Array.isArray(list)) throw new Error(`${file}: expected a list named ${field}.`);
  for (const [index, row] of list.entries()) {
    if (typeof row?.id !== 'string' || !row.id.trim()) {
      throw new Error(`${file}: ${field} item ${index + 1} needs a string id.`);
    }
  }
  return list;
}

export const loadBeats = (ctx, config) => records(ctx.path(config.beats), 'beats');

export function loadLines(ctx, config) {
  const lines = [];
  const byId = new Map();
  const groups = new Map();
  for (const name of filesIn(ctx.path(config.lines), '.lines.json')) {
    const file = relativeFile(ctx.root, ctx.path(path.join(config.lines, name)));
    for (const raw of records(ctx.path(file), 'lines')) {
      const line = { ...raw, file };
      lines.push(line);
      if (!byId.has(line.id)) byId.set(line.id, line);
      if (line.group) {
        if (!groups.has(line.group)) groups.set(line.group, []);
        groups.get(line.group).push(line);
      }
    }
  }
  for (const versions of groups.values()) versions.sort((a, b) => compare(a.id, b.id));
  return { lines, byId, groups };
}

export function loadPeople(ctx, config) {
  const folder = ctx.path(config.people);
  let names;
  try {
    names = filesIn(folder, '.json');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const cards = new Map();
  for (const name of names) {
    const card = readJson(path.join(folder, name));
    if (typeof card?.id !== 'string' || !card.id) throw new Error(`${name}: person card needs an id.`);
    cards.set(card.id, card);
  }
  return cards;
}

export function duplicateIds(ctx, lines, byId) {
  for (const line of lines) {
    if (byId.get(line.id) !== line) {
      ctx.find(line.file, line.id, 'dup-id', 'fail', `Give this line a unique id. It also appears in ${byId.get(line.id).file}.`);
    }
  }
}

export function fillSlots(line, onMissing) {
  return String(line.text ?? '').replace(/\{([\w.-]+)\}/g, (slot, name) => {
    if (line.example && Object.hasOwn(line.example, name) && line.example[name] != null) {
      return String(line.example[name]);
    }
    if (onMissing) {
      onMissing(name);
      return '';
    }
    return slot;
  });
}

export function wordCount(text) {
  return (text.match(/[\p{L}\p{N}]+(?:['’‐‑-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export function lineHash(speaker, text) {
  return createHash('sha256').update(`${speaker}\n${text}`, 'utf8').digest('hex').slice(0, 12);
}

export function requiredPath(ctx, name) {
  if (!ctx.options[name]) throw new Error(`Give --${name} a path.`);
  return ctx.path(ctx.options[name]);
}

export function numberOption(ctx, name, fallback, { integer, min = -Infinity, max = Infinity } = {}) {
  const raw = ctx.options[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value) || (integer && !Number.isSafeInteger(value))) {
    throw new Error(`--${name} needs ${integer ? 'an integer' : 'a number'}.`);
  }
  if (value < min || value > max) throw new Error(`--${name} is out of range (${raw}).`);
  return value;
}

export function readerList(value, where) {
  if (!Array.isArray(value)) throw new Error(`${where} must contain a list.`);
  return value;
}

export function readerStrings(record, fields, where) {
  for (const field of fields) {
    if (typeof record?.[field] !== 'string' || !record[field].trim()) {
      throw new Error(`${where} needs a nonempty ${field} string.`);
    }
  }
}

// Mulberry32 uses only 32-bit integer operations so its sequence is reproducible.
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(items, random) {
  const result = Array.from(items);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const proportion = (count, total) => total ? count / total : null;
export const percent = share => share === null ? 'n/a' : `${Number((100 * share).toFixed(1))}%`;

// A reader can put several drafts in prose, with braces and quotes inside its reasons.
// Scan from the latest candidate start and stop at its balanced closing brace.
function objectAt(text, start) {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '\\') {
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (!quoted) {
      if (ch === '{') depth++;
      if (ch === '}' && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); }
        catch { return null; }
      }
    }
  }
  return null;
}

export function readAnswer(file, fields) {
  let text = readText(file);
  let outer;
  try { outer = JSON.parse(text); } catch { /* A raw reader answer can include prose. */ }
  const hasFields = object => object && typeof object === 'object' &&
    fields.every(field => Object.hasOwn(object, field));
  if (hasFields(outer)) return outer;
  const enclosed = outer?.response ?? outer?.result;
  if (enclosed !== undefined) text = typeof enclosed === 'string' ? enclosed : JSON.stringify(enclosed);
  for (let i = text.lastIndexOf('{'); i >= 0; i = text.lastIndexOf('{', i - 1)) {
    const value = objectAt(text, i);
    if (hasFields(value)) return value;
    if (i === 0) break;
  }
  throw new Error(`${file} needs a JSON object with ${fields.join(' and ')}.`);
}
