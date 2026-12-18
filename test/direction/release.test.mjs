import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { linkSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { game } from './fixtures/game.mjs';

const other = '0'.repeat(64);
// verify already asserts that every file matches. Ignore stderr from Node
// (NO_COLOR with FORCE_COLOR adds a warning containing a different pid each time).
const verifiedSite = (g, file) => g.verify(file).split('\n', 1)[0];

const plants = [
    ['different build fingerprint', 2, /stale evidence/, g => g.evidence.fingerprint = other],
    ['one changed site byte', 2, /dist does not match/, g => g.put('dist/assets/site.js', 'void 1;')],
    ['one check against other bytes', 2, /library-copies ran on another fingerprint/, g => g.evidence.checks[0].fingerprint = other],
    ['motion reading against other bytes', 2, /motionReader missing/, g => g.evidence.motionReader.fingerprint = other],
    ['changed fresh-play file', 2, /capture missing, empty or changed/, g => g.record('capture.bin', 'changed')],
    ['unfinished earlier release', 2, /unfinished release/, g => g.record('moves.pending', [])],
    ['stale seal', 2, /stale evidence/, g => g.evidence.sealedAt = '2000-01-01T00:00:00Z'],
    ['different source', 2, /stale evidence/, g => g.evidence.sourceCommit = other.slice(0, 40)],
    ['skipped check', 2, /library-copies skipped/, g => g.evidence.checks[0].status = 'skipped'],
    ['empty reading', 2, /library-copies returned nothing/, g => g.evidence.checks[0].result = { samples: [] }],
    ['same AI under another job', 2, /library-copies self-graded/, g => {
        g.evidence.checks[0].checker.ai = g.evidence.checks[0].maker.ai;
    }],
    ...[
        ['Cyrillic a', 'fixture-\u0430'],
        ['Greek omicron', 'fixt\u03bfre-a'],
        ['fullwidth letters', 'ｆｉｘｔｕｒｅ－ａ'],
        ['trailing NUL', 'fixture-a\u0000'],
        ['trailing DEL', 'fixture-a\u007f'],
        ['trailing newline', 'fixture-b\n'],
        ['underscore', 'fixture_b']
    ].map(([name, ai]) => ['checker AI with ' + name, 2, /library-copies.*invalid name/, g => {
        g.evidence.checks[0].checker.ai = ai;
    }]),
    ['maker with a control character', 2, /library-copies.*invalid name/, g => {
        g.evidence.checks[0].maker.ai = 'fixture-a\t';
    }],
    ['watcher with a foreign letter', 2, /live-10.*invalid name/, g => {
        g.evidence.checks.at(-1).watcher.ai = 'fixture-\u0441';
    }],
    ['same AI with ASCII case and spacing changes', 2, /library-copies self-graded/, g => {
        g.evidence.checks[0].maker.ai = 'Fixture-A 2.0';
        g.evidence.checks[0].checker.ai = '  FIXTURE-a   2.0 ';
    }],
    ...[
        ['zero-width space', 'fixture-a', 'fixture-a\u200b'],
        ['combining accent', 'fixture-e\u0301', 'fixture-é'],
        ['invisible separator in accent', 'fixture-e\u2060\u0301', 'fixture-é'],
        ['compatibility and spacing', 'Ｆixture  A', ' fixture\t\u00a0a '],
        ['case folding', 'Straße', 'STRASSE'],
        ['format and variation selector', 'fixture-a', 'fix\u202Eture-a\uFE0F']
    ].map(([name, maker, checker]) => ['same AI with ' + name, 2, /library-copies self-graded/, g => {
        g.evidence.checks[0].maker.ai = maker;
        g.evidence.checks[0].checker.ai = checker;
    }]),
    ['same job with an invisible character', 2, /library-copies self-graded/, g => {
        g.evidence.checks[0].checker.job = 'bu\u200dild';
    }],
    ['watcher with a compatibility spelling', 2, /live-10 watcher self-graded/, g => {
        g.evidence.checks.at(-1).watcher.ai = 'ﬁxture-a';
    }],
    ['invisible checker identity', 2, /missing maker or checker/, g => {
        g.evidence.checks[0].checker.ai = '\u200b\u2060';
    }],
    ['same job under another AI', 2, /library-copies self-graded/, g => {
        g.evidence.checks[0].checker.job = g.evidence.checks[0].maker.job;
    }],
    ['maker watches own work', 2, /live-10 watcher self-graded/, g => {
        g.evidence.checks.at(-1).watcher = g.evidence.checks.at(-1).maker;
    }],
    ['partial results', 2, /live-10 did not run/, g => g.evidence.checks.pop()],
    ['observer has half a pair', 2, /missing observer pairs/, g => delete g.evidence.observer.pairs[0].game],
    ['incomplete watch', 2, /live-10 needs a watcher/, g => delete g.evidence.checks.at(-1).observation],
    ['missing findings', 2, /missing findings/, g => delete g.evidence.findings],
    ['unknown seal version', 2, /unknown seal version/, g => g.record('seal.json', { ...g.seal, version: 42 })],
    ['unknown approval version', 2, /unknown approval version/, g => g.approval.version = 42],
    ['unknown evidence version', 2, /unknown version/, g => g.evidence.version = 42],
    ['unknown standards version', 2, /expected standards version v1/, g => g.evidence.standardsVersion = 'other'],
    ['unknown registry version', 2, /registry.json needs version/, g => {
        g.put('checks/registry.json', { ...g.registry, version: 42 });
    }],
    ['director go without permission to move', 2, /unapproved move/, g => g.approval.decision = 'go'],
    ['approval before the full gate', 2, /unapproved move/, g => g.approval.approvedAt = '2000-01-01T00:00:00Z'],
    ['unapproved move', 2, /unapproved move/, g => g.approval.decision = 'hold'],
    ['approval for another folder', 2, /unapproved move/, g => g.approval.target += '-elsewhere'],
    ['approval for another move', 2, /unapproved move/, g => g.approval.move = 'join'],
    ['fresh evidence for the wrong commit', 2, /stale source commit/, g => {
        g.evidence.sourceCommit = other.slice(0, 40);
        g.record('seal.json', { ...g.seal, sourceCommit: g.evidence.sourceCommit });
    }],
    ['stale gate', 2, /stale full gate/, g => g.gate.at = '2000-01-01T00:00:00Z'],
    ['quick gate', 2, /partial or stale full gate/, g => g.gate.quick = true],
    ['partial gate', 2, /partial gate results/, g => g.gate.results.pop()],
    ['skipped step', 2, /skipped or incomplete/, g => g.gate.results.at(-1).status = 'skipped'],
    ['failed gate', 1, /gate step browser failed/, g => {
        g.gate.results.at(-1).status = 'FAILED';
        g.gate.verdict = 'gate: FAILED';
    }],
    ['failed check', 1, /library-copies failed/, g => g.evidence.checks[0].status = 'fail'],
    ...['confuses', 'blocks play', 'must-fix', 'noticeable rough spot'].map(severity =>
        ['unresolved ' + severity, 1, new RegExp(severity + ': finding-1'), g => {
            g.evidence.findings.push({ id: 'finding-1', status: 'open', severity });
        }]),
    ['resolution without proof', 2, /missing resolution evidence/, g => {
        g.evidence.findings.push({ id: 'finding-1', status: 'resolved', severity: 'confuses' });
    }],
    ['evidence edited after approval', 2, /changed since approval/, null, g => {
        g.evidence.checks[0].result.samples++;
        g.record('evidence.json', g.evidence);
    }]
];

for (const [name, code, message, plant, afterApproval] of plants) {
    test('refuses ' + name, t => {
        const g = game();
        plant?.(g);
        g.save();
        afterApproval?.(g);
        const before = verifiedSite(g);
        const result = g.release('copy', g.target);
        const after = verifiedSite(g);
        t.diagnostic(`${g.target} before ${before} | exit ${result.code} ${result.output.trim()} | after ${after}`);
        assert.equal(after, before);
        assert.deepEqual(g.load('moves.json'), []);
        assert.equal(result.code, code, result.output);
        assert.match(result.output, message);
    });
}

test('a waived fail is printed and recorded on the receipt', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.evidence.findings = [{ id: 'library-copies', severity: 'must fix', status: 'resolved', resolution: 'noted' }];
    g.save();
    g.record('waivers.json', [{
        check: 'library-copies', fails: 'the copy list is short', why: 'this build may ship the short list',
        by: 'Game Director', at: '18 Dec, about 5:15 AM', fingerprint: g.seal.site.fingerprint
    }]);
    const result = g.release('copy', g.target);
    assert.equal(result.code, 0, result.output);
    const line = 'waived: check library-copies failed: the copy list is short. Why: this build may ship the short list (Game Director, 18 Dec, about 5:15 AM)';
    assert.match(result.output, /release: waived: check library-copies failed: the copy list is short\. Why: this build may ship the short list \(Game Director, 18 Dec, about 5:15 AM\)/);
    const receipt = g.load('receipts/' + g.load('moves.json')[0].id + '.json');
    assert.deepEqual(receipt.waivers, [line]);
});

test('a linked site cannot be adopted while sealing', () => {
    const g = game();
    symlinkSync(g.target, join(g.proof, '../hand-link'));
    const result = g.release('seal');
    assert.equal(result.code, 2, result.output);
    assert.match(result.output, /unexpected symlink.*hand-link/);
});

for (const move of ['copy', 'join', 'batch']) {
    test('approved ' + move + ' installs only sealed files and records the proof', t => {
        const g = game(move);
        const before = verifiedSite(g);
        const result = g.release(move, g.target);
        assert.equal(result.code, 0, result.output);
        const after = verifiedSite(g, join(g.proof, 'seal.json'));
        assert.notEqual(before, after);
        t.diagnostic(`${result.output.trim()} | ${after}`);
        const moves = g.load('moves.json');
        assert.equal(moves.length, 1);
        const path = 'receipts/' + moves[0].id + '.json';
        const receipt = g.load(path);
        assert.equal(receipt.move, move);
        assert.equal(receipt.target, g.target);
        assert.equal(receipt.sourceCommit, g.seal.sourceCommit);
        assert.equal(receipt.fingerprint, g.seal.site.fingerprint);
        assert.deepEqual(receipt.approval, g.approval);
        assert.deepEqual(receipt.checks, g.evidence.checks);
        assert.deepEqual(receipt.gate, g.gate.results);
        const audit = g.used();
        assert.equal(audit.code, 0, audit.output);
    });
}

test('a receipt changed after publication no longer accounts for the move', () => {
    const g = game();
    assert.equal(g.release('copy', g.target).code, 0);
    const path = 'receipts/' + g.load('moves.json')[0].id + '.json';
    const receipt = g.load(path);
    receipt.checks.pop();
    g.record(path, receipt);
    const tampered = g.used();
    assert.equal(tampered.code, 1);
    assert.match(tampered.output, /missing a matching release receipt/);
});

function editReceiptAndLedger(g) {
    const moves = g.load('moves.json');
    const path = 'receipts/' + moves[0].id + '.json';
    const receipt = g.load(path);
    receipt.checks.pop();
    g.record(path, receipt);
    moves[0].receiptSha256 = createHash('sha256').update(readFileSync(join(g.proof, path))).digest('hex');
    g.record('moves.json', moves);
    return moves;
}

test('editing the receipt and its moves.json hash together blocks audit and another copy', t => {
    const g = game();
    assert.equal(g.release('copy', g.target).code, 0);
    const seal = join(g.proof, 'seal.json');
    const before = verifiedSite(g, seal);
    const moves = editReceiptAndLedger(g);
    const audit = g.used();
    const again = g.release('copy', g.target);
    const after = verifiedSite(g, seal);
    t.diagnostic([g.proof, before, audit.output, again.output, after].join(' | '));
    assert.equal(audit.code, 1, audit.output);
    assert.match(audit.output, /missing a matching release receipt/);
    assert.equal(again.code, 2, again.output);
    assert.match(again.output, /missing a matching release receipt/);
    assert.deepEqual(g.load('moves.json'), moves);
    assert.equal(after, before);
});

test('a receipt hash rewritten through a hard link in proof blocks audit and another copy', t => {
    const g = game();
    assert.equal(g.release('copy', g.target).code, 0);
    const seal = join(g.proof, 'seal.json');
    const before = verifiedSite(g, seal);
    const moves = editReceiptAndLedger(g);
    const outside = join(g.proof + '.releases', moves[0].id + '.sha256');
    linkSync(outside, join(g.proof, 'reachable.sha256'));
    g.record('reachable.sha256', moves[0].receiptSha256);
    assert.equal(readFileSync(outside, 'utf8'), moves[0].receiptSha256);
    const audit = g.used();
    const again = g.release('copy', g.target);
    t.diagnostic([g.proof, audit.output, again.output].join(' | '));
    assert.equal(audit.code, 1, audit.output);
    assert.match(audit.output, /hard link.*\.sha256/);
    assert.equal(again.code, 2, again.output);
    assert.match(again.output, /hard link.*\.sha256/);
    assert.deepEqual(g.load('moves.json'), moves);
    assert.equal(verifiedSite(g, seal), before);
});
