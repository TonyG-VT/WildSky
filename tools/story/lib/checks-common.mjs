import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const stopWords = new Set(
  "a an the and or to of in on at it is are was be do does did you we i me my your that this there here so can let's let".split(' ')
);

export function countLabel(count, singular) {
  return `${count} ${singular}${count === 1 ? '' : 's'}`;
}

export function words(text) {
  return String(text ?? '').match(/\{[^{}]*\}|[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu) ?? [];
}

export function groupLines(rows) {
  const groups = new Map();
  for (const row of rows) {
    const group = row.record.group;
    if (typeof group !== 'string' || !group.trim()) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(row);
  }
  return groups;
}

export function sentences(text) {
  // Consume slots atomically, including any end marks inside them.
  return (String(text ?? '').match(/(?:\{[^{}]*\}|[^.!?{]|\{)+[.!?]*["'”’»)]*|[.!?]+/gu) ?? [])
    .map(sentence => sentence.trim()).filter(Boolean);
}

export function collapseSpace(text) {
  return text.replace(/\s+/gu, ' ').trim();
}

function straightQuotes(text) {
  return text.replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"');
}

export function noteLines(text) {
  const notes = new Set();
  let activeIndent = null;
  const lines = text.split(/\r\n|\r|\n/u);
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const indent = line.match(/^[\t ]*/u)[0].replace(/\t/gu, '    ').length;
    if (activeIndent !== null && indent <= activeIndent) activeIndent = null;
    const body = straightQuotes(line.trimStart().replace(/^(?:[-*+]|\d+[.)])\s+/u, ''));
    if (activeIndent === null && /^Claude's note\b/u.test(body)) activeIndent = indent;
    if (activeIndent !== null) notes.add(index + 1);
  }
  return notes;
}

function quoteIndex(source) {
  const starts = [0];
  for (const end of source.matchAll(/\r\n|\r|\n/gu)) starts.push(end.index + end[0].length);
  const offsets = [];
  const normalized = straightQuotes(source).replace(/\s+|[^\s]+/gu, (token, offset) => {
    if (/^\s/u.test(token)) {
      offsets.push(offset);
      return ' ';
    }
    for (let i = 0; i < token.length; i++) offsets.push(offset + i);
    return token;
  });
  return { normalized, starts, offsets, notes: noteLines(source) };
}

const quoteIndexes = new Map();

export function findQuote(source, quote) {
  if (typeof quote !== 'string' || !quote.trim()) return [];
  if (!quoteIndexes.has(source)) quoteIndexes.set(source, quoteIndex(source));
  const { normalized, starts, offsets, notes } = quoteIndexes.get(source);
  const needle = straightQuotes(collapseSpace(quote));
  const escape = part => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const pattern = new RegExp(needle.split(' / ').map(escape).join(' (?:/ )?'), 'gu');
  const matches = [];
  let match;
  while ((match = pattern.exec(normalized)) !== null) {
    const offset = offsets[match.index];
    let lo = 0;
    let hi = starts.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (starts[mid] <= offset) lo = mid;
      else hi = mid;
    }
    matches.push({ line: lo + 1, column: offset - starts[lo] + 1, note: notes.has(lo + 1) });
    pattern.lastIndex = match.index + 1;
    // With Unicode regexes, never restart inside a surrogate pair.
    if (/[\uDC00-\uDFFF]/u.test(normalized[pattern.lastIndex] ?? '')) pattern.lastIndex++;
  }
  return matches;
}

function parseOptions(argv, spec) {
  const kinds = { root: 'value', config: 'value', json: 'flag', strict: 'flag', off: 'repeat', ...spec };
  const options = {};
  for (const [key, kind] of Object.entries(kinds)) {
    if (kind === 'many' || kind === 'repeat') options[key] = [];
  }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const key = token.slice(2);
    if (!token.startsWith('--') || !Object.hasOwn(kinds, key)) throw Error(`Unknown argument ${token}.`);
    if (kinds[key] === 'flag') {
      options[key] = true;
      continue;
    }
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw Error(`${token} needs a value.`);
    if (kinds[key] === 'value') options[key] = argv[++i];
    else {
      options[key].push(argv[++i]);
      while (kinds[key] === 'many' && argv[i + 1] && !argv[i + 1].startsWith('--')) options[key].push(argv[++i]);
    }
  }
  return options;
}

function readableError(file, error) {
  if (error.code === 'ENOENT') return Error(`Missing file or directory: ${file}`);
  if (error.code === 'EACCES' || error.code === 'EPERM') return Error(`Cannot read ${file}: permission denied.`);
  return Error(`Cannot read ${file}: ${error.message}`);
}

const onOneLine = value => String(value).replace(/[\r\n\u2028\u2029]+/gu, ' ');

function makeContext(name, options) {
  const root = path.resolve(options.root ?? '.');
  function resolve(file) {
    if (typeof file !== 'string' || !file.trim()) throw Error('Expected a non-empty file or directory path in the config.');
    return file.startsWith('~/') ? path.resolve(os.homedir(), file.slice(2)) : path.resolve(root, file);
  }
  const textCache = new Map();
  function readText(file) {
    const absolute = resolve(file);
    if (!textCache.has(absolute)) {
      try { textCache.set(absolute, fs.readFileSync(absolute, 'utf8')); }
      catch (error) { throw readableError(file, error); }
    }
    return textCache.get(absolute);
  }
  function readJson(file) {
    const text = readText(file);
    try { return JSON.parse(text); }
    catch (error) { throw Error(`Bad JSON in ${file}: ${error.message}`); }
  }
  function records(file, key) {
    const list = readJson(file)?.[key];
    if (!Array.isArray(list)) throw Error(`${file} needs a "${key}" list.`);
    if (list.some(record => !record || typeof record !== 'object' || Array.isArray(record))) {
      throw Error(`${file}: each entry in "${key}" must be a record.`);
    }
    return list;
  }
  // When a record has no id, locate its opening brace in the original JSON.
  // Treat strings as single tokens so braces in dialogue do not affect depth.
  function recordLine(file, key, index) {
    const tokens = readText(file).matchAll(/"(?:\\.|[^"\\])*"|[{}[\]]|\r\n|[\r\n]/gu);
    let depth = 0;
    let line = 1;
    let property;
    let inList = false;
    let recordIndex = 0;
    for (const [token] of tokens) {
      if (token.startsWith('"')) {
        if (depth === 1) property = JSON.parse(token);
      } else if (token === '{' || token === '[') {
        if (depth === 1) inList = property === key && token === '[';
        if (inList && depth === 2 && token === '{' && recordIndex++ === index) return line;
        depth++;
      } else if (token === '}' || token === ']') {
        depth--;
        if (depth <= 1) inList = false;
      } else line++;
    }
    throw Error(`Cannot locate ${key} entry ${index + 1} in ${file}.`);
  }
  function files(dir, predicate, { optional = false, recursive = false } = {}) {
    const found = [];
    function visit(relative, top) {
      let entries;
      try { entries = fs.readdirSync(resolve(relative), { withFileTypes: true }); }
      catch (error) {
        if (top && optional && error.code === 'ENOENT') return false;
        throw readableError(relative, error);
      }
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        const file = path.join(relative, entry.name);
        if (recursive && entry.isDirectory()) visit(file, false);
        if (entry.isFile() && predicate(entry.name)) found.push(file);
      }
      return true;
    }
    return visit(dir, true) ? found : null;
  }
  const configFile = options.config ?? 'tools/story/story.config.json';
  const config = readJson(configFile);
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error(`${configFile} needs a config object.`);

  const notes = new Set();
  const note = text => notes.add(text);
  function lineFiles(optional = false) {
    const dir = config.lines;
    if (!dir && optional) return [];
    return files(dir, name => name.endsWith('.lines.json'), { optional }) ?? [];
  }
  function textRows(file, key) {
    return records(file, key).map((record, index) => ({
      file, record, where: typeof record.id === 'string' && record.id.trim() ? record.id : recordLine(file, key, index)
    }));
  }
  function lines(list = lineFiles()) {
    if (!list.length) note(`no lines files in ${config.lines}`);
    return list.flatMap(file => textRows(file, 'lines'));
  }
  function screens() {
    const file = config.screen;
    try {
      if (file) fs.statSync(resolve(file));
      else { note('screen file not configured'); return []; }
    } catch (error) {
      if (error.code !== 'ENOENT') throw readableError(file, error);
      note(`screen file missing (${file})`);
      return [];
    }
    return textRows(file, 'texts');
  }

  const findings = [];
  const off = new Set(options.off);
  function add(file, where, check, level, message) {
    if (!off.has(check)) findings.push({ file, where, check, level, message });
  }
  function output(report, rows) {
    if (options.json) console.log(JSON.stringify(report));
    else for (const row of rows) console.log(onOneLine(row));
  }
  function finish(prefix, extra = {}, details = []) {
    const warnings = findings.filter(item => item.level === 'warn').length;
    const fails = findings.filter(item => item.level === 'fail').length + (options.strict ? warnings : 0);
    const rows = findings.map(f => `${f.file}:${f.where}  ${f.check}: ${f.message}`);
    const counts = `${fails} fails, ${warnings} warnings`;
    const summary = `${name}: ${prefix ? prefix + ', ' : ''}${counts}`;
    rows.push(...details, notes.size ? summary + ' (' + [...notes].join(', ') + ')' : summary);
    output({ ...extra, ok: !fails, fails, warnings, findings, notes: [...notes] }, rows);
    process.exitCode = fails ? 1 : 0;
  }
  function only(rows, extra = {}) {
    output({ ...extra, ok: true, fails: 0, warnings: 0, findings: [], notes: [...notes] }, rows);
    process.exitCode = 0;
  }
  return { root, options, config, configFile, resolve, readText, readJson, records, recordLine, files, lineFiles, lines, screens, note, add, finish, only };
}

export function run(name, spec, main) {
  try {
    const options = parseOptions(process.argv.slice(2), spec);
    main(makeContext(name, options));
  } catch (error) {
    const message = onOneLine(error.message);
    if (process.argv.slice(2).includes('--json')) {
      console.log(JSON.stringify({ ok: false, fails: 0, warnings: 0, findings: [], error: message }));
    } else console.error(`${name}: ${message}`);
    process.exitCode = 2;
  }
}
