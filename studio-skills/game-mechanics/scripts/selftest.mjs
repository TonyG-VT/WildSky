#!/usr/bin/env node
/**
 * Proves every script in this folder offline, on made-up folders in a temporary directory:
 *   rng.mjs and rng.py   the values pinned in Riverheart's test/math/rng.test.ts, the two languages
 *                        agreeing on many seeds, fork, 7 == "7", bias (chi-square), bad input
 *   engine-boundary.mjs  allowed and not-allowed imports of every form, subpaths, look-alike names,
 *                        the wrong-engine warning, exit codes
 *   lint-timers.mjs      calls, members, references, comments, strings, typeof, --ban Date, exit codes
 *   bot-scenarios.mjs    the example passes and its report is stable; then each failure rule:
 *                        a dodger that wins, a vacuous "never", a stuck sitting, a mistake not
 *                        offered, an undeclared skip, a stale declared skip, --only, format errors
 * Run:  PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node selftest.mjs
 * It prints "selftest passed" at the end, or stops at the first failure.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng, hash32 } from './rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PY = process.env.PYTHON ?? '/opt/homebrew/bin/python3';
const work = mkdtempSync(join(tmpdir(), 'game-mechanics-selftest-'));
const node = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8' });
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
let passed = 0;
const ok = (name) => { passed++; console.log(`ok ${passed} ${name}`); };

// ---- rng ----
const first5 = (seed) => { const r = createRng(seed); return [r.u32(), r.u32(), r.u32(), r.u32(), r.u32()]; };
assert.deepEqual(first5(0), [3432095143, 3611828391, 3087422674, 2343093523, 9684468]);
assert.deepEqual(first5('mathcore'), [3178853954, 655972921, 2903513561, 1884802204, 654351197]);
assert.deepEqual(first5('golden#3'), [296780665, 69831660, 1698883525, 1310744743, 3534605472]);
assert.deepEqual([hash32(''), hash32('a'), hash32('mathcore')], [2872998923, 444641715, 321718797]);
const r42 = createRng(42);
assert.deepEqual(Array.from({ length: 12 }, () => r42.int(10)), [9, 3, 1, 9, 6, 5, 8, 3, 2, 7, 9, 3]);
assert.deepEqual(createRng(1).shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), [8, 9, 5, 3, 2, 7, 4, 6, 1, 0]);
ok('rng.mjs gives the values pinned in Riverheart\'s rng.test.ts');
assert.deepEqual(first5(7), first5('7'));
assert.notDeepEqual(first5(1), first5(2));
assert.equal(createRng(42).fork('a').u32(), createRng('42/a').u32());
const parent = createRng('p'), twin = createRng('p');
parent.fork('x').u32();
assert.equal(parent.u32(), twin.u32());
const counts = new Array(7).fill(0);
for (let i = 0; i < 70_000; i++) counts[r42.int(7)]++;
const chi = counts.reduce((s, c) => s + (c - 10_000) ** 2 / 10_000, 0);
assert.ok(chi < 22.5, `chi-square ${chi}`);
for (const bad of [1.5, NaN, Infinity, 2 ** 60, {}]) assert.throws(() => createRng(bad));
assert.throws(() => createRng(0).int(0), RangeError);
assert.throws(() => createRng(0).pick([]), RangeError);
ok(`rng.mjs: 7 == "7", fork leaves the parent alone, int(7) chi-square ${chi.toFixed(2)} < 22.5, bad input refused`);

const seeds = ['0', 'mathcore', 'golden#3', 'child-1/lesson/day-2', 'π and 🐉', '-4', 'x'.repeat(300)];
const pyScript = `
import sys, json
sys.path.insert(0, ${JSON.stringify(HERE)})
from rng import create_rng, hash32
out = {}
for s in json.loads(sys.argv[1]):
    r = create_rng(int(s) if s.lstrip('-').isdigit() else s)
    out[s] = {'u32': [r.u32() for _ in range(50)], 'int': [r.int(7) for _ in range(20)], 'shuffle': r.shuffle(list(range(10))), 'fork': r.fork('a').u32(), 'hash': hash32(s)}
print(json.dumps(out))
`;
const py = spawnSync(PY, ['-I', '-B', '-c', pyScript, JSON.stringify(seeds)], { encoding: 'utf8' });
assert.equal(py.status, 0, py.stderr);
const fromPy = JSON.parse(py.stdout);
for (const s of seeds) {
  const r = createRng(/^-?\d+$/.test(s) ? Number(s) : s);
  const js = { u32: Array.from({ length: 50 }, () => r.u32()), int: Array.from({ length: 20 }, () => r.int(7)), shuffle: r.shuffle([...Array(10).keys()]), fork: r.fork('a').u32(), hash: hash32(s) };
  assert.deepEqual(fromPy[s], js, `seed ${s}`);
}
ok(`rng.py matches rng.mjs number for number on ${seeds.length} seeds (u32, int, shuffle, fork, hash)`);

// ---- engine-boundary ----
const src = join(work, 'eb', 'src');
write(join(src, 'stage', 'draw.ts'), "import * as pc from 'playcanvas';\n");
write(join(src, 'stage', 'deep', 'more.ts'), "export { Vec3 } from 'playcanvas/math';\n");
write(join(src, 'render', 'gl.js'), "const pc = require('playcanvas');\n");
write(join(src, 'rules', 'score.ts'), "import { add } from './add';\nimport { thing } from 'playcanvas-tools';\nexport const x = 1;\n");
write(join(src, 'rules', 'add.ts'), "// we never import 'playcanvas' here\n/* import { App } from 'playcanvas'; */\nconst url = 'https://x.test'; // import 'playcanvas'\nexport const add = (a: number, b: number) => a + b;\n");
const eb = (...args) => node(join(HERE, 'engine-boundary.mjs'), '--src', src, ...args);
let res = eb('--engine', 'playcanvas', '--allow', 'stage', '--allow', 'render');
assert.equal(res.status, 0, res.stdout + res.stderr);
assert.match(res.stdout, /engine files: 3 .*engine-free files: 2 \(9 lines\)/);
ok('engine-boundary: imports in allowed folders pass; a look-alike package name and imports inside comments do not count');
write(join(src, 'rules', 'side.ts'), "import 'playcanvas';\n");
write(join(src, 'rules', 'lazy.ts'), "export const load = () => import('playcanvas');\n");
write(join(src, 'stagehand', 'x.ts'), "import { App } from 'playcanvas';\n");
res = eb('--engine', 'playcanvas', '--allow', 'stage', '--allow', 'render');
assert.equal(res.status, 1);
for (const f of ['rules/side.ts', 'rules/lazy.ts', 'stagehand/x.ts']) assert.ok(res.stderr.includes(f), `${f} not listed: ${res.stderr}`);
assert.ok(!res.stderr.includes('stage/draw.ts'));
ok('engine-boundary: a bare import, a dynamic import and a folder that only starts like an allowed one are caught (exit 1)');
res = eb('--engine', 'three');
assert.equal(res.status, 0);
assert.match(res.stderr, /no file imports three/);
assert.equal(eb().status, 2);
assert.equal(node(join(HERE, 'engine-boundary.mjs'), '--src', join(work, 'nope'), '--engine', 'x').status, 2);
assert.equal(eb('--engine', 'playcanvas', '--bogus').status, 2);
const json = JSON.parse(eb('--engine', 'playcanvas', '--allow', 'stage', '--allow', 'render', '--allow', 'rules', '--allow', 'stagehand', '--json').stdout);
assert.equal(json.wrong.length, 0);
ok('engine-boundary: a wrong engine name warns, bad usage exits 2, --json works');

// ---- lint-timers ----
const lt = join(work, 'lt', 'src');
write(join(lt, 'clock', 'driver.ts'), 'export const start = (f: () => void) => requestAnimationFrame(f);\n');
write(join(lt, 'game', 'ok.ts'), [
  '// setTimeout(f) in a comment',
  'const s = "setInterval(g)";',
  'if (typeof setTimeout === "function") {}',
  'export const later = (clock: { after(ms: number, f: () => void): void }) => clock.after(500, () => {});',
].join('\n'));
const lint = (...args) => node(join(HERE, 'lint-timers.mjs'), lt, ...args);
res = lint();
assert.equal(res.status, 0, res.stdout + res.stderr);
ok('lint-timers: the clock driver may use timers; comments, strings and typeof checks pass');
write(join(lt, 'game', 'bad.ts'), 'const a = 1;\n  window.setTimeout(go, 10);\nconst t = Date.now();\n');
res = lint();
assert.equal(res.status, 1);
assert.match(res.stdout, /game\/bad\.ts:2:10 {2}setTimeout \(call\)/);
assert.doesNotMatch(res.stdout, /Date/);
res = lint('--ban', 'Date');
assert.match(res.stdout, /game\/bad\.ts:3:11 {2}Date/);
assert.equal(lint('--exclude', 'bad.ts').status, 0);
assert.equal(node(join(HERE, 'lint-timers.mjs')).status, 2);
ok('lint-timers: a member call is found with line and column, --ban Date catches Date.now(), --exclude works, bad usage exits 2');
assert.equal(node(join(HERE, 'lint-timers.mjs'), join(HERE, 'example'), '--allow', join(HERE, 'rng.mjs')).status, 0);
ok('lint-timers: the toy game keeps all its time on its own clock');

// ---- bot-scenarios ----
const runner = join(HERE, 'bot-scenarios.mjs');
const adapter = join(HERE, 'example', 'door-adapter.mjs');
const report = join(work, 'report.json');
const bots = (dir, ...args) => node(runner, '--adapter', adapter, '--scenarios', dir, ...args);
res = bots(join(HERE, 'example', 'scenarios'), '--report', report);
assert.equal(res.status, 0, res.stdout + res.stderr);
const rep = JSON.parse(readFileSync(report, 'utf8'));
assert.deepEqual(rep.scenarios, { total: 6, passed: 5, failed: 0, skipped: 1, notOffered: 0 });
assert.deepEqual([rep.plays, rep.sittings, rep.finished, rep.stuck, rep.gaveUp, rep.errors], [8, 9, 7, 0, 2, 0]);
assert.doesNotMatch(readFileSync(report, 'utf8'), /\d{4}-\d{2}-\d{2}|"ms"|time/i);
const before = statSync(report).mtimeMs;
res = bots(join(HERE, 'example', 'scenarios'), '--report', report);
assert.match(res.stdout, /report unchanged/);
assert.equal(statSync(report).mtimeMs, before);
ok('bot-scenarios: the example passes (5 pass, 1 declared skip, the dodger gives up twice); the report has no times and a rerun leaves it untouched');

/** A scenario folder made from the example, with changes. */
const variantDir = (name, change) => {
  const dir = join(work, name);
  cpSync(join(HERE, 'example', 'scenarios'), dir, { recursive: true });
  const file = join(dir, 'door.bots.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  change(data.scenarios, index);
  writeFileSync(file, JSON.stringify(data));
  writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
  return dir;
};
const byId = (list, id) => list.find((s) => s.id === id);

let dir = variantDir('leaky', (list) => { for (const s of list) s.setup = { ...s.setup, variant: 'leaky' }; });
res = bots(dir, '--report', join(dir, 'r.json'));
assert.equal(res.status, 1);
assert.match(res.stdout, /FAIL {8}door\.dodger[\s\S]*never opened at seed 1: opened was true/);
ok('bot-scenarios: when pressing every key opens the door, the dodger wins and the run fails');

dir = variantDir('sealed', (list) => { for (const s of list) s.setup = { ...s.setup, variant: 'sealed' }; byId(list, 'door.solver').expect = [{ check: 'predicate', name: 'allEnded', is: true }]; });
res = bots(dir);
assert.equal(res.status, 1);
assert.match(res.stdout, /door\.dodger[\s\S]*vacuous: its witness door\.solver never made opened true/);
assert.match(res.stdout, /PASS {8}door\.solver/);
ok('bot-scenarios: on a door no one can open, "the dodger never opens it" fails as vacuous even though the dodger never opened it');

dir = variantDir('hang', (list) => { const s = byId(list, 'door.solver'); s.setup = { variant: 'hang', limitMs: 60000 }; s.expect = [{ check: 'event', where: { kind: 'answer' } }]; });
res = bots(dir);
assert.equal(res.status, 1);
assert.match(res.stdout, /door\.solver[\s\S]*not-stuck at the play: 1 sitting\(s\) still going after 60000 ms of game time/);
ok('bot-scenarios: a sitting still going at its game-time limit is stuck, and stuck fails without any check asking');

dir = variantDir('not-offered', (list) => { byId(list, 'door.misser.one-up').bot = { kind: 'misser', mistake: 'not-a-mistake' }; });
res = bots(dir);
assert.equal(res.status, 1);
assert.match(res.stdout, /NOT-OFFERED door\.misser\.one-up/);
ok('bot-scenarios: a misser whose mistake no question offers is not-offered, which fails');

dir = variantDir('undeclared', (list, index) => { index.skipped = []; });
res = bots(dir);
assert.equal(res.status, 1);
assert.match(res.stdout, /door\.misser\.backwards {2}\(skipped but not declared in index\.json: no code can show the mistake backwards\)/);
ok('bot-scenarios: a skip that index.json doesn\'t declare fails');

dir = variantDir('stale-skip', (list) => { byId(list, 'door.misser.backwards').requires = { mistake: 'mirror' }; byId(list, 'door.misser.backwards').bot.mistake = 'mirror'; });
res = bots(dir);
assert.equal(res.status, 1);
assert.match(res.stdout, /declared skipped, but the content can offer it now/);
ok('bot-scenarios: a declared skip fails once the content can offer it again');

const onlyReport = join(work, 'only.json');
res = bots(join(HERE, 'example', 'scenarios'), '--only', 'door.dodger', '--report', onlyReport);
assert.equal(res.status, 0, res.stdout);
assert.match(res.stdout, /PASS {8}door\.solver/);
assert.match(res.stdout, /--only run, report left alone/);
assert.throws(() => statSync(onlyReport));
ok('bot-scenarios: --only runs the witness too and leaves the report alone');

dir = variantDir('bad-format', (list) => { list.push({ id: 'door.solver', bot: { kind: 'flyer' }, expect: [{ check: 'never', name: 'opened' }] }); });
res = bots(dir);
assert.equal(res.status, 2);
assert.match(res.stderr, /bot\.kind must be one of/);
assert.match(res.stderr, /a never check needs a witness/);
assert.match(res.stderr, /id door\.solver is used twice/);
write(join(dir, 'extra.json'), '{"v":1,"scenarios":[]}');
assert.match(bots(dir).stderr, /index\.json lists/);
assert.equal(node(runner).status, 2);
ok('bot-scenarios: bad bots, a never without a witness, a repeated id and an unlisted file are format errors (exit 2)');

rmSync(work, { recursive: true, force: true });
console.log(`selftest passed (${passed} checks)`);
