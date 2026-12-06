// The gate's own checks fail on a planted fault and pass on clean code: the names check (a Riverheart
// identifier in what ships, the retired companion name or IXL's in a comment), the engine boundary
// and timer lints on the game's own folders, and the packages step (a package's own gate that fails, or a
// package whose tests nothing runs, fails the root gate).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const tools = join(dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });

function game(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), 'aw-checks-'));
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
    }
    return dir;
}
const run = (script: string, args: string[]) => spawnSync(process.execPath, [join(tools, script), ...args], { encoding: 'utf8' });
const RETIRED = 'P' + 'ip';

describe('the names check', () => {
    it('passes clean code, where comments and import paths may name where things came from', () => {
        const root = game({
            'src/a.ts': "// Made from Riverheart's src/ui/menu.ts\nimport { x } from '../library/rh-captions/plan.ts';\nexport const css = 'aw-menu';\n",
            'src/b.css': '/* from rh-captions@1.0.0 */\n.aw-caption { color: red; }\n',
            'dist/assets/index.js': 'const a="aw-menu";'
        });
        const done = run('names.mjs', ['--root', root]);
        expect(done.stdout).toMatch(/names: ok/);
        expect(done.status).toBe(0);
    });
    it('fails on a Riverheart name the game uses, in the source or in what ships', () => {
        for (const files of [
            { 'src/a.ts': "export const KEY = 'riverheart.music';\n" },
            { 'src/a.ts': "el.className = 'rh-menu';\n" },
            { 'dist/assets/index.css': '.rh-caption{color:red}' },
            { 'dist/assets/index.js': 'indexedDB.open("riverheart",1)' },
            { 'src/rh-menu.css': '.aw-x{}' }
        ]) {
            const root = game(files);
            expect(run('names.mjs', ['--root', root]).status, JSON.stringify(files)).toBe(1);
            rmSync(root, { recursive: true, force: true });
        }
    });
    it("fails on the companion's retired name or IXL's, even in a comment", () => {
        for (const text of [`// says ${RETIRED} here\nexport {};\n`, '/* IXL skill row */\nexport {};\n']) {
            const root = game({ 'src/a.ts': text });
            expect(run('names.mjs', ['--root', root]).status).toBe(1);
            rmSync(root, { recursive: true, force: true });
        }
    });
});

describe('the engine boundary and the timer lint', () => {
    it('let the drawing folders import the engine, and nothing else', () => {
        const clean = game({ 'src/stage/a.ts': "import { Entity } from 'playcanvas';\nexport { Entity };\n", 'src/core/b.ts': 'export const b = 1;\n' });
        const args = ['--src', join(clean, 'src'), '--engine', 'playcanvas', '--allow', 'stage'];
        expect(run('engine-boundary.mjs', args).status).toBe(0);
        writeFileSync(join(clean, 'src/core/b.ts'), "import type { Entity } from 'playcanvas';\nexport type B = Entity;\n");
        expect(run('engine-boundary.mjs', args).status).toBe(1);
    });
    it('find a timer or the date outside the game clock', () => {
        const root = game({ 'src/ui/a.ts': 'export const a = 1;\n' });
        expect(run('lint-timers.mjs', [join(root, 'src'), '--ban', 'Date']).status).toBe(0);
        writeFileSync(join(root, 'src/ui/a.ts'), 'setTimeout(() => 1, 5);\n');
        expect(run('lint-timers.mjs', [join(root, 'src'), '--ban', 'Date']).status).toBe(1);
        writeFileSync(join(root, 'src/ui/a.ts'), 'export const t = Date.now();\n');
        expect(run('lint-timers.mjs', [join(root, 'src'), '--ban', 'Date']).status).toBe(1);
    });
});

describe('the packages step', () => {
    const manifest = JSON.stringify({ name: 'g', private: true, workspaces: ['packages/*', 'kit/*', 'engine-tests/*'] });
    const passing = "console.log('lesson gate: all passed');\n";
    const failing = "console.log('FAIL  tests');\nprocess.exitCode = 1;\n";
    it("runs each package's own gate.mjs, and fails when one fails", () => {
        const root = game({ 'package.json': manifest, 'packages/lesson/gate.mjs': failing, 'packages/lesson/test/a.test.ts': '' });
        const failed = run('packages-test.mjs', ['--root', root]);
        expect(failed.stdout).toMatch(/packages\/lesson/);
        expect(failed.status).toBe(1);
        writeFileSync(join(root, 'packages/lesson/gate.mjs'), passing);
        const passed = run('packages-test.mjs', ['--root', root]);
        expect(passed.stdout).toMatch(/lesson gate: all passed/);
        expect(passed.status).toBe(0);
    });
    it('fails a package in packages/ whose tests nothing runs (no gate.mjs, no test script)', () => {
        const root = game({ 'package.json': manifest, 'packages/lesson/test/a.test.ts': '', 'packages/lesson/src/a.ts': 'export {};\n' });
        const done = run('packages-test.mjs', ['--root', root]);
        expect(done.stdout + done.stderr).toMatch(/packages\/lesson has tests but nothing runs them/);
        expect(done.status).toBe(1);
    });
    it('still runs a package.json test script, failing with it', () => {
        const root = game({
            'package.json': manifest,
            'packages/rules/package.json': JSON.stringify({ name: 'rules', scripts: { test: 'node -e "process.exit(3)"' } })
        });
        expect(run('packages-test.mjs', ['--root', root]).status).toBe(1);
    });
    it('lists, but does not fail on, proof folders in engine-tests/ that run on their own', () => {
        const root = game({ 'package.json': manifest, 'engine-tests/movement/test/run-node.mjs': '' });
        const done = run('packages-test.mjs', ['--root', root]);
        expect(done.stdout).toMatch(/engine-tests\/movement: no gate\.mjs or test script/);
        expect(done.status).toBe(0);
    });
});
