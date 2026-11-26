#!/usr/bin/env node
/**
 * Engine boundary: fails when a file outside the allowed folders imports the 3D engine, so the
 * game's rules stay plain code the engine can't reach, and a move to another engine redoes only
 * the drawing folders.
 *
 *   node engine-boundary.mjs --src src --engine playcanvas --allow stage --allow render [--json]
 *
 * --src     the source folder to scan (default: src)
 * --engine  a package name whose import counts as the engine; repeat for more (three, @babylonjs/core)
 *           A subpath counts too: "playcanvas/foo". Matched: `from 'x'`, `import 'x'`, `import('x')`,
 *           `require('x')`, `export ... from 'x'`.
 * --allow   a folder, relative to --src, that may import the engine ("stage", "render/gl"); repeat
 * --json    print the result as JSON
 * Files: .ts .tsx .mts .cts .js .jsx .mjs .cjs (node_modules and dot-folders skipped).
 * Comments are stripped first, as Riverheart's test/math/purity.test.ts does, so a comment that
 * mentions an import doesn't count (a `//` right after a colon, as in a URL, is kept).
 * Exit code: 0 clean, 1 an engine import outside the allowed folders, 2 usage error.
 * It warns when no file imports the engine at all: a wrong --engine name would otherwise pass.
 *
 * Made general 2026-11-26 from Riverheart's tools/check/engine-boundary.mjs (the gate's "boundary"
 * step: engine files 100, engine-free 232 in check4's gate log). Changes: arguments instead of the
 * fixed folder list and engine name; bare `import 'x'` and `require('x')` also count; comments are stripped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A pattern that finds an import of any of the engines. */
export function enginePattern(engines) {
  const names = engines.map(escape).join('|');
  const spec = `['"](?:${names})(?:/[^'"]*)?['"]`;
  return new RegExp(`\\bfrom\\s+${spec}|\\bimport\\s+${spec}|\\bimport\\s*\\(\\s*${spec}|\\brequire\\s*\\(\\s*${spec}`);
}

/** Block comments, then line comments not preceded by a colon (so "https://" stays). */
export const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function listSources(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listSources(p, out);
    else if (SOURCE.test(e.name)) out.push(p);
  }
  return out;
}

/** Scans `src`. Returns { engineFiles, freeFiles, wrong, engineLines, freeLines } with paths relative to src. */
export function checkBoundary({ src, engines, allow }) {
  const pattern = enginePattern(engines);
  const allowed = allow.map((a) => a.split(/[\\/]/).filter(Boolean));
  const inAllowed = (rel) => {
    const parts = rel.split(path.sep);
    return allowed.some((a) => a.every((seg, i) => parts[i] === seg) && parts.length > a.length);
  };
  const result = { engineFiles: [], freeFiles: [], wrong: [], engineLines: 0, freeLines: 0 };
  for (const file of listSources(src)) {
    const rel = path.relative(src, file);
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n').length;
    if (pattern.test(stripComments(text))) {
      result.engineFiles.push(rel);
      result.engineLines += lines;
      if (!inAllowed(rel)) result.wrong.push(rel);
    } else {
      result.freeFiles.push(rel);
      result.freeLines += lines;
    }
  }
  return result;
}

function parseArgs(argv) {
  const o = { src: 'src', engines: [], allow: [], json: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const value = () => {
      const v = argv[++k];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--src') o.src = value();
    else if (a === '--engine') o.engines.push(value());
    else if (a === '--allow') o.allow.push(value());
    else if (a === '--json') o.json = true;
    else throw new Error(`unknown argument ${a}`);
  }
  if (o.engines.length === 0) throw new Error('give at least one --engine');
  if (!fs.existsSync(o.src) || !fs.statSync(o.src).isDirectory()) throw new Error(`no such folder: ${o.src}`);
  return o;
}

function main(argv) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (e) {
    console.error(`engine-boundary: ${e.message}`);
    console.error('usage: node engine-boundary.mjs --src DIR --engine NAME [--engine NAME]... [--allow FOLDER]... [--json]');
    return 2;
  }
  const r = checkBoundary(o);
  if (o.json) console.log(JSON.stringify(r, null, 2));
  else console.log(`engine files: ${r.engineFiles.length} (${r.engineLines} lines), engine-free files: ${r.freeFiles.length} (${r.freeLines} lines)`);
  if (r.engineFiles.length === 0) console.error(`engine-boundary: warning: no file imports ${o.engines.join(' or ')}; is the engine name right?`);
  if (r.wrong.length > 0) {
    console.error(`These files import the engine outside ${o.allow.length ? o.allow.join(', ') : '(no folder is allowed)'}:\n  ${r.wrong.join('\n  ')}`);
    return 1;
  }
  if (!o.json) console.log(`ok: only ${o.allow.map((d) => path.join(o.src, d)).join(', ') || 'no folder'} import the engine`);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
