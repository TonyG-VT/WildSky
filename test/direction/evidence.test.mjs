import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    existsSync, linkSync, lstatSync, readFileSync, readdirSync, renameSync, symlinkSync, utimesSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { game } from './fixtures/game.mjs';
import config from '../checks/default-checks.json' with { type: 'json' };

const { fingerprint: defaultFingerprint } = await import(
    join(homedir(), '.claude/skills/build-checks/scripts/defaults/lib.mjs'));

const writer = resolve(import.meta.dirname, '../../tools/direction/evidence.mjs');
const other = '0'.repeat(64);
const old = '2000-01-01T00:00:00.000Z';
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const variants = ['--stand', '--steer', '--stand-proposed', '--steer-proposed'];

// game() uses WILDSKY_TEST_DIR and an isolated game, proof and target.
// Keep its hand-made evidence outside the inputs. It is the independent
// strict control for each plant, never read by the writer.
async function setup() {
    const g = game();
    const { proof, evidence: hand, registry } = g;
    const cwd = join(proof, '../game');
    const runs = join(proof, '../runs');
    const output = join(proof, 'evidence.json');
    renameSync(output, join(proof, '../hand.json'));
    await delay(5); // The seal has millisecond precision.
    const { fingerprint, sourceCommit, standardsVersion } = hand;
    const at = new Date().toISOString();
    g.put('test/checks/default-checks.json', config);
    const defaults = { fingerprint, full: true, ok: true, list: config.list, results: [], at };
    const build = defaultFingerprint(join(cwd, 'dist'));
    const subject = { fingerprint: build, config: { build } };
    hand.motionReader.results = [{ id: 'fixture', kind: 'person', samples: 2 }];
    const files = {
        'defaults.json': defaults,
        'runner.json': structuredClone(hand.runner),
        'findings.json': { fingerprint, standardsVersion, findings: [] },
        'observer/observer-evidence.json': { ...structuredClone(hand.observer), run: runs },
        'observer/report.json': { fingerprint, run: runs, counts: { pairs: 1 }, mismatchCount: 0, mismatches: [] },
        'freshPlay.json': { freshPlay: structuredClone(hand.freshPlay) }
    };
    for (const spec of registry.checks) {
        const { id, live } = spec;
        const { maker, checker, watcher, observation } = hand.checks.find(r => r.id === id);
        files['reviews/' + id + '.json'] = structuredClone({ fingerprint, id, maker, checker, watcher, observation });
        if (!live) {
            const def = config.checks.find(check => check.id === id);
            const details = def.kind === 'look'
                ? { report: { at, check: id, verdict: 'pass', by: 'fixture-b', evidence: ['grade'], subject } }
                : { runs: def.run.map(cmd => ({ cmd, status: 0 })) };
            defaults.results.push({ id, state: 'PASS', ...details });
            continue;
        }
        spec.version = '3.0.0';
        spec.watcher = 'Question for ' + id;
        for (const variant of live === 1 ? [undefined, ...variants] : [undefined]) {
            const capture = { ...variant && { variant }, build: { commit: sourceCommit.slice(0, 8) } };
            const evidence = live === 4 ? structuredClone(hand.motionReader.results) : [{ frame: 3 }];
            const result = { reading: { samples: live }, watcher: spec.watcher, evidence, capture };
            if ([3, 6, 8, 10].includes(live)) {
                capture.gpuLoad = 'fixture load';
                result.captureControl = { visible: true, intervals: 2, under17: 1, under20: 1, settled: true };
            }
            files[join(variant ?? '', id + '.json')] = { id, fingerprint, version: spec.version, status: 'pass', result };
        }
    }
    g.put('checks/registry.json', registry);

    function supply() {
        for (const [key, row] of Object.entries(files)) g.put(join(runs, key), row);
    }
    function run(mode, tool = [writer]) {
        const child = spawnSync(process.execPath, [...tool, mode, runs], {
            cwd, encoding: 'utf8', env: { ...process.env, WILDSKY_PROOF: proof }
        });
        assert.ifError(child.error);
        assert.equal(child.signal, null);
        return { code: child.status, log: child.stdout + child.stderr };
    }
    function copy() {
        g.approval.evidenceSha256 = digest(output);
        g.record('approval.json', g.approval);
        return g.release('copy', g.target);
    }
    return { ...g, hand, runs, output, files, supply, run, copy };
}

function snapshot(dir) {
    return readdirSync(dir, { recursive: true }).sort().map(name => {
        const file = join(dir, name);
        const stat = lstatSync(file);
        return [name, stat.mtimeMs, stat.isFile() && digest(file)];
    });
}

function refusal(g, message, tool) {
    const before = snapshot(join(g.proof, '..'));
    const result = g.run('write', tool);
    assert.equal(existsSync(g.output), false, 'created evidence on refusal');
    assert.deepEqual(snapshot(join(g.proof, '..')), before);
    assert.equal(result.code, 2, result.log);
    assert.match(result.log, message);
    return result.log;
}

function failLibraryCopies(g) {
    const defaults = g.files['defaults.json'];
    const row = defaults.results.find(result => result.id === 'library-copies');
    row.state = 'FAIL';
    row.runs = [{ cmd: row.runs[0].cmd, status: 1 }];
    defaults.ok = false;
    g.files['findings.json'].findings.push({
        id: 'library-copies', severity: 'must fix', status: 'resolved', resolution: 'the short list is the one this build ships'
    });
}

test('a graded waived fail can be written, and a fail with no waiver that counts cannot', async () => {
    const waived = await setup();
    failLibraryCopies(waived);
    waived.record('waivers.json', [{
        check: 'library-copies', fails: 'the copy list is short', why: 'this build may ship the short list',
        by: 'Game Director', at: '18 Dec, about 5:15 AM', fingerprint: waived.seal.site.fingerprint
    }]);
    waived.supply();
    const wrote = waived.run('write');
    assert.equal(wrote.code, 0, wrote.log);
    assert.equal(waived.load('evidence.json').checks.find(row => row.id === 'library-copies').status, 'fail');

    const bare = await setup();
    failLibraryCopies(bare);
    bare.supply();
    refusal(bare, /strict audit: check library-copies failed/);

    const otherBuild = await setup();
    failLibraryCopies(otherBuild);
    otherBuild.record('waivers.json', [{
        check: 'library-copies', fails: 'the copy list is short', why: 'this build may ship the short list',
        by: 'Game Director', at: '18 Dec, about 5:15 AM', fingerprint: 'a'.repeat(64)
    }]);
    otherBuild.supply();
    refusal(otherBuild, /strict audit: check library-copies failed/);
});

test('list is read-only, write once, then strict copy installs only the sealed site', async t => {
    const g = await setup();
    g.supply();
    const before = snapshot(join(g.proof, '..'));
    const list = g.run('list');
    assert.equal(list.code, 0, list.log);
    assert.match(list.log, /present live-4 motion-reader results/);
    assert.deepEqual(snapshot(join(g.proof, '..')), before);

    const result = g.run('write');
    assert.equal(result.code, 0, result.log);
    const evidence = g.load('evidence.json');
    assert.equal(evidence.checks.length, 26);
    assert.deepEqual(evidence.checks[0].result, g.files['defaults.json'].results[0]);
    assert.deepEqual(evidence.checks[16].result.town.result, g.files['live-1.json'].result);
    assert.deepEqual(evidence.checks[16].result.routes.map(r => r.result.capture.variant), variants);
    assert.deepEqual(evidence.checks[17].result, g.files['live-2.json'].result);
    assert.equal(evidence.checks[17].observation, g.files['reviews/live-2.json'].observation);
    assert.deepEqual(evidence.motionReader, g.hand.motionReader);
    assert.deepEqual(evidence.freshPlay, g.hand.freshPlay);
    assert.deepEqual(evidence.observer, g.files['observer/observer-evidence.json']);
    assert.deepEqual(evidence.runner, g.hand.runner);
    const once = snapshot(g.proof);
    const again = g.run('write');
    assert.equal(again.code, 2, again.log);
    assert.match(again.log, /EEXIST/);
    assert.deepEqual(snapshot(g.proof), once);
    const copy = g.copy();
    assert.equal(copy.code, 0, copy.output);
    t.diagnostic(copy.output.trim() + ' | ' + g.verify(join(g.proof, 'seal.json')));
    assert.equal(g.load('moves.json').length, 1);
    assert.equal(g.used().code, 0);
});

const backdate = file => utimesSync(file, new Date(old), new Date(old));
const plants = [
    ['missing check', /live-10.json/, /live-10 did not run/, ({ files, hand }) => {
        delete files['live-10.json'];
        hand.checks.pop();
    }],
    ['other check fingerprint', /live-2.json.*fingerprint/, /live-2 ran on another fingerprint/, ({ files, hand }) => {
        files['live-2.json'].fingerprint = hand.checks[17].fingerprint = other;
    }],
    ['earlier seal', /different seal time/, /stale evidence/, ({ files, hand }) => {
        files['runner.json'].sealedAt = hand.sealedAt = old;
    }],
    ['maker also checker', /strict audit: check library-copies self-graded/, /library-copies self-graded/, ({ files, hand }) => {
        const review = files['reviews/library-copies.json'];
        review.checker = review.maker;
        hand.checks[0].checker = hand.checks[0].maker;
    }],
    ['no watcher', /missing watcher/, /live-10 watcher self-graded/, ({ files, hand }) => {
        delete files['reviews/live-10.json'].watcher;
        delete hand.checks.at(-1).watcher;
    }],
    ['no observation', /missing observation/, /live-10 needs a watcher/, ({ files, hand }) => {
        delete files['reviews/live-10.json'].observation;
        delete hand.checks.at(-1).observation;
    }],
    ['maker watching', /watcher self-graded/, /live-10 watcher self-graded/, ({ files, hand }) => {
        files['reviews/live-10.json'].watcher.ai = hand.checks.at(-1).watcher.ai = ' FIXTURE-A ';
    }],
    ['no motion tracks', /missing motion-reader results/, /missing motion-reader results/, ({ files, hand }) => {
        files['live-4.json'].result.evidence = hand.motionReader.results = [];
    }],
    ['no pairs', /missing observer pairs/, /missing observer pairs/, ({ files, hand }) => {
        files['observer/observer-evidence.json'].pairs = hand.observer.pairs = [];
    }],
    ['missing capture', /capture.bin/, /capture missing, empty or changed/, g => {
        renameSync(join(g.proof, 'capture.bin'), join(g.proof, '../held.bin'));
    }],
    ['changed capture', /capture missing, empty or changed/, /capture missing, empty or changed/, g => g.record('capture.bin', 'changed')],
    ['other runner fingerprint', /runner.json.*fingerprint/, /runner missing for this sealed fingerprint/, ({ files, hand }) => {
        files['runner.json'].fingerprint = hand.runner.fingerprint = other;
    }],
    ['same job across AIs', /strict audit: check live-10 self-graded/, /live-10 self-graded/, ({ files, hand }) => {
        files['reviews/live-10.json'].checker.job = hand.checks.at(-1).checker.job = 'BUILD';
    }],
    ['other standards', /strict audit: expected standards version v1 in evidence/, /expected standards version/, ({ files, hand }) => {
        files['findings.json'].standardsVersion = hand.standardsVersion = 'another';
    }]
];

for (const [name, writerError, strictError, plant] of plants) {
    test('writer and strict both refuse ' + name, async () => {
        const g = await setup();
        plant(g);
        g.supply();
        refusal(g, writerError);
        g.record('evidence.json', g.hand);
        const strict = g.used('--stage', 'strict');
        assert.equal(strict.code, 1, strict.output);
        assert.match(strict.output, strictError);
    });
}

test('mtime alone is invisible to strict on this base, even on the capture itself', async t => {
    const g = await setup();
    g.supply();
    backdate(join(g.proof, 'capture.bin'));
    refusal(g, /capture.bin.*not newer/);
    g.record('evidence.json', g.hand);
    const strict = g.used('--stage', 'strict');
    t.diagnostic('mtime-only control ' + g.proof + ' | strict exit ' + strict.code + ' ' + strict.output.trim());
    // If strict learns to enforce this, require the refusal to name its actual cause.
    if (strict.code !== 0) assert.match(strict.output, /(?:stale|time|older).*capture|capture.*(?:stale|time|older)/i);
    else assert.match(strict.output, /0 wiring problems/);
});

test('inventory continues across gaps and never creates evidence', async () => {
    const g = await setup();
    delete g.files['reviews/live-5.json'];
    delete g.files['--stand-proposed/live-1.json'];
    delete g.files['findings.json'];
    g.supply();
    const before = snapshot(join(g.proof, '..'));
    const list = g.run('list');
    assert.equal(list.code, 2, list.log);
    for (const name of ['reviews/live-5.json', '--stand-proposed/live-1.json', 'findings.json', 'present runner.json']) {
        assert.ok(list.log.includes(name), list.log);
    }
    assert.deepEqual(snapshot(join(g.proof, '..')), before);
    refusal(g, /--stand-proposed/);
});

const more = [
    ['missing second command on a pass', /library-copies.*command results/, g => {
        g.files['defaults.json'].results[0].runs.pop();
    }],
    ['foreign look inside a matching defaults file', /look judged another build/, g => {
        g.files['defaults.json'].results.find(r => r.report).report.subject.config.build = other;
    }],
    ['duplicate default', /repeated default/, g => {
        const { results } = g.files['defaults.json'];
        results.push(results[0]);
    }],
    ['failed speed run with a struggling empty page', /unsettled under load/, g => {
        const timed = g.files['live-10.json'];
        timed.status = 'fail';
        timed.result.captureControl.settled = false;
    }],
    ['unexpected motion data', /missing motion-reader results/, g => {
        g.files['live-4.json'].result.evidence = [{ frame: 1 }];
    }],
    ['half a pair', /missing observer pairs/, g => {
        delete g.files['observer/observer-evidence.json'].pairs[0].observed;
    }],
    ['another review fingerprint', /reviews\/live-3.json.*fingerprint/, g => {
        g.files['reviews/live-3.json'].fingerprint = other;
    }],
    ['another archive fingerprint', /freshPlay.json.*fingerprint/, g => {
        g.files['freshPlay.json'].freshPlay.fingerprint = other;
    }],
    ['unknown live version', /wrong live check or version/, g => {
        g.files['live-7.json'].version = 'wrong';
    }],
    ['other windmill commit', /captured a different commit/, g => {
        g.files['--steer-proposed/live-1.json'].result.capture.build.commit = '01234567';
    }],
    ['missing runner binding', /strict audit: ferry\/greeting beat Greet has no binding in code/, g => {
        g.files['runner.json'].sheets[0].bindings.pop();
    }],
    ['old default run in new file', /invalid run time/, g => { g.files['defaults.json'].at = old; }],
    ['unsealed rough runner', /runner.json.*fingerprint/, g => {
        delete g.files['runner.json'].fingerprint;
    }],
    ['unsealed defaults', /defaults.json.*fingerprint/, g => {
        delete g.files['defaults.json'].fingerprint;
    }],
    ['copied watcher prompt', /watcher prompt/, g => {
        g.files['reviews/live-2.json'].observation = g.files['live-2.json'].result.watcher;
    }],
    ['observer mismatch', /observer mismatches/, g => {
        g.files['observer/report.json'].mismatchCount++;
    }],
    ['unsettled', /live-3.json.*unsettled/, g => {
        g.files['live-3.json'].status = 'unsettled';
    }],
    ['missing default', /library-copies.*did not run/, g => { g.files['defaults.json'].results.shift(); }],
    ['no findings list', /missing findings list/, g => { delete g.files['findings.json'].findings; }],
    ['changed site', /dist does not match/, g => g.put('dist/index.html', '<p>changed</p>')]
];
for (const [name, why, plant] of more) test('writer refuses ' + name, async () => {
    const g = await setup();
    plant(g);
    g.supply();
    refusal(g, why);
});

test('writer refuses an old review even when the contents match', async () => {
    const g = await setup();
    g.supply();
    backdate(join(g.runs, 'reviews/live-2.json'));
    refusal(g, /reviews\/live-2.json.*not newer/);
});

test('keeps failed checks, every windmill route and open findings so release refuses the move', async () => {
    const g = await setup();
    const first = g.files['defaults.json'].results[0];
    first.runs.at(-1).status = 1;
    first.state = 'FAIL';
    g.files['defaults.json'].ok = false;
    g.files['--steer/live-1.json'].status = 'fail';
    g.files['findings.json'].findings.push({ id: 'fixture', severity: 'confuses', status: 'open' });
    g.supply();
    const list = g.run('list');
    assert.equal(list.code, 0, list.log);
    assert.match(list.log, /Failed checks or open findings: library-copies, live-1, fixture/);
    const log = refusal(g, /check library-copies failed/);
    assert.match(log, /check live-1 failed/);

    // A completed failure also blocks the strict CLI. Exercise the release
    // handler independently with the same failed runs in hand-made evidence.
    Object.assign(g.hand.checks[0], { status: 'fail', result: first });
    const routes = variants.map(v => g.files[v + '/live-1.json']);
    assert.deepEqual(routes.map(r => r.status), ['pass', 'fail', 'pass', 'pass']);
    Object.assign(g.hand.checks[16], { status: 'fail', result: { town: g.files['live-1.json'], routes } });
    g.hand.findings = g.files['findings.json'].findings;
    g.record('evidence.json', g.hand);
    const strict = g.used('--stage', 'strict');
    assert.equal(strict.code, 1, strict.output);
    assert.match(strict.output, /check live-1 failed/);
    const copy = g.copy();
    assert.equal(copy.code, 1, copy.output);
    assert.match(copy.output, /live-1 failed/);
    assert.match(copy.output, /library-copies failed/);
    assert.match(copy.output, /confuses: fixture/);
    g.verify();
});

test('negative control catches a stand-in that always writes, even if it exits 2', async () => {
    const g = await setup();
    delete g.files['live-10.json'];
    g.supply();
    const alwaysWrites = ['-e', [
        "require('node:fs').writeFileSync(process.env.WILDSKY_PROOF + '/evidence.json', '{}')",
        "console.error('missing live-10.json')",
        'process.exitCode = 2'
    ].join('\n')];
    assert.throws(() => refusal(g, /live-10.json/, alwaysWrites), /created evidence on refusal/);
    assert.ok(existsSync(g.output));
});

// Blind checks. Change only the named input, then compare the entire
// game, proof, release records, target and run tree across the refused write.
const future = '2099-01-01T00:00:00.000Z';
const futureFile = path => utimesSync(path, new Date(future), new Date(future));
const badWrapper = { fingerprint: other, sourceCommit: other.slice(0, 40), sealedAt: old, at: future };
const faults = [
    ['F01 empty live result', /empty live result/, g => { g.files['live-2.json'].result = {}; }],
    ['F02 missing default commands', /command results/, g => { delete g.files['defaults.json'].results[0].runs; }],
    ['F03 same AI with case and space changes', /self-graded/, g => {
        const people = g.files['reviews/library-copies.json'];
        people.maker.ai = 'Claude Opus 5.5';
        people.checker.ai = '  claude   opus  5.5 ';
    }],
    ['F04 job-only watcher', /missing or invalid/, g => { delete g.files['reviews/live-5.json'].watcher.ai; }],
    ['F05 future default time', /invalid run time/, g => { g.files['defaults.json'].at = future; }],
    ['F06 future look time', /invalid run time/, g => {
        g.files['defaults.json'].results.find(row => row.report).report.at = future;
    }],
    ['F08 future capture mtime', /capture.bin.*future/, g => futureFile(join(g.proof, 'capture.bin'))],
    ['F09 same-size changed capture', /capture.*changed/, g => {
        const path = join(g.proof, 'capture.bin');
        g.record('capture.bin', 'x'.repeat(lstatSync(path).size));
    }],
    ['F10 symlink to matching capture', /without links|symlink/, g => {
        const path = join(g.proof, 'capture.bin');
        renameSync(path, path + '.saved');
        symlinkSync(path + '.saved', path);
    }],
    ['F11 duplicated live-2', /expected 16 defaults|repeats live-2/, g => {
        g.registry.checks.push(g.registry.checks.find(row => row.id === 'live-2'));
        g.put('checks/registry.json', g.registry);
    }],
    ['F13 no live-2 capture', /live-2.json.*capture/, g => { delete g.files['live-2.json'].result.capture; }],
    ['F14 unknown runner sheet', /runner loaded ghost\/fake without a beat sheet/, g => {
        g.files['runner.json'].sheets.push({ part: 'ghost', visit: 'fake', bindings: ['GhostBeat'] });
    }],
    ['F15 extra binding', /binding GhostBeat has no sheet beat/, g => {
        g.files['runner.json'].sheets[0].bindings.push('GhostBeat');
    }],
    ['F16 unknown beat.enter', /fired GhostBeat but no sheet has that beat/, g => {
        const { events } = g.files['runner.json'];
        events.push({ ...events[0], beat: 'GhostBeat' });
    }],
    ['F17 unrecorded caption', /caption unrecorded\.9\.99 has no recording ID/, g => {
        g.files['runner.json'].captions.push('unrecorded.9.99');
    }],
    ['F18 mismatched outer freshPlay fields', /freshPlay.json.*fingerprint/, g => {
        Object.assign(g.files['freshPlay.json'], badWrapper);
    }],
    ['F19 Cyrillic checker name', /invalid name|invalid AI/, g => {
        g.files['reviews/library-copies.json'].checker.ai = 'fixture-\u0430';
    }],
    ['F21 missing timed load', /missing load/, g => { g.files['live-10.json'].result.capture.gpuLoad = null; }],
    ['F22 resolution without proof', /missing resolution/, g => {
        g.files['findings.json'].findings.push({ id: 'f-1', severity: 'confuses', status: 'resolved' });
    }],
    ['F23 dock fingerprint mismatch', /dock on another fingerprint/, g => {
        g.files['live-10.json'].result.reading.dock = { fingerprint: other };
    }],
    ['F28 passing timed check with a hidden empty page', /live-10.json.*empty-page/, g => {
        g.files['live-10.json'].result.captureControl = {
            visible: false, intervals: 2, under17: null, under20: null, settled: false
        };
    }],
    ['F29 look report newer than its defaults file', /where-to-go-next.*newer than defaults/, g => {
        const defaults = g.files['defaults.json'];
        const earlier = new Date(Date.parse(defaults.at) - 1).toISOString();
        assert.ok(Date.parse(earlier) > Date.parse(g.seal.sealedAt));
        defaults.at = earlier;
        for (const r of defaults.results) if (r.report && r.id !== 'where-to-go-next') r.report.at = earlier;
    }],
    ['F30 zero mismatch count conceals a mismatch', /observer mismatches/, g => {
        g.files['observer/report.json'].mismatches.push({ kind: 'missing', who: 'the boy', frames: 3 });
    }],
    ['F33 proof ledger as the capture with matching digest', /reserved proof file/, g => {
        const file = 'moves.json';
        const ledger = join(g.proof, file);
        utimesSync(ledger, new Date(), new Date());
        g.files['freshPlay.json'].freshPlay.capture = { file, sha256: digest(ledger) };
    }],
    ['F38 invented script commands reporting success', /library-copies.*registered command/, g => {
        g.files['defaults.json'].results[0].runs = [{ cmd: 'true', status: 0 }, { cmd: 'true', status: 0 }];
    }]
];
for (const [name, why, plant] of faults) test(name, async () => {
    const g = await setup();
    plant(g);
    g.supply();
    refusal(g, why);
});

test('F39 list reports an open play blocker but write leaves proof untouched', async () => {
    const g = await setup();
    g.files['findings.json'].findings.push({ id: 'open-blocker', severity: 'blocks play', status: 'open' });
    g.supply();
    const list = g.run('list');
    assert.equal(list.code, 0, list.log);
    assert.match(list.log, /open-blocker/);
    refusal(g, /blocks play: open-blocker/);
});

for (const file of ['seal.json', 'evidence.json', 'moves.pending', 'gate.json',
    'approval.json', 'site.json', 'runner.json', 'MOVES.JSON']) {
    test('reserves ' + file + ' before looking up a capture', async () => {
        const g = await setup();
        g.files['freshPlay.json'].freshPlay.capture.file = file;
        g.supply();
        refusal(g, /reserved proof file/);
    });
}

for (const [live, invalid] of [
    [3, { visible: false }], [6, { intervals: 0.5 }], [8, { intervals: '2' }],
    [10, { under17: null }], [10, { under20: null }], [10, { under20: 0.5 }],
    [10, { times: [0, 16, 16] }]
]) test('rejects invalid live-' + live + ' control ' + JSON.stringify(invalid), async () => {
    const g = await setup();
    Object.assign(g.files['live-' + live + '.json'].result.captureControl, invalid);
    g.supply();
    refusal(g, /empty-page/);
});

test('a pass counts with a visible but slow control and a resolved blocker', async () => {
    const g = await setup();
    Object.assign(g.files['live-10.json'].result.captureControl,
        { times: [0, 16, 41], under17: 0.5, under20: 0.5, settled: false });
    const { findings } = g.files['findings.json'];
    findings.push({ id: 'fixed', severity: 'blocks play', status: 'resolved', resolution: 'replay' });
    g.supply();
    const write = g.run('write');
    assert.equal(write.code, 0, write.log);
    assert.deepEqual(g.load('evidence.json').findings, findings);
});

test('observer must include the mismatch list even when the count is zero', async () => {
    const g = await setup();
    delete g.files['observer/report.json'].mismatches;
    g.supply();
    refusal(g, /observer mismatches/);
});

test('commands from another registered check cannot replace the second run', async () => {
    const g = await setup();
    const { results } = g.files['defaults.json'];
    const judge = id => results.find(r => r.id === id).runs[1];
    judge('camera-hides-action').cmd = judge('scripted-walk-misses').cmd;
    g.supply();
    refusal(g, /camera-hides-action.*registered command/);
});

test('accept expanded default commands from a quoted workspace and refuse chaining', async () => {
    const g = await setup();
    const defaults = g.files['defaults.json'];
    defaults.game = "/work/demo's copy";
    const root = join(homedir(), 'Code/nerdy-games/library');
    const library = process.env.NEW_GAME_LIBRARY_CMD || join(homedir(), '.local/bin/library');
    const skills = process.env.NEW_GAME_SKILLS_DIR || join(homedir(), '.claude/skills');
    for (const row of defaults.results) {
        const suffix = row.id === 'library-copies' ? '' : '/test';
        for (const run of row.runs ?? []) {
            run.cmd = run.cmd.replace('{library}', library + ' --root ' + root).replace('{library_root}', root)
                .replace('{skills}', skills).replace('{game}', "'/work/demo'\\''s copy" + suffix + "'");
        }
    }
    const run = defaults.results[0].runs[1];
    const original = run.cmd;
    for (const chain of ['; true', ' && true', ' || true', ' | true', '\ntrue', '$(true)']) {
        run.cmd = original + chain;
        g.supply();
        refusal(g, /library-copies.*shell chaining/);
    }
    run.cmd = original;
    g.supply();
    const write = g.run('write');
    assert.equal(write.code, 0, write.log);
    assert.deepEqual(g.load('evidence.json').checks[0].result.runs, defaults.results[0].runs);
});

for (const [name, file, why, change] of [
    ['F07 future input mtime', 'live-2.json', /live-2.json.*future/, futureFile],
    ['F20 hard-linked input', 'live-2.json', /without links/, path => linkSync(path, path + '.linked')]
]) test(name, async () => {
    const g = await setup();
    g.supply();
    change(join(g.runs, file));
    refusal(g, why);
});

test('F12 preserve preexisting evidence byte for byte', async () => {
    const g = await setup();
    g.supply();
    g.record('evidence.json', '{"preexisting":true}\n');
    const before = snapshot(join(g.proof, '..'));
    const result = g.run('write');
    assert.equal(result.code, 2, result.log);
    assert.match(result.log, /EEXIST/);
    assert.deepEqual(snapshot(join(g.proof, '..')), before);
});

test('rejects a future seal file even with valid JSON dates', async () => {
    const g = await setup();
    g.supply();
    futureFile(join(g.proof, 'seal.json'));
    refusal(g, /seal.json.*future/);
});

test('requires the registered plain town hill in addition to all four windmill routes', async () => {
    const g = await setup();
    delete g.files['live-1.json'];
    g.supply();
    refusal(g, /missing or invalid live-1.json/);
});

test('a failed town hill alone blocks the live-1 verdict', async () => {
    const g = await setup();
    g.files['live-1.json'].status = 'fail';
    g.supply();
    refusal(g, /check live-1 failed/);
});

// F13 covers live-2. Include timed and untimed runs and a route variant.
for (const file of ['--stand/live-1.json', ...[1, 3, 4, 5, 6, 7, 8, 9, 10].map(n => 'live-' + n + '.json')]) {
    test('requires the capture on ' + file, async () => {
        const g = await setup();
        delete g.files[file].result.capture;
        g.supply();
        refusal(g, /missing live capture/);
    });
}

for (const [key, why] of [
    ['fingerprint', /different sealed fingerprint/], ['sourceCommit', /different source commit/],
    ['sealedAt', /different seal time/], ['at', /invalid run time/]
]) test('checks outer freshPlay field ' + key + ' independently', async () => {
    const g = await setup();
    g.files['freshPlay.json'][key] = badWrapper[key];
    g.supply();
    refusal(g, why);
});

test('matching metadata on both freshPlay layers is accepted', async () => {
    const g = await setup();
    const { fingerprint, sourceCommit, sealedAt } = g.hand;
    const fields = { fingerprint, sourceCommit, sealedAt, at: g.files['defaults.json'].at };
    const wrapper = g.files['freshPlay.json'];
    Object.assign(wrapper, fields);
    Object.assign(wrapper.freshPlay, fields);
    g.supply();
    const result = g.run('write');
    assert.equal(result.code, 0, result.log);
    assert.deepEqual(g.load('evidence.json').freshPlay, wrapper.freshPlay);
    assert.equal(g.used('--stage', 'strict').code, 0);
});

test('strict checks shared beats even when every visit has its own bindings', async () => {
    const g = await setup();
    g.put('content/story/beats/ferry.json', {
        part: 'ferry', visits: [g.sheet], beats: [{ id: 'SharedBeat' }]
    });
    g.supply();
    refusal(g, /ferry.json beat SharedBeat has no binding in code/);
});

test('strict sees on-disk sheets outside the run list', async () => {
    const g = await setup();
    g.put('content/story/beats/extra.json', { ...g.sheet, part: 'extra' });
    g.supply();
    refusal(g, /runner did not load content\/story\/beats\/extra.json/);
});

test('strict checks the real earlier site against its recorded absolute path', async () => {
    const g = await setup();
    g.put(join(g.target, 'index.html'), 'changed outside release');
    g.supply();
    refusal(g, /target missing from moves.json or changed without a release/);
});

test('strict sees unfinished moves in the proof', async () => {
    const g = await setup();
    g.record('moves.pending', []);
    g.supply();
    refusal(g, /unfinished release in moves.pending/);
});
