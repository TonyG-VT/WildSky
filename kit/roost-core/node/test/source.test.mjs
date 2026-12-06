// The rules a reader can check in the code itself (roost_core.rules, roost_core.numbers; DESIGN.md, Rules and
// Shipping): no clock, no randomness, no timers, nothing from outside, and whole numbers only, so no
// division, no remainder, no powers and no fractional literals, in src/ and in both built files. Comments
// and the insides of strings are left out before looking (code inside a template's ${} is kept). Also: the
// headers carry roost-core's version, the YAML's version and the SHA-256 of src/, and the ES module has no
// imports.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SRC_DIR, srcHash } from '../tools/build.mjs';
import { readSpec } from '../tools/spec.mjs';
import { JS, MJS, ROOST_CORE_DIR } from './helpers.mjs';

/** The code alone: comments become a space, every string becomes an empty one, template text is dropped. */
export function codeOnly(text) {
  let out = '';
  let i = 0;
  let depth = 0;
  let inTemplate = false;
  const resume = []; // the brace depth at which each open ${ goes back to its template
  while (i < text.length) {
    const c = text[i];
    const d = text[i + 1];
    if (inTemplate) {
      if (c === '\\') i += 2;
      else if (c === '`') {
        inTemplate = false;
        out += '`';
        i += 1;
      } else if (c === '$' && d === '{') {
        resume.push(depth);
        depth += 1;
        inTemplate = false;
        out += '${';
        i += 2;
      } else i += 1;
      continue;
    }
    if (c === '/' && d === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (c === '/' && d === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw new Error('an unclosed comment');
      out += ' ';
      i = end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) {
        if (text[j] === '\n') throw new Error(`a string runs past the end of its line near ${JSON.stringify(text.slice(i, i + 40))}`);
        j += text[j] === '\\' ? 2 : 1;
      }
      out += c + c;
      i = j + 1;
    } else if (c === '`') {
      inTemplate = true;
      out += '`';
      i += 1;
    } else {
      if (c === '{') depth += 1;
      if (c === '}') {
        depth -= 1;
        if (resume.length && resume[resume.length - 1] === depth) {
          resume.pop();
          inTemplate = true;
        }
      }
      out += c;
      i += 1;
    }
  }
  if (inTemplate || resume.length) throw new Error('an unclosed template');
  return out;
}

const BANNED = [
  'Date', 'performance', 'Math', 'random', 'crypto', 'getRandomValues', 'randomUUID',
  'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'setImmediate', 'queueMicrotask', 'requestAnimationFrame', 'requestIdleCallback',
  'Promise', 'async', 'await',
  'process', 'require', 'fetch', 'XMLHttpRequest', 'WebSocket', 'navigator', 'window', 'document', 'localStorage', 'sessionStorage', 'indexedDB',
  'eval', 'Function', 'parseFloat', 'toFixed', 'toPrecision', 'EPSILON', 'Infinity', 'NaN', 'Atomics', 'SharedArrayBuffer',
];

/** Every rule a piece of code breaks, by line. */
function problemsIn(label, text, { allow = [] } = {}) {
  const code = codeOnly(text);
  const problems = [];
  code.split('\n').forEach((line, k) => {
    const where = `${label}:${k + 1}`;
    for (const name of BANNED) {
      if (allow.includes(name)) continue;
      if (new RegExp(`(^|[^\\w$.])${name}(?![\\w$])`).test(line) || new RegExp(`\\.${name}(?![\\w$])`).test(line)) problems.push(`${where} uses ${name}: ${line.trim()}`);
    }
    if (line.includes('/')) problems.push(`${where} divides (or holds a regular expression): ${line.trim()}`);
    if (line.includes('%')) problems.push(`${where} takes a remainder: ${line.trim()}`);
    if (line.includes('**')) problems.push(`${where} raises to a power: ${line.trim()}`);
    // every number written in the code is a safe integer (esbuild writes 8000 as 8e3, which is fine)
    for (const m of line.matchAll(/(?<![\w$.])(\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)(?![\w$])/g)) {
      if (!Number.isSafeInteger(Number(m[1].replace(/_/g, '')))) problems.push(`${where} has a number that isn't a whole one, ${m[1]}: ${line.trim()}`);
    }
  });
  return problems;
}

test('the scanner leaves out comments and strings and keeps code inside ${}', () => {
  assert.equal(codeOnly("a // Date\nb /* Math */ c 'x/y' \"Math\" `t ${d / e} u` f"), 'a \nb   c \'\' "" `${d / e}` f');
  assert.deepEqual(problemsIn('t', 'const a = b / c;'), ['t:1 divides (or holds a regular expression): const a = b / c;']);
  assert.deepEqual(problemsIn('t', 'const a = Math.max(1, 2);'), ['t:1 uses Math: const a = Math.max(1, 2);']);
  assert.deepEqual(problemsIn('t', 'x.random();\ny = 1.5;\nz = 2e3 + 8e-1 + .5;\nw = 10_000_000 + 0 + 1e9;\nv = a % b;'), [
    't:1 uses random: x.random();',
    "t:2 has a number that isn't a whole one, 1.5: y = 1.5;",
    "t:3 has a number that isn't a whole one, 8e-1: z = 2e3 + 8e-1 + .5;",
    "t:3 has a number that isn't a whole one, .5: z = 2e3 + 8e-1 + .5;",
    't:5 takes a remainder: v = a % b;',
  ]);
  assert.deepEqual(problemsIn('t', "const s = 'Date.now() / 2 % 3 ** 1.5'; // Math.random()"), []);
  assert.deepEqual(problemsIn('t', 'const dated = mathy + randomly + Dates;'), []);
});

test('src/ uses no clock, randomness, timers or outside code, and only whole-number arithmetic', () => {
  const files = readdirSync(SRC_DIR).filter((f) => f.endsWith('.ts')).sort();
  assert.deepEqual(files, ['core.ts', 'golden.ts', 'guide.ts', 'index.ts', 'real-game.ts', 'spec-data.ts', 'types.ts']);
  const problems = [];
  for (const f of files) {
    const text = readFileSync(join(SRC_DIR, f), 'utf8');
    problems.push(...problemsIn(`src/${f}`, text));
    for (const m of text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+(['"])([^'"]+)\1/gm)) {
      if (!m[2].startsWith('./')) problems.push(`src/${f} imports ${m[2]}`);
    }
    if (/\bimport\s*\(/.test(codeOnly(text))) problems.push(`src/${f} imports while running`);
  }
  assert.deepEqual(problems, []);
});

test('the built files keep to the same rules, and carry the headers', () => {
  const spec = readSpec();
  const hash = srcHash();
  const mjs = readFileSync(MJS, 'utf8');
  const js = readFileSync(JS, 'utf8');
  const dts = readFileSync(join(ROOST_CORE_DIR, 'roost-core.d.ts'), 'utf8');
  assert.deepEqual(problemsIn('roost-core.mjs', mjs), []);
  // the classic script names globalThis exactly once, to set M1RoostCore
  assert.deepEqual(problemsIn('roost-core.js', js), []);
  assert.equal(codeOnly(js).match(/globalThis/g).length, 1);
  assert.match(codeOnly(js), /globalThis\.M1RoostCore = Object\.freeze\(\{/);
  assert.equal(mjs.split('\n')[0], `// roost-core 1.0.0 (ES module), from kit/m1-roost.yaml ${spec.version}. src/ sha256 ${hash}`);
  assert.equal(js.split('\n')[0], `// roost-core 1.0.0 (classic script: sets globalThis.M1RoostCore), from kit/m1-roost.yaml ${spec.version}. src/ sha256 ${hash}`);
  assert.equal(dts.split('\n')[0], `// roost-core 1.0.0 (types), from kit/m1-roost.yaml ${spec.version}. src/ sha256 ${hash}`);
  const mjsCode = codeOnly(mjs);
  assert.doesNotMatch(mjsCode, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m, 'the ES module imports nothing');
  assert.match(mjsCode, /^export \{[\s\S]*\};\s*$/m, 'the ES module ends with its exports');
  assert.doesNotMatch(codeOnly(dts), /\bfrom\s+''|\bimport\s*\(|\brequire\s*\(/, 'the types import nothing');
  for (const f of [mjs, js]) assert.ok(f.split('\n').length > 200 && !/\n.{2000,}\n/.test(f), 'not minified');
});
