// Writes the prompt for the twin unit: an independent model, from another company, writes a twin of roost-core
// from the spec alone (kit/roost-core/DESIGN.md, The twin). The prompt holds only spec text, copied word for
// word from the files at run time: the interface parts of kit/roost-core/DESIGN.md, the roost_core gaps of
// kit/harness/DESIGN.md, the parts of kit/m1-roost.yaml that roost-core serves, and the slice contract's roost
// mission and Tassel rules. It never holds roost-core's source, built files or golden cases. Since kit 1.0.0 the
// YAML holds nothing of Tassel's help ladder or the lines, which builds never call for (roost_core.not_called):
// the twin gets the real game's numbers from the design (API, The real game's numbers) and its rules from there
// and from the contract.
//
//   node tools/twin-prompt.mjs [--out FILE]      (default: ~/ai-runs/harness/twin/prompt.md, or $M1_HOME/twin/)
//
// It fails, naming the heading or YAML path, when a part it copies is missing, so a reworded spec shows here.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOST_CORE = resolve(HERE, '..', '..');
const KIT = resolve(ROOST_CORE, '..');
const REPO = resolve(KIT, '..');
const FILES = {
  design: join(ROOST_CORE, 'DESIGN.md'),
  harness: join(KIT, 'harness', 'DESIGN.md'),
  kit: join(KIT, 'm1-roost.yaml'),
  contract: join(REPO, 'docs', 'slice', 'contract.yaml'),
};

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}
const OUT = resolve(arg('--out', join(process.env.M1_HOME ?? join(homedir(), 'ai-runs', 'harness'), 'twin', 'prompt.md')));

function fail(msg) {
  console.error(`twin-prompt: ${msg}`);
  process.exit(1);
}

// --- Markdown: a section by its heading, up to the next heading of the same or a higher level -------------

function mdSection(text, heading, file) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === heading);
  if (start < 0) fail(`${file}: no heading "${heading}"`);
  const level = heading.match(/^#+/)[0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+) /);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n').trimEnd();
}

/** The numbered items of a Markdown list whose numbers are in `keep`. */
function mdItems(section, keep, file) {
  const lines = section.split('\n');
  const out = [];
  for (const n of keep) {
    const i = lines.findIndex((l) => l.startsWith(`${n}. `));
    if (i < 0) fail(`${file}: no item ${n}`);
    let j = i + 1;
    while (j < lines.length && !/^\d+\. /.test(lines[j]) && !/^#/.test(lines[j])) j += 1;
    out.push(lines.slice(i, j).join('\n').trimEnd());
  }
  return out.join('\n');
}

// --- YAML: a node's own text, by path, with its original wording and layout -----------------------------

function lineStart(text, pos) {
  return text.lastIndexOf('\n', pos - 1) + 1;
}

function dedent(block) {
  const lines = block.split('\n');
  const pad = lines[0].match(/^ */)[0].length;
  return lines.map((l) => (l.slice(0, pad).trim() === '' ? l.slice(pad) : l)).join('\n');
}

/**
 * path: keys, or { key, is } to pick the item of a list whose `key` is `is`. Gives the text from the start of
 * the key's (or item's) line to the end of its value, as written in the file.
 */
function yamlPart(text, doc, path, file) {
  let node = doc.contents;
  let from = null;
  const shown = [];
  for (const step of path) {
    if (typeof step === 'string') {
      shown.push(step);
      if (!YAML.isMap(node)) fail(`${file}: ${shown.join('.')} isn't under a map`);
      const pair = node.items.find((p) => YAML.isScalar(p.key) && p.key.value === step);
      if (!pair) fail(`${file}: no ${shown.join('.')}`);
      from = pair.key.range[0];
      node = pair.value;
    } else {
      shown.push(`[${step.key}=${step.is}]`);
      if (!YAML.isSeq(node)) fail(`${file}: ${shown.join('.')} isn't a list`);
      const item = node.items.find((it) => YAML.isMap(it) && it.get(step.key) === step.is);
      if (!item) fail(`${file}: no ${shown.join('.')}`);
      from = item.range[0];
      node = item;
    }
  }
  const s = lineStart(text, from);
  return dedent(text.slice(s, node.range[1]).trimEnd());
}

// --- the parts ----------------------------------------------------------------------------------------------

const design = readFileSync(FILES.design, 'utf8');
const harness = readFileSync(FILES.harness, 'utf8');
const kitText = readFileSync(FILES.kit, 'utf8');
const contractText = readFileSync(FILES.contract, 'utf8');
const kitDoc = YAML.parseDocument(kitText);
const contractDoc = YAML.parseDocument(contractText);
const kitVersion = kitDoc.get('version');
const contractVersion = contractDoc.get('version');

// The design's opening lines, up to its Files table (which names roost-core's source files, so it stays out).
const designHead = design.split('\n## Files')[0].trimEnd();
const designParts = [
  designHead,
  mdSection(design, '## Rules', 'DESIGN.md'),
  mdSection(design, '## API', 'DESIGN.md'),
  mdSection(design, '## Snapshot', 'DESIGN.md'),
  mdSection(design, '## Setups (SETUPS, test_hook.setups)', 'DESIGN.md'),
  [
    '## The log, replay and the golden route',
    mdSection(design, '### Logging', 'DESIGN.md'),
    mdSection(design, '### replay(entries)', 'DESIGN.md'),
    mdSection(design, '### Golden case files: golden/<name>.json', 'DESIGN.md'),
    mdSection(design, '### The golden route (?route=golden; `test_hook.golden`, `test_hook.switches`; harness DESIGN.md §5.1)', 'DESIGN.md'),
  ].join('\n\n'),
  // Changes 1 to 5 change behaviour; 6 to 8 are about roost-core's own tests and golden files.
  ['## Changes during build (the behaviour ones)', mdItems(mdSection(design, '## Changes during build', 'DESIGN.md'), [1, 2, 3, 4, 5], 'DESIGN.md')].join('\n\n'),
];
const gaps = mdSection(harness, '### roost_core', 'kit/harness/DESIGN.md');

const KIT_PATHS = [
  ['piece', 'numbers'],
  ['piece', 'start'],
  ['piece', 'out', { key: 'build_off_choice', is: 'BOC-103' }],
  ['piece', 'out', { key: 'build_off_choice', is: 'BOC-104' }],
  ['roost_core'],
  ['tassel', 'pointing_the_way'],
  ['gearlings', 'count'],
  ['gearlings', 'who_is_where'],
  ['gearlings', 'follow'],
  ['gearlings', 'going_home'],
  ['roost', 'perches', 'what'],
  ['test_hook', 'golden'],
  ['test_hook', 'state_fields', { key: 'field', is: 'roost_core' }],
  ['test_hook', 'event_types', { key: 'type', is: 'roost-core-call' }],
  ['test_hook', 'setups'],
  ['test_hook', 'switches', { key: 'switch', is: '?route=golden' }],
];
const CONTRACT_PATHS = [
  ['missions', { key: 'id', is: 'roost' }],
  ['tassel', 'timings'],
  ['tassel', 'ladder'],
  ['tassel', 'help_rules'],
];
const pathName = (p) => p.map((s) => (typeof s === 'string' ? s : `[${s.key}=${s.is}]`)).join('.').replace(/\.\[/g, '[');
/** Markdown headings two levels down, so the copied files sit under the prompt's own headings. */
const demote = (block) => block.replace(/^(#+) /gm, '##$1 ');
const yamlBlock = (title, text, doc, paths, file) =>
  [title, ...paths.map((p) => `#### ${pathName(p)}\n\n\`\`\`yaml\n${yamlPart(text, doc, p, file)}\n\`\`\``)].join('\n\n');

// --- the prompt ----------------------------------------------------------------------------------------------

const intro = `You are a helper started by the lead Claude; nobody can answer questions.

# The job

Write an independent twin of roost-core: one standalone JavaScript ES module that behaves exactly as the specification below says roost-core behaves. roost-core is a small engine-free module, written separately by the lead, that decides the numbers and the way of the roost piece in Aetherwild, a browser 3D game for first graders, and keeps a help ladder and a line queue for the real game, calls the piece's builds never make (part 3, roost_core.not_called). Your twin models all of it, those calls included. It will run side by side with roost-core on 100,000 random call sequences, legal and illegal calls mixed, and every answer, every log entry and the snapshot after every call will be compared as JSON text, so that each disagreement shows where one of the two misreads the spec. Your reading of the spec must be your own: there is no roost-core code in this folder, and you must not look for any anywhere else.

# Where

- The working folder is this folder, your own copy of the game's repo.
- Write exactly one file: \`roost-twin.mjs\`, at the top of this folder. Change no other file. Throwaway scripts to try your module may go in \`twin-scratch/\` in this folder; they are deleted afterwards.

# What roost-twin.mjs must be

- One standalone ES module in plain modern JavaScript, with no import or require of anything (no \`node:\` modules, no packages) and no top-level await. It must run unchanged in Node 22 and in browsers.
- It exports exactly these names, as part 1 (its API) describes them: \`version\` ("1.0.0", the roost-core version it models), \`spec\` ("${kitVersion}"), \`IDS\`, \`TIMINGS\`, \`SETUPS\`, \`createRoost\`, \`runCase\`, \`runJob\`, \`replay\` and \`logToCase\`. Its runJob gives \`impl: { name: 'roost-core', version: '1.0.0' }\`.
- The same calls, the same answers and refusals, the same events, the same snapshot and the same log entries as the spec says, for every argument, legal or not.
- Every object it gives has its keys in exactly the order the spec writes them, leaves an absent key out (never \`undefined\`), and is a fresh object each time. Answers, snapshots and log entries are compared as JSON text, so key order matters.
- Its rules are roost-core's (part 1, Rules): no clock, no randomness, whole numbers only (every number in and out is a safe integer; compare distances squared; never divide). Only createRoost throws.
- Where the YAML (parts 3 and 4) and the design (part 1) differ, the YAML wins. Where the spec is silent or ambiguous, choose the reading that best fits its words, and write it down.
- Start the file with a comment block that says it was written by Kimi (kimi-code/k3.1-pro) from the spec alone, and then lists:
  - the spec passages you relied on for each decision that wasn't obvious, by part and heading or YAML path;
  - every ambiguity, gap or contradiction you met, with its heading or YAML path and the reading you chose.

# The specification

It has four parts, each copied word for word from its file:
1. kit/roost-core/DESIGN.md, roost-core's design: every call, answer, field, reason and rule. "The YAML" there is kit/m1-roost.yaml (part 3). Gap numbers point to part 2.
2. kit/harness/DESIGN.md, section 16: the roost_core gaps, each with the working answer the design uses.
3. kit/m1-roost.yaml ${kitVersion}, the kit's spec: the parts roost-core serves, by YAML path.
4. docs/slice/contract.yaml ${contractVersion}, the game's binding contract: the roost mission and Tassel's rules, which part 3 cites as "contract".
`;

const outro = `# Checking it

- \`node\` is on your PATH. Import your module and try it: make roosts, run calls and check each answer against the spec. For example: each of the six orders of the three groups ends with tally 10 and done true; the real game's help timeline (the first offer 20 s after reaching the roost, a decline 10 s after an offer opens and no offer for the 90 s after it, taps 3999 and 4000 ms apart); its line queue, with Tassel lines pausing and resuming while quiet; every refusal reason and detail; every setup; and replay and logToCase giving back a log that onCall made.

Reply with a short summary and the list of files you changed.

Never write a file named claude.md, in any mix of capitals.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
`;

const prompt = [
  intro,
  `## Part 1: kit/roost-core/DESIGN.md (every part but its Files table, its golden-case list, Shipping, Tests, The twin, and the build changes about its own tests)\n\n${demote(designParts.join('\n\n'))}`,
  `## Part 2: kit/harness/DESIGN.md, section 16, the roost_core gaps\n\n${demote(gaps)}`,
  yamlBlock(`## Part 3: kit/m1-roost.yaml ${kitVersion} (extracts)`, kitText, kitDoc, KIT_PATHS, 'kit/m1-roost.yaml'),
  yamlBlock(`## Part 4: docs/slice/contract.yaml ${contractVersion} (extracts)`, contractText, contractDoc, CONTRACT_PATHS, 'docs/slice/contract.yaml'),
  outro,
].join('\n\n');

// Nothing of roost-core's own code may reach the prompt: no code line of src/ (20 characters or more; types.ts
// is left out, since its declarations are the public interface DESIGN.md writes too), and none of the built
// files' or the golden cases' names.
const SRC = join(ROOST_CORE, 'src');
for (const f of readdirSync(SRC).filter((n) => n.endsWith('.ts') && n !== 'types.ts')) {
  for (const raw of readFileSync(join(SRC, f), 'utf8').split('\n')) {
    const line = raw.trim();
    if (line.length < 20 || /^(\/\/|\/\*|\*)/.test(line)) continue;
    if (prompt.includes(line)) fail(`the prompt holds a line of src/${f}: ${line}`);
  }
}
for (const banned of ['src/core.ts', 'src/guide.ts', 'src/golden.ts', 'src/index.ts', 'src/real-game.ts', 'src/spec-data.ts', 'roost-core.mjs', 'roost-core.js', 'golden/order-', 'real-game/cases']) {
  if (prompt.includes(banned)) fail(`the prompt names "${banned}"`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, prompt);
console.log(`twin-prompt: ${OUT} (${prompt.length} characters, from kit/m1-roost.yaml ${kitVersion} and the contract ${contractVersion})`);
