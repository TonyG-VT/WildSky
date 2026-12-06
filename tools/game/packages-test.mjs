#!/usr/bin/env node
/**
 * The packages step of the gate: runs the `test` script of every workspace package that has one (the
 * engine-free packages in packages/, such as the roost lesson's, and anything in kit/ or engine-tests/),
 * one after another, so every part's own tests are in the one gate. A workspace with no package yet is
 * fine: npm's own `--workspaces` refuses to run with none, so this finds them itself.
 *
 *   node tools/game/packages-test.mjs
 *
 * Exit code: 0 every package's tests passed (or there are none), 1 one failed.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const workspaces = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).workspaces ?? [];
const found = [];
for (const pattern of workspaces) {
    // the patterns are "folder/*"
    const base = join(root, pattern.replace(/\/\*$/, ''));
    if (!existsSync(base) || !statSync(base).isDirectory()) continue;
    for (const name of readdirSync(base)) {
        const pkg = join(base, name, 'package.json');
        if (!existsSync(pkg)) continue;
        const scripts = JSON.parse(readFileSync(pkg, 'utf8')).scripts ?? {};
        if (typeof scripts.test === 'string') found.push(join(base, name));
    }
}
if (found.length === 0) {
    console.log('packages: no workspace package has tests yet');
    process.exit(0);
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
let failed = 0;
for (const dir of found) {
    const name = relative(root, dir);
    console.log(`--- ${name}`);
    const done = spawnSync(npm, ['run', 'test', '--workspace', name], { cwd: root, stdio: 'inherit' });
    if (done.status !== 0) { failed++; console.log(`packages: ${name} FAILED`); }
}
console.log(failed === 0 ? `packages: ${found.length} passed` : `packages: ${failed} of ${found.length} failed`);
process.exit(failed === 0 ? 0 : 1);
