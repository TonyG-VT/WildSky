#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const SRC = join(HERE, 'src');
const TEST = join(HERE, 'test');

function sourceFiles(dir) {
    const files = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...sourceFiles(path));
        else if (/\.[cm]?[jt]s$/.test(entry.name)) files.push(path);
    }
    return files;
}

function withoutComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

function purity() {
    const files = sourceFiles(SRC).filter((file) => file.endsWith('.ts'));
    const banned = [
        /Math\.random/, /\bDate\b/, /\bperformance\b/, /setTimeout|setInterval|requestAnimationFrame/,
        /\bwindow\b/, /\bdocument\b/, /localStorage|indexedDB/, /\bglobalThis\b/, /\bprocess\b/,
        /\brequire\(/, /\bfetch\(/, /\beval\(/, /\bnew Function\b/, /\bimport\s*\(/,
        /packages\/jobs\/depth/, /packages\/roost-lesson/,
    ];
    let imports = 0;
    for (const file of files) {
        const code = withoutComments(readFileSync(file, 'utf8'));
        for (const pattern of banned) {
            if (pattern.test(code)) throw new Error(`purity: ${file} matches ${pattern}`);
        }
        for (const match of code.matchAll(/(?:from|export)\s+['"]([^'"]+)['"]/g)) {
            imports++;
            if (!match[1].startsWith('./') || !match[1].endsWith('.ts')) {
                throw new Error(`purity: ${file} imports ${match[1]}`);
            }
        }
    }
    if (files.length === 0) throw new Error('purity: no TypeScript source found');
    if (files.length > 1 && imports === 0) throw new Error('purity: import scan saw no imports');
    console.log(`purity: ok, ${files.length} source files, ${imports} relative imports`);
}

function run(name, args) {
    console.log(`--- gearling-lessons: ${name}`);
    const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        console.error(`gearling-lessons: ${name} FAILED (exit ${result.status ?? result.signal})`);
        process.exit(1);
    }
}

try {
    purity();
    run('engine boundary', [
        join(ROOT, 'tools/game/engine-boundary.mjs'), '--src', 'packages/gearling-lessons/src', '--engine', 'playcanvas',
    ]);
    run('timer and date lint', [
        join(ROOT, 'tools/game/lint-timers.mjs'), 'packages/gearling-lessons/src', '--ban', 'Date',
    ]);
    run('strict compile', [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.strict.json']);
    const tests = existsSync(TEST) ? sourceFiles(TEST).filter((file) => file.endsWith('.test.ts')).sort() : [];
    if (!tests.length) throw new Error('gearling-lessons: no tests found');
    run('strict test compile', [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', join(HERE, 'tsconfig.test.json')]);
    run('Node tests', ['--experimental-strip-types', '--test', ...tests]);
    console.log('gearling-lessons gate: all passed');
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
