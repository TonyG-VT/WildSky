#!/usr/bin/env node
/**
 * The packages step of the gate: runs every workspace package's own checks, one after another, so every
 * part's tests are in the one gate (`npm run gate`).
 *
 * - A package with a `gate.mjs` at its top (the roost lesson's, packages/roost-lesson/gate.mjs) runs it with
 *   Node: it is that package's whole gate (its types, tests, bots and math checks), and its exit code counts.
 * - Otherwise a package with a `test` script in its package.json runs it (`npm run test --workspace`).
 * - A folder in packages/ (the game's engine-free packages) that has tests but neither of those fails the
 *   step: its tests would otherwise never run (the outside review of 2026-12-06 found the roost lesson's
 *   70 tests outside the root gate). Folders in kit/ and engine-tests/ are proofs that run on their own:
 *   one with neither is listed, not failed.
 *
 * npm's own `--workspaces` refuses to run with no workspace at all, so this finds them itself.
 *
 *   node tools/game/packages-test.mjs [--root DIR]
 *
 * Exit code: 0 every package's checks passed (or there are none), 1 one failed or a package's tests can't run.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const at = args.indexOf('--root');
const root = at >= 0 && args[at + 1] ? args[at + 1] : join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const workspaces = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).workspaces ?? [];

/** The folders whose packages must have a runner for their tests: the game's engine-free packages. */
const MUST_RUN = new Set(['packages']);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

/** True when the folder holds test files (a test/ or tests/ folder with any file, or a *.test.* file), outside node_modules. */
function hasTests(dir, depth = 0) {
    if (depth > 4) return false;
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const path = join(dir, name);
        const isDir = statSync(path).isDirectory();
        if (!isDir && TEST_FILE.test(name)) return true;
        if (isDir && (name === 'test' || name === 'tests') && readdirSync(path).length > 0) return true;
        if (isDir && hasTests(path, depth + 1)) return true;
    }
    return false;
}

const runs = [];          // { name, kind: 'gate' | 'script', dir }
const unrun = [];         // packages/ folders with tests and no runner: a failure
const listed = [];        // kit/ and engine-tests/ folders with no runner: listed only
for (const pattern of workspaces) {
    // the patterns are "folder/*"
    const group = pattern.replace(/\/\*$/, '');
    const base = join(root, group);
    if (!existsSync(base) || !statSync(base).isDirectory()) continue;
    for (const name of readdirSync(base).sort()) {
        const dir = join(base, name);
        if (name.startsWith('.') || !statSync(dir).isDirectory()) continue;
        const label = relative(root, dir);
        if (existsSync(join(dir, 'gate.mjs'))) { runs.push({ name: label, kind: 'gate', dir }); continue; }
        const pkg = join(dir, 'package.json');
        const scripts = existsSync(pkg) ? JSON.parse(readFileSync(pkg, 'utf8')).scripts ?? {} : {};
        if (typeof scripts.test === 'string') { runs.push({ name: label, kind: 'script', dir }); continue; }
        if (MUST_RUN.has(group) && hasTests(dir)) unrun.push(label);
        else listed.push(label);
    }
}

for (const name of listed) console.log(`packages: ${name}: no gate.mjs or test script (runs on its own; not part of this step)`);
for (const name of unrun) console.error(`packages: ${name} has tests but nothing runs them: give it a gate.mjs or a package.json test script`);
if (runs.length === 0 && unrun.length === 0) {
    console.log('packages: no workspace package has tests yet');
    process.exit(0);
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
let failed = 0;
for (const { name, kind, dir } of runs) {
    console.log(`--- ${name} (${kind === 'gate' ? 'its gate.mjs' : 'its test script'})`);
    const done = kind === 'gate'
        ? spawnSync(process.execPath, [join(dir, 'gate.mjs')], { cwd: root, stdio: 'inherit' })
        : spawnSync(npm, ['run', 'test', '--workspace', name], { cwd: root, stdio: 'inherit' });
    if (done.status !== 0) { failed++; console.log(`packages: ${name} FAILED (exit ${done.status ?? done.signal})`); }
}
const total = runs.length + unrun.length;
const bad = failed + unrun.length;
console.log(bad === 0 ? `packages: ${runs.length} passed` : `packages: ${bad} of ${total} failed`);
process.exit(bad === 0 ? 0 : 1);
