// Writes kit/roost-core/golden/<name>.json from the hand-written cases in node/tools/cases/*.mjs, after
// checking that they keep the golden rule and that roost-core (the built roost-core.mjs) gives every answer the
// case says it must.
//   node tools/write-golden.mjs           check, then write every case
//   node tools/write-golden.mjs --check   exit 1 if a case fails, or a file in golden/ isn't what its case writes
// The golden rule (roost_core.rules): a golden case makes only the calls builds make (roost_core.interface),
// never those of roost_core.not_called, and never makes its roost with offers true (offers is false at the start
// and in every setup, roost_core.interface[createRoost]); and every path it covers is in the YAML.
// A step made with snap() is checked on the fields its case names, and its file gets the whole snapshot. The
// real game's cases (node/test/real-game/cases/) go through the same checkCases, in a Node test; there a step
// made with silent() must give no events and leave quiet as it was, and gets answer null.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOST_CORE_DIR, at, readDoc, readSpec } from './spec.mjs';
import { PARTIAL, SILENT } from './golden-dsl.mjs';

export const GOLDEN_DIR = resolve(ROOST_CORE_DIR, 'golden');
export const CASES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), 'cases');

/** Every case, from every source in a folder of case sources (tools/cases/ unless named), in file then source order. */
export async function loadCases(dir = CASES_DIR) {
  const out = [];
  const seen = new Map();
  const label = relative(resolve(ROOST_CORE_DIR, 'node'), dir);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
    const m = await import(pathToFileURL(join(dir, f)).href);
    if (!Array.isArray(m.default)) throw new Error(`write-golden: ${label}/${f} must export a list of cases as its default`);
    for (const c of m.default) {
      if (seen.has(c.name)) throw new Error(`write-golden: case ${c.name} is in both ${seen.get(c.name)} and ${f}`);
      seen.set(c.name, f);
      out.push({ source: f, c });
    }
  }
  return out;
}

/**
 * The golden rule's problems: a step whose call isn't one of `calls` (createRoost aside, which is the case's
 * create), a roost made with offers true, and a covered path the YAML doesn't have.
 */
export function goldenRuleProblems(cases, calls, doc) {
  const steps = new Set(calls.filter((c) => c !== 'createRoost'));
  const out = [];
  for (const { source, c } of cases) {
    const where = `${source} ${c.name}`;
    const o = c.create;
    if (o !== null && typeof o === 'object' && !Array.isArray(o) && o.offers === true) out.push(`${where}: makes its roost with offers true`);
    c.steps.forEach((s, i) => {
      if (!steps.has(s.call)) out.push(`${where}: step ${i} calls ${s.call}, which isn't a call builds make (roost_core.interface)`);
    });
    for (const path of c.covers) {
      try {
        at(doc, path);
      } catch (e) {
        out.push(`${where}: covers ${path}: ${e.message}`);
      }
    }
  }
  return out;
}

/** Checks `got` against the fields `want` names: objects by the keys given, arrays element by element. */
function partialProblems(want, got, path, out) {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      out.push(`${path}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
      return;
    }
    want.forEach((w, i) => partialProblems(w, got[i], `${path}[${i}]`, out));
    return;
  }
  if (want !== null && typeof want === 'object') {
    if (got === null || typeof got !== 'object' || Array.isArray(got)) {
      out.push(`${path}: expected an object like ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
      return;
    }
    for (const k of Object.keys(want)) partialProblems(want[k], got[k], `${path}.${k}`, out);
    return;
  }
  if (want !== got) out.push(`${path}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
}

/** The text of one golden file: one step per line. */
export function caseText(c) {
  const lines = [
    '{',
    `  "format": ${JSON.stringify(c.format)},`,
    `  "name": ${JSON.stringify(c.name)},`,
    `  "about": ${JSON.stringify(c.about)},`,
    `  "covers": ${JSON.stringify(c.covers)},`,
    `  "create": ${JSON.stringify(c.create)},`,
    `  "create_throws": ${JSON.stringify(c.create_throws)},`,
  ];
  if (c.steps.length === 0) lines.push('  "steps": []');
  else lines.push('  "steps": [', c.steps.map((s) => `    ${JSON.stringify(s)}`).join(',\n'), '  ]');
  lines.push('}', '');
  return lines.join('\n');
}

/** Runs every case through roost-core; gives the problems and, for the cases with none, the files to write. */
export function checkCases(core, cases) {
  const problems = [];
  const files = new Map();
  for (const { source, c } of cases) {
    const where = `${source} ${c.name}`;
    const job = { name: c.name, create: c.create, steps: c.steps.map((s) => ({ call: s.call, args: s.args })) };
    if (JSON.stringify(job) !== JSON.stringify(JSON.parse(JSON.stringify(job)))) problems.push(`${where}: the case isn't plain JSON`);
    const result = core.runCase(JSON.parse(JSON.stringify(job)));
    const caseProblems = [];
    if (result.threw !== c.create_throws) caseProblems.push(`createRoost: expected ${c.create_throws ?? 'no throw'}, got ${result.threw ?? 'no throw'}`);
    const steps = [];
    let quiet = false;
    c.steps.forEach((s, i) => {
      const got = result.answers[i];
      const label = `step ${i} ${s.call}(${JSON.stringify(s.args).slice(1, -1).slice(0, 160)})`;
      if (s[SILENT]) {
        if (!(got && got.ok === true && Array.isArray(got.events) && got.events.length === 0 && s.args[1] === quiet)) {
          caseProblems.push(`${label}: a silent advance must give no events and leave quiet as it was; got ${JSON.stringify(got)}`);
        }
        steps.push({ call: s.call, args: s.args, answer: null });
        return;
      }
      if (s.answer && s.answer[PARTIAL]) {
        const out = [];
        partialProblems(s.answer[PARTIAL], got, 'snapshot', out);
        for (const o of out) caseProblems.push(`${label}: ${o}`);
        steps.push({ call: s.call, args: s.args, answer: got });
        return;
      }
      if (JSON.stringify(got) !== JSON.stringify(s.answer)) {
        caseProblems.push(`${label}:\n      expected ${JSON.stringify(s.answer)}\n      got      ${JSON.stringify(got)}`);
      }
      if (s.call === 'advance' && got && got.ok === true) quiet = s.args[1];
      steps.push({ call: s.call, args: s.args, answer: s.answer });
    });
    if (caseProblems.length) {
      problems.push(`${where}:\n    ${caseProblems.join('\n    ')}`);
      continue;
    }
    files.set(`${c.name}.json`, caseText({ ...c, steps }));
  }
  return { problems, files };
}

async function main() {
  const check = process.argv.includes('--check');
  const corePath = resolve(ROOST_CORE_DIR, 'roost-core.mjs');
  if (!existsSync(corePath)) {
    console.error('write-golden: roost-core.mjs is missing; run `npm run build` in kit/roost-core/node');
    process.exit(1);
  }
  const core = await import(pathToFileURL(corePath).href);
  let cases;
  try {
    cases = await loadCases();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  const rule = goldenRuleProblems(cases, readSpec().calls, readDoc().doc);
  if (rule.length) {
    console.error(`write-golden: ${rule.length} problem(s) with the golden rule (roost_core.rules):\n  ${rule.join('\n  ')}`);
    process.exit(1);
  }
  const { problems, files } = checkCases(core, cases);
  if (problems.length) {
    console.error(`write-golden: ${problems.length} case(s) don't give the answers their source says:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  if (!existsSync(GOLDEN_DIR)) mkdirSync(GOLDEN_DIR);
  const onDisk = readdirSync(GOLDEN_DIR).filter((f) => f.endsWith('.json'));
  const stale = onDisk.filter((f) => !files.has(f));
  if (check) {
    const differ = [...files.keys()].filter((f) => !onDisk.includes(f) || readFileSync(join(GOLDEN_DIR, f), 'utf8') !== files.get(f));
    if (differ.length || stale.length) {
      if (differ.length) console.error(`write-golden: these golden files aren't what their cases write: ${differ.join(', ')}. Run \`npm run build\` in kit/roost-core/node.`);
      if (stale.length) console.error(`write-golden: no case writes these files any more: ${stale.join(', ')}`);
      process.exit(1);
    }
    console.log(`write-golden: all ${files.size} golden cases pass and match golden/`);
    return;
  }
  for (const [f, text] of files) writeFileSync(join(GOLDEN_DIR, f), text);
  console.log(`write-golden: checked and wrote ${files.size} golden cases to ${GOLDEN_DIR}`);
  if (stale.length) {
    console.error(`write-golden: no case writes these files any more; remove them: ${stale.join(', ')}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
