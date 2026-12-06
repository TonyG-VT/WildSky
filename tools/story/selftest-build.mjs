import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { jsonText, readJson, readText, writeJson, writeText } from './lib/build-common.mjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));
let options;

function command(root, script, args = [], code = 0, json = true) {
  const extra = options.off.flatMap(id => ['--off', id]);
  if (options.config) extra.push('--config', options.config);
  if (json) extra.push('--json');
  const result = spawnSync(process.execPath,
    [path.join(scripts, script + '.mjs'), '--root', root, ...extra, ...args],
    { cwd: root, encoding: 'utf8', timeout: 10000 });
  if (result.error) throw result.error;
  const output = result.stderr + result.stdout;
  assert.doesNotMatch(output, /\n\s+at (?:file:|Object\.|Module\.)/u, 'Unexpected stack trace');
  if (code !== null) {
    assert.equal(result.status, code, `${script} exited ${result.status}, expected ${code}. ${output.slice(0, 900)}`);
  } else {
    assert.ok([0, 1].includes(result.status), `${script} could not run: ${output.slice(0, 600)}`);
  }
  if (!json) return result;
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, result.status === 0);
  assert.equal(report.fails, report.findings.filter(row => row.level === 'fail').length);
  assert.equal(report.warnings, report.findings.filter(row => row.level === 'warn').length);
  for (const row of report.findings) {
    for (const key of ['file', 'where', 'check', 'level', 'message']) {
      assert.equal(typeof row[key], 'string', `Finding is missing ${key}`);
    }
    assert.ok(['fail', 'warn', 'info'].includes(row.level));
  }
  return report;
}

function patch(root, changes) {
  for (const change of changes) {
    const file = path.join(root, change.file);
    if (Object.hasOwn(change, 'text')) {
      writeText(file, change.text);
    } else if (Object.hasOwn(change, 'replace')) {
      const original = readText(file);
      assert.ok(original.includes(change.replace), `Patch did not match ${change.file}`);
      writeText(file, original.replace(change.replace, change.withText));
    } else {
      const document = readJson(file);
      const parent = change.path.slice(0, -1).reduce((row, key) => row[key], document);
      parent[change.path.at(-1)] = change.value;
      writeJson(file, document);
    }
  }
}

function exerciseCase(root, entry, disabled = false) {
  const { expect } = entry;
  for (const setup of entry.prepare ?? []) command(root, setup);
  patch(root, entry.patch);
  const args = [...(entry.args ?? [])];
  if (disabled) args.push('--off', expect.check);
  const report = command(root, entry.script, args, disabled ? null : expect.code);
  if (expect.check) {
    const rows = report.findings.filter(row => row.check === expect.check);
    if (disabled) {
      assert.equal(rows.length, 0, `Still reported ${expect.check} when switched off`);
      return;
    }
    assert.ok(rows.some(row => row.level === expect.level), `Expected ${expect.level} ${expect.check}, got ${JSON.stringify(report.findings)}`);
  }
  if (expect.verdict) assert.equal(report.verdict, expect.verdict);
  for (const [key, value] of Object.entries(expect.equals ?? {})) {
    const actual = key.split('.').reduce((obj, field) => obj?.[field], report);
    assert.deepEqual(actual, value, key);
  }
  if (expect.retained) {
    const original = entry.patch.find(change => change.file === expect.retained);
    assert.equal(readText(path.join(root, expect.retained)), original.text);
  }
  if (expect.absent) assert.equal(existsSync(path.join(root, expect.absent)), false);
}

function repeatBuild(root, script, args, paths) {
  const report = command(root, script, args);
  const snapshot = paths.map(file => readFileSync(path.join(root, file)));
  assert.deepEqual(command(root, script, args), report, `${script} reports differed`);
  for (const [n, file] of paths.entries()) {
    assert.deepEqual(readFileSync(path.join(root, file)), snapshot[n], `Second build changed ${file}`);
  }
  return report;
}

function gameBuilds(root) {
  const ix = 'content/lines/index.json';
  repeatBuild(root, 'index_build', [], [ix]);
  assert.equal(command(root, 'index_build', ['--check']).warnings, 0);
  const { format, lines } = readJson(path.join(root, ix));
  assert.equal(format, 'story-room/index@1');
  assert.equal(lines.length, 9);
  assert.deepEqual(lines.map(l => l.id), lines.map(l => l.id).sort());
  const voice = readJson(path.join(root, 'readers/voice.json'));
  assert.deepEqual(lines.find(l => l.id === 'ines.ask.01'), {
    id: 'ines.ask.01', speaker: 'ines', group: 'ines.ask', scene: 'pier', source: 'writer',
    text: 'Can you hold this?', hash: voice['ines.ask.01'].hash, file: 'content/lines/pier.lines.json',
  });
  const pier = 'content/story/ink/pier.ink';
  repeatBuild(root, 'scene_build', [], [pier, 'content/story/ink/roof.ink']);
  assert.equal(command(root, 'scene_build', ['--check']).warnings, 0);
  const generated = readText(path.join(root, pier));
  assert.equal(generated.split('\n')[0], '// GENERATED by scene_build.mjs from content/story/scenes/pier.ink. Do not edit.');
  assert.match(generated, /^    Try the red one\. # speaker: ines # id: ines\.color\.01[^\n]*$/m);
  const cue = generated.split('\n').find(line => line.startsWith('    Try'));
  assert.ok(cue.includes(' # once') && cue.includes(' # group: ines.color'));
  assert.match(generated, /^\* \[take the string\]$/m);
  assert.doesNotMatch(generated, />>|\{color\}/);
  const change = command(root, 'stale_report', ['--voice-index', 'readers/voice.json', '--fail-on-pending']).changes[0];
  for (const stage of ['indexed', 'recorded', 'timed', 'cued', 'heard']) assert.equal(change[stage], 'done');
  const log = path.join(root, 'content/lines/changes/morning.json');
  writeJson(log, [readJson(log)]);
  assert.equal(command(root, 'stale_report').changes[0].indexed, 'done');
}

function views(root) {
  const args = ['--out', 'script.md', '--title', 'The kite shop'];
  const { markdown, counts } = repeatBuild(root, 'script_view', args, ['script.md']);
  assert.equal(readText(path.join(root, 'script.md')), markdown);
  assert.equal(command(root, 'script_view', ['--title', 'The kite shop'], 0, false).stdout, markdown);
  for (const text of [
    '# The kite shop', '## At the kite shop', '### A loose string', '## Roof',
    '*(the child takes the string)*', '*(if the kite clears the roof)*', '*(a pause)*',
    '*(the game takes the controls for 1 second: camera)*', 'The child can say:',
    'I have it! (yours)', 'Hold my reel. (plan)', 'Which end?', 'The knotted end.',
    'one of 2 versions', '## Every version', 'Try the red one.', 'See the tail?', '## Counts',
  ]) assert.ok(markdown.includes(text), `Script is missing ${text}`);
  assert.deepEqual([counts.beats, counts.spokenLines, counts.groups, counts.words], [3, 9, 8, 29]);
  assert.ok(Math.abs(counts.estimatedMinutes - (29 / 2 + 2) / 60) < 1e-6);
  for (const [durationArgs, talk, off, noAct] of [
    [[], 7, 5, 4], [['--durations', 'readers/durations.json'], 9, 6, 5],
  ]) {
    const { scenes } = command(root, 'pacing', durationArgs);
    const row = scenes.find(s => s.scene === 'pier');
    assert.deepEqual([row.talkSeconds, row.longestOffSeconds, row.longestTalkNoActSeconds,
      row.replyMoments, row.questions], [talk, off, noAct, 1, 1]);
    assert.equal(scenes.find(s => s.scene === 'roof').talkSeconds, 1.5);
  }
  const text = command(root, 'pacing', [], 0, false).stdout;
  if (!options.off.includes('back-to-back')) assert.match(text, /for the lead/i);
  assert.match(text.trimEnd().split('\n').at(-1), /^pacing/);
}

function readerRound(root) {
  const inputs = ['--items', 'readers/items.json', '--bad', 'readers/bad.json', '--good', 'readers/good.json',
    '--template', 'readers/template.md', '--exclude', 'readers/exclude.json', '--out', 'session'];
  const files = ['session/prompt.md', 'session/key.json'];
  command(root, 'round_build', inputs);
  const defaults = readJson(path.join(root, files[1]));
  assert.deepEqual([defaults.seed, defaults.nBad, defaults.nGood], [1, 5, 5]);
  assert.ok(!defaults.items.some(item => item.id === 'bad.prompt'));
  assert.equal(defaults.items.filter(item => item.role === 'bad').length, 5);
  assert.equal(defaults.items.filter(item => item.role === 'good').length, 5);
  const adjacentControls = defaults.items.filter((item, i, all) =>
    i > 0 && item.role !== 'real' && all[i - 1].role !== 'real').length;
  // Three real lines supply four gaps. Ten controls must touch at six boundaries.
  assert.equal(adjacentControls, 6);
  const args = [...inputs, '--seed', '11', '--n-bad', '2', '--n-good', '1', '--kinds', 'formal'];
  repeatBuild(root, 'round_build', args, files);
  const prompt = readText(path.join(root, files[0]));
  const key = readJson(path.join(root, files[1]));
  assert.deepEqual([key.seed, key.nBad, key.nGood], [11, 2, 1]);
  assert.deepEqual(key.items.filter(i => i.role === 'real').map(i => i.id),
    readJson(path.join(root, 'readers/items.json')).map(i => i.id));
  const sources = ['items', 'bad', 'good'].flatMap(name => readJson(path.join(root, 'readers', name + '.json')));
  let lastHeading = null;
  const headings = prompt.split('\n').filter(line => /^(?:## |L\d+ )/.test(line));
  for (const [i, item] of key.items.entries()) {
    assert.equal(item.n, 'L' + String(i + 1).padStart(3, '0'));
    const source = sources.find(s => s.id === item.id);
    assert.ok(source);
    assert.ok(prompt.includes(`${item.n} [${source.context}] (${item.speaker}): ${item.text}`));
    if (item.role !== 'real' && i > 0) assert.equal(key.items[i - 1].role, 'real');
    if (item.role === 'bad') assert.equal(item.kind, 'formal');
    assert.notEqual(item.id, 'bad.prompt');
    const row = headings.findIndex(line => line.startsWith(item.n + ' '));
    const heading = headings.slice(0, row).findLast(line => line.startsWith('## '));
    if (item.role === 'real') {
      if (source.scene !== 'pier' || heading) assert.equal(heading, '## ' + source.scene);
      lastHeading = heading;
    } else if (lastHeading !== null) {
      assert.equal(heading, lastHeading, 'A control changed the scene heading');
    }
  }
  const flags = key.items.filter(i => i.role === 'bad').map(i => ({ n: i.n, why: 'Too formal for the pier.' }));
  flags.push({ n: key.items.find(i => i.role === 'real').n, why: 'Which end?' });
  writeJson(path.join(root, 'answer.json'), { result: JSON.stringify({ flagged: flags }) });
  const score = repeatBuild(root, 'round_score', ['--key', files[1], '--answer', 'answer.json', '--out', 'score.json'], ['score.json']);
  assert.deepEqual(readJson(path.join(root, 'score.json')), score);
  assert.equal(score.verdict, 'COUNTS');
  assert.equal(score.realFlagged[0].why, 'Which end?');
  assert.equal(score.bad.caught, 2);
  assert.equal(score.good.flagged, 0);
  command(root, 'round_build', [...args, '--hide-speakers']);
  assert.deepEqual(readJson(path.join(root, files[1])), key);
  for (const item of key.items) {
    const { context } = sources.find(s => s.id === item.id);
    assert.ok(readText(path.join(root, files[0])).includes(`${item.n} [${context}]: ${item.text}`));
  }
}

function readerLineup(root) {
  const args = ['--scene', 'readers/scene.json', '--refs', 'readers/refs.json', '--out', 'session', '--seed', '7'];
  const files = ['session/prompt.md', 'session/key.json'];
  repeatBuild(root, 'lineup_build', args, files);
  const prompt = readText(path.join(root, files[0]));
  const key = readJson(path.join(root, files[1]));
  assert.deepEqual(key.order.map(s => s.n), [1, 2, 3]);
  assert.equal(key.control, false);
  assert.equal(key.sceneId, 'shop-reel');
  assert.deepEqual(key.order.map(s => s.id).sort(), ['dock-hat', 'gate-tail', 'shop-reel']);
  assert.match(prompt, /A: Quick, your foot!/);
  assert.match(prompt, /B: On the string\?/);
  assert.doesNotMatch(prompt, /Kite-shop test vignette|Ines:|shop-reel/);
  for (const label of ['Scene 1', 'Scene 2', 'Scene 3', '[A reel unspools by the pier.]',
    'Do you know where any of these scenes come from?', 'Do not start other AI tools or agents',
    'Do not connect to port 9876']) assert.ok(prompt.includes(label), `Missing ${label}`);
  const planted = key.order.find(s => s.role === 'game');
  const ref = key.order.find(s => s.role === 'ref');
  for (const who of ['piper', 'gull']) {
    writeJson(path.join(root, 'session', 'answer-' + who + '.json'), { recognised: [], pick: ref.n, why: 'The hat line.' });
  }
  command(root, 'lineup_build', ['--scene', 'readers/planted.json', '--refs', 'readers/refs.json',
    '--out', 'planted', '--seed', '7', '--control', '--ref-ids', 'dock-hat,gate-tail',
    '--names-map', 'readers/names.json']);
  const controlKey = readJson(path.join(root, 'planted/key.json'));
  assert.equal(controlKey.control, true);
  assert.match(readText(path.join(root, 'planted/prompt.md')), /Keeper: Let us commence/);
  const correct = controlKey.order.find(s => s.role === 'game');
  writeJson(path.join(root, 'planted/answer-piper.json'), { recognised: [], pick: correct.n, why: 'The reel line.' });
  writeText(path.join(root, 'session/answer-gannet.txt'), JSON.stringify({ recognised: [ref.n], pick: planted.n, why: 'I know it.' }));
  const score = repeatBuild(root, 'lineup_score', ['--rounds', 'session', 'planted', '--min-picks', '2', '--out', 'score.json'], ['score.json']);
  assert.deepEqual(readJson(path.join(root, 'score.json')), score);
  assert.equal(score.verdict, 'PASS');
  assert.equal(score.dropped, 1);
  assert.equal(score.controls.share, 1);
}

function main() {
  options = parseArgs({ options: {
    root: { type: 'string' }, config: { type: 'string' }, json: { type: 'boolean' },
    off: { type: 'string', multiple: true, default: [] }, 'prove-it-can-fail': { type: 'boolean' },
  } }).values;
  const fixture = options.root ? path.resolve(options.root, 'tools/story/test/build') : path.join(scripts, 'test/build');
  const cases = readJson(path.join(fixture, 'cases.json'));
  const suite = mkdtempSync(path.join(tmpdir(), 'story-build-'));
  const findings = [];
  let passed = 0;
  let sequence = 0;
  function test(name, exercise) {
    const root = path.join(suite, String(++sequence));
    try {
      cpSync(path.join(fixture, 'clean'), root, { recursive: true });
      exercise(root);
      passed++;
    } catch (error) {
      const message = error.message.replace(/\s*\n\s*/g, ' ');
      findings.push({ file: 'tools/story/test/build', where: name, check: 'selftest-case', level: 'fail', message });
    }
  }
  try {
    test('clean index, scenes and changes', gameBuilds);
    test('clean printable script and pacing', views);
    test('seeded reader round and score', readerRound);
    test('blinded lineup and score', readerLineup);
    for (const entry of cases) {
      const off = options.off.includes(entry.expect.check);
      test(entry.name, root => exerciseCase(root, entry, off));
      if (options['prove-it-can-fail'] && entry.expect.check && !off) {
        test(entry.name + ' with --off ' + entry.expect.check, root => exerciseCase(root, entry, true));
      }
    }
  } finally {
    rmSync(suite, { recursive: true, force: true });
  }
  if (options.json) {
    process.stdout.write(jsonText({ ok: !findings.length, fails: findings.length, warnings: 0, findings, passed }));
  } else {
    for (const f of findings) console.log(`${f.file}:${f.where}  ${f.check}: ${f.message}`);
    console.log(`selftest-build: ${passed} passed, ${findings.length} failed`);
  }
  process.exitCode = findings.length ? 1 : 0;
}

try {
  main();
} catch (error) {
  const message = error.message.replace(/\s*\n\s*/g, ' ');
  const finding = { file: 'selftest-build', where: 'input', check: 'input-error', level: 'fail', message };
  if (process.argv.includes('--json')) {
    process.stdout.write(jsonText({ ok: false, fails: 1, warnings: 0, findings: [finding], passed: 0 }));
  } else {
    console.error('selftest-build:input  input-error: ' + message);
    console.error('selftest-build: 0 passed, 1 failed');
  }
  process.exitCode = 2;
}
