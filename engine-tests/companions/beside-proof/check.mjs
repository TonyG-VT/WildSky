#!/usr/bin/env node
// The one-beside lane's checks in one command. Run from the repo root with Node 22:
//
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node engine-tests/companions/beside-proof/check.mjs [--json FILE] [--base REF] [--keep]
//
// 1. tests:   node --test engine-tests/companions/test/one-beside.test.mjs. Every test passes; none is skipped,
//             cancelled or left to do.
// 2. mutants: the tests can fail. A scratch copy of the rule, the roster and the tests (outside the repo, kept
//             with --keep) passes as it is, and each planted fault below makes the tests fail.
// 3. roster:  content/game/crew-roster.json still says stand_in: true.
// 4. paths:   against the merge base with join/demo-1212 (or --base REF), plus anything staged, unstaged or
//             untracked, the branch changes only this lane's paths, and never the follow lane's four files or
//             src/game/morning/companion-settings.ts.
// 5. library: the film's two camera parts copied from the studio library (beside-proof/library/, recorded in
//             beside-proof/library.lock.json) still match the library's files (library check).
//
// Exit 0 when all five pass, 1 when one fails, 2 when the checks could not run.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TEST = 'engine-tests/companions/test/one-beside.test.mjs';
const RULE = 'src/companions/one-beside.mjs';
const ROSTER = 'content/game/crew-roster.json';
const PROOF = 'engine-tests/companions/beside-proof';
const LIBRARY = '/Users/tony.guillaro/.local/bin/library';
const OWNED = [
    /^src\/companions\/one-beside\.mjs$/,
    /^engine-tests\/companions\/test\/one-beside\.test\.mjs$/,
    /^engine-tests\/companions\/beside-proof\//,
    /^content\/game\/crew-roster\.json$/,
];
const FORBIDDEN = [
    'src/companions/follow-path.mjs',
    'src/companions/gearlings.mjs',
    'src/companions/visibility.mjs',
    'engine-tests/companions/test/follow-path.test.mjs',
    'src/game/morning/companion-settings.ts',
];
// Each fault gives the file, exact text, replacement and expected number of matches (one unless specified).
const MUTANTS = [
    ['two friends on the road', RULE, 'export const ROAD_LIMIT = 1;', 'export const ROAD_LIMIT = 2;'],
    ['a second road friend while one is beside', RULE, "if (this.#road !== null) return this.#answer(request, false, 'one-already-beside');", ''],
    ['the job friend joins the road on leaving', RULE, "this.#second = null;\n        return this.#answer(request, true, 'left');", "this.#road = this.#second ?? this.#road;\n        this.#second = null;\n        return this.#answer(request, true, 'left');"],
    ['a second friend outside any job', RULE, "if (this.#job === null) return this.#answer(request, false, 'not-inside-a-named-job');", "if (this.#job === null) { this.#second = id; return this.#answer(request, true, 'at-the-job'); }"],
    ['a carry is accepted', RULE, "Object.freeze(['push', 'stop', 'trip', 'carry'])", "Object.freeze(['push', 'stop', 'trip'])"],
    ['a friend walks an empty road', RULE, "if (this.roadId === '') return this.#answer(request, false, 'nobody-on-the-road-in-this-period');", "if (this.roadId === '') { this.#road = id; return this.#answer(request, true, 'beside'); }"],
    ['a travel count of 3 is accepted', RULE, 'if (count > ROAD_LIMIT) return', 'if (count > ROAD_LIMIT && count !== 3) return'],
    ['the rule clears stand_in', RULE, 'return this.#roster.standIn;', 'return false;'],
    ['the roster drops the stand-in flag', ROSTER, '"stand_in": true,', '"stand_in": false,'],
    ['a route fails at exactly 8 m', RULE, 'distanceM > ROUTE_FAIL.behindM', 'distanceM >= ROUTE_FAIL.behindM'],
    ['a route fails at exactly 1 s', RULE, 'outOfViewS > ROUTE_FAIL.outOfViewS', 'outOfViewS >= ROUTE_FAIL.outOfViewS'],
    ['a failed route brings the friend back', RULE, 'this.#recorded = true;', 'this.#recorded = true;\n            friend[2] = boy[2] - 1;'],
    ['the route numbers are copied, not read', RULE, 'behindM: GEARLING_SETTINGS.rejoinDistance,', 'behindM: 9,'],
    ['the rule names a friend', RULE, '/** At most this many friends are on the road with the boy. */', '/** At most this many friends are on the road with the boy (the crawler). */'],
    ['the rule reads the flock list', RULE, "import { dirOf, distanceH, dot, sub } from './math.mjs';", "import { dirOf, distanceH, dot, sub } from './math.mjs';\nimport { FOLLOWERS } from './footprints.mjs';"],
    ['B5: enterJob accepts invalid names', RULE, "if (!isId(name)) return this.#answer(request, false, 'not-a-job-name');", ''],
    ['B6: leaving and rejoining the road keeps the old route timer', RULE, 'this.#watch.reset();', '', 2],
    ['B7: the road friend becomes a second friend at the job', RULE, "if (id === this.#road) return this.#answer(request, true, 'the-road-friend-works-here');", ''],
];

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const jsonOut = option('--json');
const git = (...a) => {
    const r = spawnSync('git', ['--no-optional-locks', ...a], { cwd: REPO, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr.trim()}`);
    return r.stdout;
};
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function runTests(root) {
    const r = spawnSync(process.execPath, ['--test', join(root, TEST)], { cwd: root, encoding: 'utf8', timeout: 300000 });
    const count = (name) => Number((r.stdout.match(new RegExp(`^# ${name} (\\d+)$`, 'm')) || [])[1] ?? NaN);
    return { exit: r.status, tests: count('tests'), pass: count('pass'), fail: count('fail'), cancelled: count('cancelled'), skipped: count('skipped'), todo: count('todo'), tail: r.stdout.split('\n').slice(-12).join('\n') + r.stderr.slice(-600) };
}

function mutants() {
    const scratch = mkdtempSync(join(tmpdir(), 'beside-mutants-'));
    try {
        // Include the flock list so the forbidden-import fault reaches the test instead of failing to load.
        for (const file of [RULE, 'src/companions/settings.mjs', 'src/companions/math.mjs', 'src/companions/footprints.mjs', ROSTER, TEST]) {
            mkdirSync(dirname(join(scratch, file)), { recursive: true });
            cpSync(join(REPO, file), join(scratch, file));
        }
        symlinkSync(join(REPO, 'node_modules'), join(scratch, 'node_modules'), 'dir');
        const clean = runTests(scratch);
        const results = [];
        for (const [name, file, find, replace, expected = 1] of MUTANTS) {
            const path = join(scratch, file);
            const original = readFileSync(path, 'utf8');
            const found = original.split(find).length - 1;
            if (found !== expected) { results.push({ name, applied: false, found, expected }); continue; }
            writeFileSync(path, original.replaceAll(find, replace));
            const r = runTests(scratch);
            writeFileSync(path, original);
            const testsFailed = r.exit === 1 && r.tests === clean.tests && r.fail > 0;
            results.push({ name, applied: true, found, testsFailed, fail: r.fail, exit: r.exit });
        }
        const ok = clean.exit === 0 && results.every((m) => m.applied && m.testsFailed);
        return { ok, scratch, cleanExit: clean.exit, cleanPass: clean.pass, killed: results.filter((m) => m.testsFailed).length, of: MUTANTS.length, results };
    } finally {
        if (!args.includes('--keep')) rmSync(scratch, { recursive: true, force: true });
    }
}

function paths() {
    const base = option('--base') ?? git('merge-base', 'HEAD', 'join/demo-1212').trim();
    const changed = [...new Set([
        ...lines(git('diff', '--name-only', base, 'HEAD')),
        ...lines(git('diff', '--name-only')),
        ...lines(git('diff', '--name-only', '--cached')),
        ...lines(git('ls-files', '--others', '--exclude-standard')),
    ])].sort();
    const forbidden = changed.filter((f) => FORBIDDEN.includes(f));
    const outside = changed.filter((f) => !OWNED.some((re) => re.test(f)));
    return { ok: forbidden.length === 0 && outside.length === 0, base, changed, forbidden, outside };
}

function library() {
    const r = spawnSync(LIBRARY, ['check', join(REPO, PROOF)], { encoding: 'utf8' });
    const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
    if (r.error) return { ok: false, exit: null, said: `could not run ${LIBRARY}: ${r.error.message}` };
    return { ok: r.status === 0, exit: r.status, said };
}

let report;
try {
    const tests = runTests(REPO);
    tests.ok = tests.exit === 0 && tests.fail === 0 && tests.cancelled === 0 && tests.skipped === 0 && tests.todo === 0 && tests.pass === tests.tests && tests.pass >= 21;
    const planted = mutants();
    const roster = JSON.parse(readFileSync(join(REPO, ROSTER), 'utf8'));
    const flag = { ok: roster.stand_in === true, stand_in: roster.stand_in };
    const touched = paths();
    const copies = library();
    report = { ok: tests.ok && planted.ok && flag.ok && touched.ok && copies.ok, node: process.version, tests, mutants: planted, roster: flag, paths: touched, library: copies };
} catch (error) {
    console.error(`check: could not run: ${error.message}`);
    process.exit(2);
}

const mark = (ok) => (ok ? 'PASS' : 'FAIL');
console.log(`${mark(report.tests.ok)}  tests: ${report.tests.pass} of ${report.tests.tests} passed, ${report.tests.fail} failed, ${report.tests.skipped} skipped (${TEST}, Node ${report.node})`);
console.log(`${mark(report.mutants.ok)}  mutants: the clean copy ${report.mutants.cleanExit === 0 ? 'passes' : 'FAILS'}; ${report.mutants.killed} of ${report.mutants.of} planted faults make the tests fail`);
for (const m of report.mutants.results) if (!m.applied || !m.testsFailed) console.log(`        not caught: ${m.name}${m.applied ? '' : ` (found ${m.found} matches, expected ${m.expected})`}`);
console.log(`${mark(report.roster.ok)}  roster: stand_in is ${JSON.stringify(report.roster.stand_in)} (${ROSTER})`);
console.log(`${mark(report.paths.ok)}  paths: ${report.paths.changed.length} changed since ${report.paths.base.slice(0, 12)}; follow files or companion-settings.ts touched: ${report.paths.forbidden.length ? report.paths.forbidden.join(', ') : 'none'}; outside the lane: ${report.paths.outside.length ? report.paths.outside.join(', ') : 'none'}`);
console.log(`${mark(report.library.ok)}  library: ${report.library.said.split('\n').at(-1)} (exit ${report.library.exit})`);
if (jsonOut) writeFileSync(resolve(jsonOut), JSON.stringify(report, null, 2) + '\n');
console.log(report.ok ? 'beside checks: PASS' : 'beside checks: FAIL');
process.exit(report.ok ? 0 : 1);
