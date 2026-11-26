#!/usr/bin/env node
/**
 * The gate: every step a commit must pass before it is merged, in order, with the time each took.
 * It stops at the first step that fails and exits 1.
 *
 * Made general from Riverheart's tools/gate/gate.mjs (2026-11-24; green on every merge of Builds 2 to 4):
 * the steps come from a small JSON file instead of being written into the script.
 *
 *   node gate.mjs [--config gate.json] [--cwd DIR] [--quick] [--only=a,b] [--json FILE]
 *
 * gate.json (default: ./gate.json; the steps run in --cwd, default the config file's folder):
 *   { "steps": [
 *       { "name": "typecheck", "run": [["node_modules/.bin/tsc", "-p", "tsconfig.json"]] },
 *       { "name": "timers",    "run": ["node ~/.claude/skills/game-mechanics/scripts/lint-timers.mjs src --allow src/clock/driver.ts --ban Date"] },
 *       { "name": "build",     "full": true, "run": ["npx vite build --logLevel warn"] },
 *       { "name": "browser",   "full": true, "run": ["npx vitest run --config vitest.browser.config.ts"] } ] }
 * Each step runs its commands in turn: an array is run as it is (a first word "node" means this Node),
 * a string through /bin/sh -c.
 * --quick   leaves out the steps marked "full" (the slow browser steps) and says it is not a full gate.
 * --only    runs just the steps named.
 * --json    also writes every step's status and seconds to FILE.
 * Exit 0 every step it ran passed, 1 a step failed, 2 a wrong call or a bad config.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function usage(message) {
    if (message) console.error(`gate: ${message}`);
    console.error('usage: node gate.mjs [--config gate.json] [--cwd DIR] [--quick] [--only=a,b] [--json FILE]');
    process.exit(2);
}

const args = process.argv.slice(2);
let configPath = 'gate.json', cwdArg = null, quick = false, only = null, jsonOut = null;
for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--config') configPath = args[++i];
    else if (a === '--cwd') cwdArg = args[++i];
    else if (a === '--json') jsonOut = args[++i];
    else if (a === '--quick') quick = true;
    else if (a.startsWith('--only=')) only = a.slice(7).split(',').filter(Boolean);
    else usage(`unknown option ${a}`);
}
if (!configPath || !existsSync(configPath)) usage(`no config file ${configPath}`);
let config;
try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
} catch (e) {
    usage(`${configPath} isn't JSON (${e.message})`);
}
const steps = config?.steps;
if (!Array.isArray(steps) || steps.length === 0 || steps.some((s) => !s || typeof s.name !== 'string' || !Array.isArray(s.run) || s.run.length === 0
    || s.run.some((r) => !(typeof r === 'string' || (Array.isArray(r) && r.length > 0 && r.every((w) => typeof w === 'string')))))) {
    usage(`${configPath} needs "steps": [{ "name": "...", "run": [["cmd", "arg"] or "shell line", ...], "full": true? }]`);
}
const badOnly = (only ?? []).filter((n) => !steps.some((s) => s.name === n));
if (badOnly.length) usage(`no step named ${badOnly.join(', ')} (steps: ${steps.map((s) => s.name).join(', ')})`);
const cwd = resolve(cwdArg ?? dirname(resolve(configPath)));

const results = [];
let failed = false;
for (const step of steps) {
    const skip = (only && !only.includes(step.name)) || (quick && step.full === true);
    if (skip || failed) {
        results.push({ name: step.name, status: skip ? 'skipped' : 'not run', seconds: 0 });
        continue;
    }
    console.log(`\n=== gate: ${step.name} ===`);
    const started = performance.now();
    let ok = true;
    for (const run of step.run) {
        const [cmd, ...rest] = typeof run === 'string' ? ['/bin/sh', '-c', run] : run;
        const done = spawnSync(cmd === 'node' ? process.execPath : cmd, rest, { cwd, stdio: 'inherit' });
        if (done.error) console.error(`gate: ${step.name}: couldn't run ${cmd} (${done.error.message})`);
        if (done.status !== 0) {
            ok = false;
            break;
        }
    }
    results.push({ name: step.name, status: ok ? 'passed' : 'FAILED', seconds: Math.round((performance.now() - started) / 100) / 10 });
    if (!ok) failed = true;
}

console.log('\n=== gate ===');
const width = Math.max(10, ...results.map((r) => r.name.length));
for (const r of results) console.log(`  ${r.name.padEnd(width)} ${r.status}${r.status === 'passed' || r.status === 'FAILED' ? `  ${r.seconds.toFixed(1)} s` : ''}`);
const partial = results.some((r) => r.status === 'skipped');
const verdict = failed ? 'gate: FAILED' : partial ? 'gate: passed the steps it ran. Steps were skipped, so this is not a full gate.' : 'gate: green';
console.log(verdict);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify({ config: resolve(configPath), cwd, quick, only, results, verdict, at: new Date().toISOString() }, null, 1)}\n`);
process.exit(failed ? 1 : 0);
