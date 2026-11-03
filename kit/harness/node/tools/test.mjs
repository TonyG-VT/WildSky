#!/usr/bin/env node
// npm test, npm run test:browsers, npm run test:e2e (kit/harness/DESIGN.md §14). Runs Node's own test
// runner over test/<unit>/, one file at a time, since the tests share the harness's test ports.
//
//   node tools/test.mjs [--browsers | --e2e] [unit …]
//
// Plain tests are test/<unit>/**/*.test.mjs; tests that start browsers are named *.browser.test.mjs and
// run only with --browsers; test/e2e/ (the mock build's) runs only with --e2e. Naming units (server,
// probe, …) runs only theirs.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { NODE_DIR } from '../lib/paths.mjs';

const args = process.argv.slice(2);
const browsers = args.includes('--browsers');
const e2e = args.includes('--e2e');
const units = args.filter((a) => !a.startsWith('--'));
const testDir = join(NODE_DIR, 'test');

function find(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) {
      if (name !== 'fixtures' && name !== 'node_modules') find(abs, out);
    } else if (name.endsWith('.test.mjs')) out.push(abs);
  }
  return out;
}

const files = find(testDir).filter((f) => {
  const rel = relative(testDir, f).split('/');
  const unit = rel[0];
  if (units.length && !units.includes(unit)) return false;
  if (e2e) return unit === 'e2e';
  if (unit === 'e2e') return false;
  return browsers ? f.endsWith('.browser.test.mjs') : !f.endsWith('.browser.test.mjs');
});
if (!files.length) {
  console.error('no test files match');
  process.exit(1);
}
const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], { stdio: 'inherit', cwd: NODE_DIR });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
