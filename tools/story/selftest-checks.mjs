import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const story = import.meta.dirname;
const fixtures = path.join(story, 'test', 'checks');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

function invoke(script, root, args, json = true) {
  const command = [path.join(story, script + '.mjs'), '--root', root, ...args];
  if (json) command.push('--json');
  const result = spawnSync(process.execPath, command, {
    cwd: root, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null, 'CLI terminated by signal ' + result.signal);
  if (!json) return result;
  let report;
  try { report = JSON.parse(result.stdout); }
  catch { throw Error('Expected one JSON report. Received: ' + (result.stderr || result.stdout)); }
  return { status: result.status, report };
}

// Paths in a patch select fields and array positions, e.g. beats.1.cause.of.
// Copy rows first so larger groups can reuse a complete clean line.
function field(data, key) {
  return key.split('.').reduce((value, part) => value[part], data);
}

function assign(data, key, value) {
  const parts = key.split('.');
  const leaf = parts.pop();
  const parent = parts.reduce((object, part) => object[part], data);
  parent[leaf] = value;
}

function plant(root, relative, test) {
  const file = path.join(root, relative);
  if (Object.hasOwn(test, 'raw')) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, test.raw);
    return;
  }
  const data = read(file);
  for (const [key, from] of Object.entries(test.copy ?? {})) assign(data, key, structuredClone(field(data, from)));
  for (const [key, value] of Object.entries(test.set ?? {})) assign(data, key, value);
  save(file, data);
}

function verify(result, expectedStatus) {
  const { status, report } = result;
  assert.equal(status, expectedStatus, JSON.stringify(report));
  assert.equal(report.ok, expectedStatus === 0);
  assert.equal(report.fails, report.findings.filter(f => f.level === 'fail').length);
  assert.equal(report.warnings, report.findings.filter(f => f.level === 'warn').length);
}

function plantedCase(root, script, files, test, prove) {
  plant(root, files[test.file], test);
  const run = (...more) => invoke(script, root, [...(test.args ?? []), ...more]);
  const result = run();
  const level = test.level ?? 'fail';
  verify(result, level === 'fail' ? 1 : 0);
  const findings = result.report.findings;
  const matches = findings.filter(f => f.check === test.check && f.where === test.where &&
    f.file === files[test.foundIn ?? test.file] && f.level === level);
  assert.ok(matches.length, 'Expected ' + test.check + ' at ' + test.where + ', got ' + JSON.stringify(findings));
  if (test.count !== undefined) assert.equal(matches.length, test.count);
  for (const phrase of test.includes ?? []) assert.ok(matches.some(f => f.message.includes(phrase)), phrase);
  const other = findings.filter(f => f.check !== test.check);
  assert.deepEqual([...new Set(other.map(f => f.check))].sort(), [...(test.also ?? [])].sort(),
    'Unexpected additional findings: ' + JSON.stringify(other));
  if (prove) {
    const disabled = run('--off', test.check);
    verify(disabled, other.some(f => f.level === 'fail') ? 1 : 0);
    assert.deepEqual(disabled.report.findings, other, '--off must remove just the selected check');
  }
}

function selftest() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--prove-it-can-fail')) throw Error('Usage: node selftest-checks.mjs [--prove-it-can-fail]');
  const { cases, files } = read(path.join(fixtures, 'cases.json'));
  const temp = mkdtempSync(path.join(tmpdir(), 'story-checks-'));
  let passed = 0;
  let failed = 0;
  function test(label, check) {
    try {
      check();
      passed++;
      console.log('PASS ' + label);
    } catch (error) {
      failed++;
      console.log('FAIL ' + label + ' — ' + error.message.replace(/\s+/gu, ' '));
    }
  }
  try {
    const clean = path.join(temp, 'clean');
    cpSync(path.join(fixtures, 'clean'), clean, { recursive: true });
    let sequence = 0;
    for (const [script, entries] of Object.entries(cases)) {
      test(script + ' clean', () => {
        const result = invoke(script, clean, script === 'user_lines' ? ['--log', 'docs/decisions.md'] : []);
        verify(result, 0);
        assert.deepEqual(result.report.findings, []);
        assert.deepEqual(result.report.notes, [], 'Clean fixture silently skipped an input');
      });
      for (const entry of entries) {
        test(`${script} ${entry.check} at ${entry.where}`, () => {
          const root = path.join(temp, String(++sequence));
          cpSync(clean, root, { recursive: true });
          plantedCase(root, script, files, entry, args.includes('--prove-it-can-fail'));
        });
      }
    }
    test('user_lines --list outputs one id per line', () => {
      const result = invoke('user_lines', clean, ['--list'], false);
      assert.equal(result.status, 0);
      assert.equal(result.stdout, 'ines.hello.01\n');
    });
    test('user_lines matches quoted log text and applies fixes in order', () => {
      const root = path.join(temp, 'quote-and-fixes');
      cpSync(clean, root, { recursive: true });
      plant(root, 'docs/alternate.md', { raw: '- "Catch"\n  the kite\'s tail.\n' });
      plant(root, files.lines, { set: {
        'lines.0.userText': '“Catch” / the kite’s tail.',
        'lines.0.fixes': [{ from: 'Catch', to: 'Mind' }, { from: 'Mind', to: 'Hold' }],
        'lines.0.text': '“Hold” / the  kite’s tail.'
      } });
      const result = invoke('user_lines', root, ['--log', 'docs/decisions.md', '--log', 'docs/alternate.md']);
      verify(result, 0);
      assert.deepEqual(result.report.findings, []);
    });
    test('facts_gate --changed and --list-proposed include lines and beats', () => {
      const root = path.join(temp, 'fact-impact');
      cpSync(clean, root, { recursive: true });
      plant(root, files.lines, { set: { 'lines.0.facts': ['kite.ribbon'] } });
      plant(root, files.beats, { set: { 'beats.1.sources': ['kite.ribbon'] } });
      const changed = invoke('facts_gate', root, ['--strict', '--changed', 'pier.open', 'kite.ribbon']);
      verify(changed, 0);
      assert.deepEqual(changed.report.lines.map(line => line.id), ['ines.hello.01']);
      assert.deepEqual(changed.report.beats.map(beat => beat.id), ['pier.flutter']);
      const listed = invoke('facts_gate', root, ['--list-proposed']);
      verify(listed, 0);
      assert.equal(listed.report.proposedFacts[0].id, 'kite.ribbon');
      assert.deepEqual(listed.report.proposedFacts[0].lines, ['ines.hello.01']);
      assert.deepEqual(listed.report.proposedFacts[0].beats, ['pier.flutter']);
    });
    test('optional inputs are skipped and required input errors exit 2', () => {
      const root = path.join(temp, 'optional-inputs');
      cpSync(clean, root, { recursive: true });
      plant(root, files.config, { set: { people: 'no-cards', lines: 'no-lines', screen: 'no-screen.json' } });
      const result = invoke('beat_check', root, []);
      verify(result, 0);
      assert.match(result.report.notes.join(' '), /people/);
      assert.match(result.report.notes.join(' '), /lines/);
      plant(root, files.config, { set: { lines: 'content/lines' } });
      const names = invoke('names_gate', root, []);
      verify(names, 0);
      assert.match(names.report.notes.join(' '), /screen/);
      const missing = invoke('facts_check', root, ['--config', 'absent.json']);
      assert.equal(missing.status, 2);
      assert.match(missing.report.error, /absent\.json/);
      plant(root, files.names, { raw: '{ broken file\n' });
      const malformed = invoke('names_gate', root, []);
      assert.equal(malformed.status, 2);
      assert.match(malformed.report.error, /Bad JSON.*names\.json/);
    });
    test('design_leak --strict counts warnings as failures', () => {
      const root = path.join(temp, 'strict');
      cpSync(clean, root, { recursive: true });
      plant(root, files.screen, { set: { 'texts.0.text': 'The ribbon follows the wind.' } });
      const { status, report } = invoke('design_leak', root, ['--strict']);
      assert.equal(status, 1);
      assert.equal(report.ok, false);
      assert.equal(report.fails, 1);
      assert.equal(report.warnings, 1);
    });
  } finally {
    // Remove only the scratch directory created by this invocation.
    rmSync(temp, { recursive: true, force: true });
  }
  console.log(`selftest-checks: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

try { selftest(); }
catch (error) {
  console.error('selftest-checks: ' + error.message.replace(/\s+/gu, ' '));
  process.exitCode = 2;
}
