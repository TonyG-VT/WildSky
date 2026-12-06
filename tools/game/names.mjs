#!/usr/bin/env node
/**
 * The names check: no Riverheart identifier, no retired companion name and no IXL name in the game.
 *
 *   node tools/game/names.mjs [--root DIR] [--json]
 *
 * Aetherwild's game was made from Riverheart's last copy (build/b9-10), and every Riverheart identifier was
 * renamed: the save store, the settings key, CSS class and property names, event names, format names. This
 * check keeps it that way, and it is also the slice's NAMES test (docs/slice/contract.yaml, slice.NAMES:
 * "No game file, line, caption, texture name or build contains the companion's retired name or IXL's
 * name"). It reads:
 * - the built game, dist/ (what ships): every text file, whole. Built code carries no comments, so any
 *   "riverheart" or "rh-" name there is an identifier the game uses;
 * - the game's source (src/, index.html, public/, content/ when it exists) with comments and import paths
 *   left out, since comments rightly say where code came from and imports name the library's rh-* entries.
 *   Source READMEs, the voice recording guide and the story room's provenance fields can give credits too;
 * - every file and folder name in those places.
 * The retired companion name and IXL's name count everywhere, comments too. The library's own copies
 * (library/) are the library's and aren't read; the game's forks of them are.
 * Exit code: 0 clean, 1 a name found, 2 usage error.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';

// Built from parts, so this file doesn't hold the retired name itself (as tools/checks/precommit.py does).
const RETIRED = 'P' + 'ip';
const RULES = [
    { id: 'riverheart', what: "Riverheart's name", re: /riverheart/i, comments: false },
    { id: 'rh-prefix', what: "a Riverheart rh- name", re: /(?<![A-Za-z0-9_@-])(?:--)?rh-[a-z]/, comments: false },
    { id: 'retired', what: "the companion's retired name (the companion is Tassel)", re: new RegExp(`(?<![A-Za-z0-9])(?:${RETIRED}|${RETIRED.toUpperCase()})(?![A-Za-z0-9])`), comments: true },
    { id: 'ixl', what: "IXL's name", re: /(?<![A-Za-z0-9])IXL(?![A-Za-z0-9])/, comments: true }
];
const TEXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.css', '.html', '.json', '.md', '.txt', '.svg', '.yaml', '.yml']);

function usage(message) {
    if (message) console.error(`names: ${message}`);
    console.error('usage: node tools/game/names.mjs [--root DIR] [--json]');
    process.exit(2);
}

const args = process.argv.slice(2);
let root = process.cwd();
let json = false;
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--root') root = resolve(args[++i] ?? usage('--root needs a folder'));
    else if (args[i] === '--json') json = true;
    else usage(`unknown option ${args[i]}`);
}

/** Every file under a folder (dot-folders and node_modules skipped). */
function* files(dir) {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
        if (name.startsWith('.') || name === 'node_modules') continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { yield { path, dir: true }; yield* files(path); }
        else yield { path, dir: false };
    }
}

/**
 * Source with comments and import specifiers blanked, keeping line numbers: a small scanner that knows
 * strings, template strings and regex literals well enough for this check (the same idea as the timer lint).
 */
export function codeOnly(text, ext) {
    if (ext === '.json' || ext === '.md' || ext === '.txt' || ext === '.yaml' || ext === '.yml') return text;
    let out = '';
    let i = 0;
    const n = text.length;
    const css = ext === '.css';
    const html = ext === '.html' || ext === '.svg';
    while (i < n) {
        const c = text[i], d = text[i + 1];
        if (html && text.startsWith('<!--', i)) {
            const end = text.indexOf('-->', i + 4);
            const stop = end < 0 ? n : end + 3;
            out += text.slice(i, stop).replace(/[^\n]/g, ' ');
            i = stop;
            continue;
        }
        if (c === '/' && d === '*') {
            const end = text.indexOf('*/', i + 2);
            const stop = end < 0 ? n : end + 2;
            out += text.slice(i, stop).replace(/[^\n]/g, ' ');
            i = stop;
            continue;
        }
        if (!css && c === '/' && d === '/' && text[i - 1] !== ':') {
            const end = text.indexOf('\n', i);
            const stop = end < 0 ? n : end;
            out += ' '.repeat(stop - i);
            i = stop;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            let j = i + 1;
            while (j < n && text[j] !== c) { if (text[j] === '\\') j++; j++; }
            out += text.slice(i, j + 1);
            i = j + 1;
            continue;
        }
        out += c;
        i++;
    }
    // import and export specifiers name files (the library's rh-* entries), not the game's identifiers
    return out.replace(/((?:\bimport|\bexport)[^;'"`]*?\bfrom\s*|\bimport\s*\(?\s*)(['"])[^'"\n]*\2/g, (m, head, q) => `${head}${q}${q}`);
}

/** Remove only the author credits from the identifier check. Raw text still goes to the other two rules. */
function sourceIdentifiers(file, text) {
    if (/^(src|content)\/(?:.*\/)?README\.md$/i.test(file) || file === 'content/voice/STAND-IN.md') return '';

    let list, field;
    if (/^content\/lines\/[^/]+\.lines\.json$/.test(file)) { list = 'lines'; field = ['note']; }
    else if (file === 'content/story/facts.json') { list = 'facts'; field = ['source', 'why']; }
    else if (file === 'content/lines/slop.json') { field = ['source']; }
    else return codeOnly(text, extname(file));

    // Use the parser's source ranges so an adjacent caption or ID on the same line is still scanned
    // and its diagnostic keeps the original line number. Only string values in these slots are notes.
    const doc = parseDocument(text, { schema: 'json' });
    if (doc.errors.length) return text;
    const entries = list ? doc.get(list, true) : undefined;
    const records = list ? (isSeq(entries) ? entries.items : []) : [doc.contents];
    const parts = [];
    let offset = 0;
    for (const record of records) {
        if (!isMap(record)) continue;
        const note = record.getIn(field, true);
        if (!isScalar(note) || typeof note.value !== 'string' || !note.range) continue;
        const [start, end] = note.range;
        parts.push(text.slice(offset, start), text.slice(start, end).replace(/[^\n]/g, ' '));
        offset = end;
    }
    return parts.join('') + text.slice(offset);
}

const found = [];
function scan(text, file, withComments, code) {
    const lines = text.split('\n');
    const codeLines = code.split('\n');
    for (const rule of RULES) {
        const source = rule.comments || withComments ? lines : codeLines;
        source.forEach((line, n) => {
            const m = rule.re.exec(line);
            if (m) found.push({ file, line: n + 1, rule: rule.id, what: rule.what, text: line.trim().slice(0, 160) });
        });
    }
}
function scanName(path) {
    const name = relative(root, path);
    for (const rule of RULES) if (rule.re.test(path.split('/').pop())) found.push({ file: name, line: 0, rule: rule.id, what: `${rule.what}, in a file or folder name`, text: name });
}

let read = 0;
// what ships: whole files
for (const { path, dir } of files(join(root, 'dist'))) {
    scanName(path);
    if (dir || !TEXT.has(extname(path))) continue;
    const text = readFileSync(path, 'utf8');
    read++;
    scan(text, relative(root, path), true, text);
}
// the source: code only, but the retired name and IXL's anywhere
const sources = [join(root, 'src'), join(root, 'public'), join(root, 'content')];
const single = [join(root, 'index.html')];
for (const base of sources) {
    for (const { path, dir } of files(base)) {
        scanName(path);
        if (dir || !TEXT.has(extname(path))) continue;
        const text = readFileSync(path, 'utf8');
        read++;
        const file = relative(root, path);
        scan(text, file, false, sourceIdentifiers(file, text));
    }
}
for (const path of single) {
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    read++;
    scan(text, relative(root, path), false, codeOnly(text, extname(path)));
}

if (json) console.log(JSON.stringify({ read, found }, null, 2));
else if (found.length === 0) console.log(`names: ok, ${read} files (no Riverheart identifier, retired name or IXL name)`);
else {
    for (const f of found) console.log(`${f.file}${f.line ? `:${f.line}` : ''}: ${f.what}: ${f.text}`);
    console.log(`names: ${found.length} found in ${read} files`);
}
process.exit(found.length === 0 ? 0 : 1);
