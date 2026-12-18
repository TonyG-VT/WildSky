import assert from 'node:assert/strict';
import { cpSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { game as fixture } from './fixtures/game.mjs';
import { gates, pendingCeiling } from '../../tools/direction/used.mjs';

// The kept check wants the whole time on the quote's own line. So every game here gets a words file laid out
// like the owner's real log (fixtures/owner-words.md), with the date and clock time on each quote line.
const ownerWords = readFileSync(new URL('./fixtures/owner-words.md', import.meta.url), 'utf8');
function game() {
    const g = fixture();
    g.put('fixture-words.md', ownerWords);
    return g;
}

test('new sections block immediately and only the first-stretch marker rule waits for rough', () => {
    for (const stage of ['groundwork', 'rough', 'strict']) {
        assert.equal(gates(stage, 'unknown'), true);
        assert.equal(gates(stage, 'markers'), true);
        assert.equal(gates(stage, 'firstStretchMarkers'), stage !== 'groundwork');
    }
    assert.throws(() => gates('unknown', 'story'), /unknown used stage/);
});

test('runner record immediately precedes the last quick step, used at rough', () => {
    const { steps } = JSON.parse(readFileSync(new URL('../../gate.json', import.meta.url)));
    assert.deepEqual(steps[steps.findIndex(s => s.name === 'used') - 1], {
        name: 'runner', run: [['node', '--experimental-strip-types', 'tools/direction/runner-record.mjs']]
    });
    assert.deepEqual(steps.filter(s => !s.full).at(-1), {
        name: 'used', run: [['node', 'tools/direction/used.mjs', '--stage', 'rough']]
    });
    assert.equal(steps.filter(s => s.name === 'used').length, 1);
});

test('rough checks its own runner walk, and strict uses only the sealed one', () => {
    const g = game();
    const other = structuredClone(g.evidence.runner);
    other.events.push({ kind: 'beat.enter', part: 'ferry', visit: 'greeting', beat: 'Unbound' });
    g.record('runner.json', other);
    const rough = g.used('--stage', 'rough');
    assert.equal(rough.code, 1, rough.output);
    assert.match(rough.output, /fired Unbound but no sheet has that beat/);
    const strict = g.used();
    assert.equal(strict.code, 0, strict.output);
});

test('rough needs the actual measured temporary take with the right words, strict still needs a bank ID', () => {
    const g = game();
    const data = path => JSON.parse(readFileSync(new URL('../../content/' + path, import.meta.url)));
    const id = '1.33-b';
    const scene = data('story/beats/ferry.json').visits.find(v => v.visit === 'islands');
    g.sheet.lines[id] = Object.values(scene.lines).find(line => line.caption === id);
    g.put('content/story/beats/ferry.json', g.sheet);
    const markers = data('voice/temporary/markers.json')[id];
    const onset = data('story/voice-onsets.json')[id];
    g.put('content/voice/temporary/markers.json', { [id]: markers });
    g.put('content/story/voice-onsets.json', { [id]: onset });
    g.evidence.runner.captions.push(id);
    g.save();
    const rough = () => g.used('--stage', 'rough');
    const missing = /caption 1\.33-b has no recording ID/;
    assert.match(rough().output, missing);
    const path = 'content/voice/temporary/1.33-b.ogg';
    cpSync(new URL('../../' + path, import.meta.url), join(g.proof, '../game', path));
    const checked = rough();
    assert.equal(checked.code, 0, checked.output);
    assert.match(g.used().output, missing);
    g.put('content/story/voice-onsets.json', { [id]: { ...onset, sample: -1 } });
    assert.match(rough().output, missing);
    g.put('content/story/voice-onsets.json', { [id]: onset });
    g.put('content/voice/temporary/markers.json', { [id]: { ...markers, text: markers.text.slice(1) } });
    assert.match(rough().output, missing);
});

test('read-only labels need their sheet declaration and cannot appear as spoken captions', () => {
    const g = game();
    const caption = 'screen.loading';
    g.sheet.lines[caption] = { caption, file: 'no recording: read on screen only (screen.loading)' };
    g.put('content/story/beats/ferry.json', g.sheet);
    assert.equal(g.used('--stage', 'rough').code, 0);
    g.evidence.runner.captions.push(caption);
    g.save();
    assert.match(g.used('--stage', 'rough').output, /caption screen\.loading has no recording ID/);
    g.evidence.runner.captions.pop();
    g.save();
    delete g.sheet.lines[caption].file;
    g.put('content/story/beats/ferry.json', g.sheet);
    assert.match(g.used('--stage', 'rough').output, /caption screen\.loading has no recording ID/);
});

test('story wiring gates from rough onward while the registry always gates', () => {
    const g = game();
    g.evidence.runner.sheets[0].bindings.push('extra');
    g.save();
    const groundwork = g.used('--stage', 'groundwork');
    assert.equal(groundwork.code, 0, groundwork.output);
    assert.match(groundwork.output, /used: report: ferry\/greeting binding extra has no sheet beat/);
    for (const result of [g.used('--stage', 'rough'), g.used()]) {
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, /used: ferry\/greeting binding extra has no sheet beat/);
    }

    g.evidence.runner.sheets[0].bindings.pop();
    g.save();
    g.put('checks/orphan.mjs', 'export {};');
    for (const result of [g.used('--stage', 'groundwork'), g.used('--stage', 'rough'), g.used()]) {
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, /used: checks\/orphan.mjs missing from registry/);
    }
});

test('groundwork and rough defer sealed proof, strict blocks it', () => {
    const g = game();
    g.evidence.standardsVersion = 'wrong';
    g.evidence.checks[0].status = 'fail';
    g.evidence.observer.pairs = [];
    g.record('moves.json', 'invalid');
    g.put('dist/index.html', 'different');
    g.save();
    const strict = g.used();
    assert.equal(strict.code, 1, strict.output);
    // A recorded fail on a sealed build blocks at every stage. The other sealed-proof items stay notes until strict.
    for (const stage of ['groundwork', 'rough']) {
        const deferred = g.used('--stage', stage);
        assert.equal(deferred.code, 1, deferred.output);
        assert.match(deferred.output, /used: 1 wiring problems, 0 waived/);
        assert.match(deferred.output, /used: check library-copies failed/);
        assert.doesNotMatch(deferred.output, /used: report: check library-copies failed/);
        for (const message of ['expected standards version', 'missing observer pairs',
            'missing or invalid JSON', 'dist does not match']) {
            assert.ok(deferred.output.includes('used: report: ' + message), deferred.output);
            assert.ok(strict.output.includes('used: ' + message), strict.output);
        }
        assert.ok(strict.output.includes('used: check library-copies failed'), strict.output);
    }
    assert.doesNotMatch(strict.output, /used: report:/);
    for (const args of [['--stage'], ['--stage', 'ground'], ['--stage', 'groundwork', 'extra']]) {
        const result = g.used(...args);
        assert.equal(result.code, 1);
        assert.match(result.output, /usage:/);
    }
});

test('a registered check with no result on this build blocks at rough', () => {
    const missing = game();
    missing.evidence.checks.pop();
    missing.save();
    for (const stage of ['groundwork', 'rough']) {
        const dropped = missing.used('--stage', stage);
        assert.equal(dropped.code, 1, dropped.output);
        assert.match(dropped.output, /used: check live-10 did not run/);
        assert.doesNotMatch(dropped.output, /used: report: check live-10 did not run/);
    }

    const empty = game();
    empty.evidence.checks[0].result = {};
    empty.save();
    const nothing = empty.used('--stage', 'rough');
    assert.equal(nothing.code, 1, nothing.output);
    assert.match(nothing.output, /used: check library-copies returned nothing/);
    assert.doesNotMatch(nothing.output, /used: report: check library-copies returned nothing/);

    const other = game();
    other.evidence.checks[0].fingerprint = '0'.repeat(64);
    other.save();
    const elsewhere = other.used('--stage', 'rough');
    assert.equal(elsewhere.code, 1, elsewhere.output);
    assert.match(elsewhere.output, /used: check library-copies ran on another fingerprint/);
    assert.doesNotMatch(elsewhere.output, /used: report: check library-copies ran on another fingerprint/);

    const skipped = game();
    skipped.evidence.checks[0].status = 'skip';
    skipped.save();
    const unknown = skipped.used('--stage', 'rough');
    assert.equal(unknown.code, 1, unknown.output);
    assert.match(unknown.output, /used: check library-copies skipped or unknown result status/);

    const complete = game().used('--stage', 'rough');
    assert.equal(complete.code, 0, complete.output);
    assert.match(complete.output, /0 wiring problems/);
});

test('a missing result stays a note when the proof has no seal', () => {
    const open = game();
    rmSync(join(open.proof, 'seal.json'));
    open.evidence.checks.pop();
    open.save();
    for (const stage of ['groundwork', 'rough']) {
        const noted = open.used('--stage', stage);
        assert.equal(noted.code, 0, noted.output);
        assert.match(noted.output, /used: report: check live-10 did not run/);
        assert.doesNotMatch(noted.output, /used: check live-10 did not run/);
    }
    const strict = open.used('--stage', 'strict');
    assert.equal(strict.code, 1, strict.output);
    assert.match(strict.output, /used: check live-10 did not run/);

    const bare = game();
    for (const name of readdirSync(bare.proof)) {
        if (name !== 'runner.json') rmSync(join(bare.proof, name));
    }
    for (const stage of ['groundwork', 'rough']) {
        const ordinary = bare.used('--stage', stage);
        assert.equal(ordinary.code, 0, ordinary.output);
        assert.match(ordinary.output, /used: report: check library-copies did not run/);
        assert.doesNotMatch(ordinary.output, /used: check library-copies did not run/);
    }
});

test('an unreadable seal is not treated as no seal', () => {
    const broken = game();
    broken.record('seal.json', 'not json');
    for (const stage of ['groundwork', 'rough']) {
        const refused = broken.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: seal\.json cannot be read: .* invalid JSON/);
        assert.match(refused.output, /used: check library-copies ran on another fingerprint/);
        assert.doesNotMatch(refused.output, /used: report: check library-copies ran on another fingerprint/);
    }
});

test('a seal that does not match a build is not treated as no seal', () => {
    const wrong = game();
    wrong.record('seal.json', { version: 1 });
    for (const stage of ['groundwork', 'rough']) {
        const refused = wrong.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: seal\.json does not match a seal for this build: commit is not 40 hex characters/);
        assert.match(refused.output, /used: check library-copies ran on another fingerprint/);
        assert.doesNotMatch(refused.output, /used: report: check library-copies ran on another fingerprint/);
    }

    const moved = game();
    moved.seal.site.fingerprint = '0'.repeat(64);
    moved.record('seal.json', moved.seal);
    const elsewhere = moved.used('--stage', 'rough');
    assert.equal(elsewhere.code, 1, elsewhere.output);
    assert.match(elsewhere.output, /used: check library-copies ran on another fingerprint/);
    assert.doesNotMatch(elsewhere.output, /does not match a seal for this build/);
});

function waiver(g, check, overrides = {}) {
    return {
        check, fails: 'the copy list is short', why: 'this build may ship the short list',
        by: 'Game Director', at: '18 Dec, about 5:15 AM', fingerprint: g.seal.site.fingerprint, ...overrides
    };
}

test('a recorded fail on a sealed build blocks at rough', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.save();
    for (const stage of ['groundwork', 'rough']) {
        const failed = g.used('--stage', stage);
        assert.equal(failed.code, 1, failed.output);
        assert.match(failed.output, /used: check library-copies failed/);
        assert.doesNotMatch(failed.output, /used: report: check library-copies failed/);
        assert.doesNotMatch(failed.output, /used: waived:/);
        assert.match(failed.output, /used: 1 wiring problems, 0 waived/);
    }
});

test('a waiver for this seal clears a graded fail and a graded miss', () => {
    const failed = game();
    failed.evidence.checks[0].status = 'fail';
    failed.evidence.findings = [{ id: 'library-copies', severity: 'must fix', status: 'open' }];
    failed.save();
    failed.record('waivers.json', [waiver(failed, 'library-copies')]);
    for (const stage of ['groundwork', 'rough', 'strict']) {
        const cleared = failed.used('--stage', stage);
        assert.equal(cleared.code, 0, cleared.output);
        assert.match(cleared.output, /used: waived: check library-copies failed: the copy list is short\. Why: this build may ship the short list \(Game Director, 18 Dec, about 5:15 AM\)/);
        assert.match(cleared.output, /used: 0 wiring problems, 1 waived/);
        assert.doesNotMatch(cleared.output, /used: check library-copies failed/);
    }

    const missed = game();
    missed.evidence.checks = missed.evidence.checks.filter(row => row.id !== 'live-10');
    missed.evidence.findings = [{ id: 'live-10', severity: 'noticeable rough spot', status: 'open' }];
    missed.save();
    missed.record('waivers.json', [waiver(missed, 'live-10', { fails: 'it never ran', why: 'the live watch is not on this build' })]);
    const open = missed.used('--stage', 'rough');
    assert.equal(open.code, 0, open.output);
    assert.match(open.output, /used: waived: check live-10 did not run: it never ran\. Why: the live watch is not on this build \(Game Director, 18 Dec, about 5:15 AM\)/);
    assert.match(open.output, /used: 0 wiring problems, 1 waived/);
    assert.doesNotMatch(open.output, /used: check live-10 did not run/);
});

test('a waiver from another build does not count', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.evidence.findings = [{ id: 'library-copies', severity: 'must fix', status: 'open' }];
    g.save();
    g.record('waivers.json', [waiver(g, 'library-copies', { fingerprint: 'a'.repeat(64) })]);
    const refused = g.used('--stage', 'rough');
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, /used: check library-copies failed/);
    assert.match(refused.output, /used: waiver does not count: library-copies: fingerprint is not this seal's/);
    assert.doesNotMatch(refused.output, /used: waived:/);
    assert.match(refused.output, /used: 1 wiring problems, 0 waived/);
});

test('an ordinary gate with no seal still passes when a check failed', () => {
    const g = game();
    rmSync(join(g.proof, 'seal.json'));
    g.evidence.checks[0].status = 'fail';
    g.evidence.findings = [{ id: 'library-copies', severity: 'must fix', status: 'open' }];
    g.save();
    g.record('waivers.json', [waiver(g, 'library-copies')]);
    for (const stage of ['groundwork', 'rough']) {
        const ordinary = g.used('--stage', stage);
        assert.equal(ordinary.code, 0, ordinary.output);
        assert.match(ordinary.output, /used: report: check library-copies failed/);
        assert.match(ordinary.output, /used: waiver does not count: library-copies: no seal for this build/);
        assert.doesNotMatch(ordinary.output, /used: check library-copies failed/);
        assert.doesNotMatch(ordinary.output, /used: waived:/);
    }
});

test('a waiver cannot clear a check graded blocks play or confuses', () => {
    for (const [severity, grade] of [['blocks play', 'blocks play'], ['blocks-play', 'blocks play'], ['confuses', 'confuses']]) {
        const g = game();
        g.evidence.checks[0].status = 'fail';
        g.evidence.findings = [{ id: 'library-copies', severity, status: 'resolved', resolution: 'noted' }];
        g.save();
        g.record('waivers.json', [waiver(g, 'library-copies')]);
        const refused = g.used('--stage', 'rough');
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: check library-copies failed/);
        assert.match(refused.output, new RegExp(`used: waiver does not count: library-copies: graded ${grade}`));
        assert.doesNotMatch(refused.output, /used: waived:/);
    }
});

test('a waiver with a field missing does not count', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.evidence.findings = [{ id: 'library-copies', severity: 'must fix', status: 'open' }];
    g.save();
    const row = waiver(g, 'library-copies');
    row.why = '   ';
    g.record('waivers.json', [row]);
    const refused = g.used('--stage', 'rough');
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, /used: check library-copies failed/);
    assert.match(refused.output, /used: waiver does not count: library-copies: missing why/);
    assert.doesNotMatch(refused.output, /used: waived:/);
});

test('a failed check with no grade cannot be waived', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.save();
    g.record('waivers.json', [waiver(g, 'library-copies')]);
    const refused = g.used('--stage', 'rough');
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, /used: check library-copies failed/);
    assert.match(refused.output, /used: waiver does not count: library-copies: has no grade/);
    assert.doesNotMatch(refused.output, /used: waived:/);
});

test('an unreadable waivers file is not treated as no waiver', () => {
    const broken = game();
    broken.record('waivers.json', 'not json');
    for (const stage of ['groundwork', 'rough']) {
        const refused = broken.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: waivers\.json cannot be read: .* invalid JSON/);
        assert.doesNotMatch(refused.output, /used: report: waivers\.json cannot be read/);
    }
    const listed = game();
    listed.record('waivers.json', { check: 'library-copies' });
    const refused = listed.used('--stage', 'rough');
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, /used: waivers\.json is not a list/);
    assert.doesNotMatch(refused.output, /used: report: waivers\.json is not a list/);

    const open = game();
    rmSync(join(open.proof, 'seal.json'));
    open.record('waivers.json', '{');
    const ordinary = open.used('--stage', 'rough');
    assert.equal(ordinary.code, 0, ordinary.output);
    assert.match(ordinary.output, /used: report: waivers\.json cannot be read: .* invalid JSON/);

    const openList = game();
    rmSync(join(openList.proof, 'seal.json'));
    openList.record('waivers.json', { check: 'library-copies' });
    const noted = openList.used('--stage', 'rough');
    assert.equal(noted.code, 0, noted.output);
    assert.match(noted.output, /used: report: waivers\.json is not a list/);
});

test('a seal.json that is a link is not treated as no seal', () => {
    const dangling = game();
    rmSync(join(dangling.proof, 'seal.json'));
    symlinkSync('missing-seal.json', join(dangling.proof, 'seal.json'));
    for (const stage of ['groundwork', 'rough']) {
        const refused = dangling.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: seal\.json cannot be read: .* symlink/);
        assert.match(refused.output, /used: check library-copies ran on another fingerprint/);
        assert.doesNotMatch(refused.output, /used: report: seal\.json cannot be read/);
    }
    const linked = game();
    const real = join(linked.proof, 'seal.json');
    renameSync(real, join(linked.proof, 'seal-real.json'));
    symlinkSync('seal-real.json', real);
    for (const stage of ['groundwork', 'rough']) {
        const refused = linked.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: seal\.json cannot be read: .* symlink/);
        assert.doesNotMatch(refused.output, /used: 0 wiring problems/);
    }
});

test('an unknown grade word refuses the waiver', () => {
    const g = game();
    g.evidence.checks[0].status = 'fail';
    g.evidence.checks[0].grade = 'must fix';
    g.evidence.findings = [{ id: 'library-copies', severity: 'blocks_play', status: 'open' }];
    g.save();
    g.record('waivers.json', [waiver(g, 'library-copies')]);
    for (const stage of ['groundwork', 'rough', 'strict']) {
        const refused = g.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: waiver does not count: library-copies: unknown grade/);
        assert.match(refused.output, /used: check library-copies failed/);
        assert.doesNotMatch(refused.output, /used: waived:/);
    }
    const rowOnly = game();
    rowOnly.evidence.checks[0].status = 'fail';
    rowOnly.evidence.checks[0].grade = 'sort of bad';
    rowOnly.save();
    rowOnly.record('waivers.json', [waiver(rowOnly, 'library-copies')]);
    const refused = rowOnly.used('--stage', 'rough');
    assert.equal(refused.code, 1, refused.output);
    assert.match(refused.output, /used: waiver does not count: library-copies: unknown grade/);
    assert.doesNotMatch(refused.output, /has no grade/);
});

test('a check listed twice blocks on a sealed build', () => {
    const g = game();
    const extra = structuredClone(g.evidence.checks[0]);
    extra.status = 'fail';
    g.evidence.checks.push(extra);
    g.save();
    for (const stage of ['groundwork', 'rough', 'strict']) {
        const refused = g.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: check results repeats library-copies/);
        assert.doesNotMatch(refused.output, /used: report: check results repeats library-copies/);
    }
});

test('evidence stamped for another build blocks on a sealed build', () => {
    const g = game();
    g.evidence.fingerprint = '0'.repeat(64);
    g.save();
    for (const stage of ['groundwork', 'rough', 'strict']) {
        const refused = g.used('--stage', stage);
        assert.equal(refused.code, 1, refused.output);
        assert.match(refused.output, /used: missing, unknown version or stale evidence for this seal/);
        assert.doesNotMatch(refused.output, /used: report: missing, unknown version or stale evidence for this seal/);
    }
    const open = game();
    rmSync(join(open.proof, 'seal.json'));
    open.evidence.fingerprint = '0'.repeat(64);
    open.save();
    const noted = open.used('--stage', 'rough');
    assert.equal(noted.code, 0, noted.output);
    assert.match(noted.output, /used: report: missing, unknown version or stale evidence for this seal/);
});

test('groundwork and strict both reject a bad manifest even when the evidence version is wrong', () => {
    const g = game();
    g.put('standards/v1/manifest.json', { ...g.standards, version: 'bad' });
    g.evidence.standardsVersion = 'bad';
    g.save();
    for (const result of [g.used('--stage', 'groundwork'), g.used()]) {
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, /used: expected standards version v1 .*manifest/);
    }
});

test('complete wiring passes on the sealed bytes', () => {
    const result = game().used();
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 wiring problems/);
});

test('a grouped sheet can bind shared beats and map old rows to a played visit', () => {
    const g = game();
    g.put('content/story/beats/ferry.json', {
        part: 'ferry', beats: [g.sheet.beats[0]], lines: g.sheet.lines,
        visits: [{ ...g.sheet, beats: [g.sheet.beats[1]], lines: {} }]
    });
    g.put('content/story/beats.json', { format: 'story-room/beats@1', beats: [{ id: 'ferry.wake' }] });
    g.put('content/story/beat-map.json', [
        { id: 'ferry.wake', disposition: 'kept', targets: ['ferry/greeting/Meet'], decision: 'fixture' }
    ]);
    const result = g.used();
    assert.equal(result.code, 0, result.output);
});

test('used counts every first and next candidate and each action source once', () => {
    const g = game();
    g.sheet.first = ['Meet', 'Again'];
    g.sheet.beats[0].next = ['Choose', 'Greet'];
    g.sheet.beats.push({ id: 'Again', incoming: [] }, { id: 'Choose', incoming: ['Meet'] },
        { id: 'Ask', incoming: ['Again', 'Choose'] });
    g.sheet.actions = { ask: { at: ['Choose', 'Again'], outcome: { mode: 'advance', to: 'Ask' } } };
    g.evidence.runner.sheets[0].bindings.push('Again', 'Choose', 'Ask');
    g.put('content/story/beats/ferry.json', g.sheet);
    g.save();
    const result = g.used();
    assert.equal(result.code, 0, result.output);
});

test('a marked part waits for its sheet, and its run.json visit is not checked', () => {
    const g = game();
    addPart(g, 'mill-1', marker);
    const result = g.used();
    assert.equal(result.code, 0, result.output);
});

test('a citation can name a file under the home folder', () => {
    const g = game();
    // From home to the fixture's own file, wherever the temporary folder is.
    g.standard.citation.file = '~/' + relative(homedir(), join(g.proof, '../game/fixture-words.md'));
    putStandards(g);
    const result = g.used();
    assert.equal(result.code, 0, result.output);
});

test("a citation passes when every part of its time is on the quote's own line", () => {
    const g = game();
    Object.assign(g.standard.citation, { words: 'Yes, in that case, the bell scene passes.', time: '16 Dec, about 1:58 PM' });
    putStandards(g);
    const result = g.used();
    assert.equal(result.code, 0, result.output);
});

test("a citation passes on the answer's own words at the time its entry opens with", () => {
    for (const [words, time] of [
        ['Pass it', '16 Dec, 6:46:09 PM'],
        ['Yes, all five', '16 Dec, about 3:20 AM'],
        ['Pass it as is', '16 Dec, about 1:20 PM'],
        ['Why does it keep getting pushed back', '15 Dec/16 Dec, about 1:31 AM'],
        ['Yes, download', '17 Dec, about 1:26 AM'],
        // What was asked holds a quotation of its own here.
        ['Fix it.', '1 Jan, about 6:00 AM'],
        // The owner quotes the question back here. Quotation marks inside an answer don't end it.
        ['I\'m not sure what you mean by "fix the late press." Visually, it looks good', '16 Dec, about 11:11 PM']
    ]) {
        const g = game();
        Object.assign(g.standard.citation, { words, time });
        putStandards(g);
        const result = g.used();
        assert.equal(result.code, 0, result.output);
    }
});

const marker = { row: 'fixture row', stop: 'fixture stop' };
function addPart(g, id, mark) {
    g.runSheet.parts.push({ id, marker: mark });
    g.put('content/story/run.json', g.runSheet);
}
const putStandards = g => g.put('standards/v1/manifest.json', g.standards);
// The tool's whole output, so the planted fault is the only refusal.
const only = message => new RegExp(`^used: 1 wiring problems, 0 waived\\nused: ${message}\\n$`);

// Start from complete proof every time. No refusal can ride on an earlier plant.
const plants = [
    ['uppercase sheet extension', /did not load content\/story\/beats\/town\.JSON/, g => {
        g.put('content/story/beats/town.JSON', { ...g.sheet, part: 'town' });
    }],
    ['uppercase check extension', /checks\/orphan\.MJS missing from registry/, g => g.put('checks/orphan.MJS', 'export {};')],
    ...['town.ｊｓｏｎ', 'town.js\u043en', 't\u043ewn.json', 'town.json\n', 'town.txt', 'town'].map(file =>
        ['unexpected sheet name ' + JSON.stringify(file), /unexpected entry.*beats\/t/,
            g => g.put('content/story/beats/' + file, { ...g.sheet, part: 'town' })]),
    ...['extra.ｍｊｓ', 'extra.mj\u0455', 'extra\u007f.mjs', 'extra.js', 'extra.json', 'extra'].map(file =>
        ['unexpected check name ' + JSON.stringify(file), /unexpected entry.*checks\/extra/,
            g => g.put('checks/' + file, 'export {};')]),
    ['symlinked sheet', /symlink.*beats\/town\.json/, g => {
        g.put('town.json', { ...g.sheet, part: 'town' });
        symlinkSync('../../../town.json', join(g.proof, '../game/content/story/beats/town.json'));
    }],
    ['symlinked check', /symlink.*checks\/orphan\.mjs/, g => {
        symlinkSync('live.mjs', join(g.proof, '../game/checks/orphan.mjs'));
    }],
    ['beat and caption inside another visit', /ferry\.json.*nested visits/, g => {
        const hidden = { visit: 'secret', beats: [{ id: 'Hidden' }], lines: { secret: { caption: 'secret-line' } } };
        g.put('content/story/beats/ferry.json', { part: 'ferry', visits: [{ ...g.sheet, visits: [hidden] }] });
    }],
    ['visits below an unrelated array in a single visit', /ferry\.json.*nested visits/, g => {
        g.sheet.beats[0].extra = [{ data: { visits: [{ beats: [{ id: 'Hidden' }] }] } }];
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['unbound beat beside visits', /beat Hidden has no binding/, g => {
        g.put('content/story/beats/ferry.json', { part: 'ferry', visits: [g.sheet], beats: [{ id: 'Hidden' }] });
    }],
    ['unmapped caption beside visits', /caption secret-line has no recording ID/, g => {
        g.put('content/story/beats/ferry.json', {
            part: 'ferry', visits: [g.sheet], lines: { secret: { caption: 'secret-line' } }
        });
    }],
    ['played part with no sheet', /run\.json visit town has no loaded beat sheet/, g => {
        g.runSheet.parts.push({ id: 'town' });
        g.put('content/story/run.json', g.runSheet);
        g.evidence.runner.visits.push('town');
    }],
    ['played part with only preview events', /run\.json visit ferry has no beat\.enter/, g => {
        for (const event of g.evidence.runner.events) event.kind = 'beat.preview';
    }],
    ['old beat with no mapping', /content\/story\/beats\.json.*ferry\.wake.*mapping/, g => {
        g.put('content/story/beats.json', { format: 'story-room/beats@1', beats: [{ id: 'ferry.wake' }] });
    }],
    ['old beat mapped to a missing destination', /ferry\.wake.*ferry\/greeting\/Hidden/, g => {
        g.put('content/story/beats.json', { format: 'story-room/beats@1', beats: [{ id: 'ferry.wake' }] });
        g.put('content/story/beat-map.json', [
            { id: 'ferry.wake', disposition: 'replaced', targets: ['ferry/greeting/Hidden'], decision: 'fixture' }
        ]);
    }],
    ['site with no ledger row', /hand-copy.*missing from moves\.json/, g => {
        g.put('../hand-copy/index.html', 'copied by hand');
    }],
    ['linked site in the release area', /unexpected symlink.*hand-link/, g => {
        symlinkSync(g.target, join(g.proof, '../hand-link'));
    }],
    ['nested copy of the sealed site', /nested\/copy.*missing from moves\.json/, g => {
        cpSync(join(g.proof, '../game/dist'), join(g.proof, '../nested/copy'), { recursive: true });
    }],
    ['approved target copied by hand', /target.*missing from moves\.json/, g => {
        cpSync(join(g.proof, '../game/dist'), g.target, { recursive: true });
    }],
    ['sheet left unloaded', /did not load content\/story\/beats\/town.json/, g => {
        g.put('content/story/beats/town.json', { ...g.sheet, part: 'town' });
    }],
    ['second visit left unloaded', /ferry.json visit other/, g => {
        g.put('content/story/beats/ferry.json', { part: 'ferry', visits: [g.sheet, { ...g.sheet, visit: 'other' }] });
    }],
    ['beat without code', /ferry\/greeting beat Choose has no binding/, g => {
        g.sheet.beats.push({ id: 'Choose' });
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['bound and played beat named only by recovery', /ferry\/greeting beat Greet is not named/, g => {
        g.sheet.beats[0].next = null;
        g.sheet.beats[1].incoming = [];
        g.sheet.beats[1].wait = 'framed';
        g.sheet.actions = { reload: { at: ['Greet'], outcome: { mode: 'restore', routes: { Greet: 'Greet' } } } };
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['list candidate missing its incoming beat', /beat Greet has inconsistent incoming/, g => {
        g.sheet.beats[0].next = ['Greet'];
        g.sheet.beats[1].incoming = [];
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['beat named only by itself', /beat Greet is not named/, g => {
        g.sheet.beats[0].next = null;
        g.sheet.beats[1].next = 'Greet';
        g.sheet.beats[1].incoming = ['Greet'];
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['binding without beat', /binding extra has no sheet beat/, g => g.evidence.runner.sheets[0].bindings.push('extra')],
    ['fired without beat', /fired extra but no sheet/, g => {
        g.evidence.runner.events.push({ ...g.evidence.runner.events[0], beat: 'extra' });
    }],
    ['unregistered file', /checks\/nested\/orphan.mjs missing from registry/, g => g.put('checks/nested/orphan.mjs', 'export {};')],
    ['registered check missing run', /check live-10 did not run/, g => g.evidence.checks.pop()],
    ['check ran on different site', /library-copies ran on another fingerprint/, g => g.evidence.checks[0].fingerprint = '0'.repeat(64)],
    ['check returned nothing', /library-copies returned nothing/, g => g.evidence.checks[0].result = {}],
    ['standard without check', /framing needs a registered check/, g => {
        delete g.standard.check;
        g.put('standards/v1/manifest.json', g.standards);
    }],
    ['standard without sheet field', /framing needs a beat-sheet field/, g => {
        delete g.standard.field;
        g.put('standards/v1/manifest.json', g.standards);
    }],
    ['standard without study card', /framing needs a study card/, g => {
        g.standard.studyCards = [];
        g.put('standards/v1/manifest.json', g.standards);
    }],
    ['kept standard dropped', /Stop 1 kept missing-standard missing/, g => {
        g.put('standards/current.json', { version: 'v1', kept: ['framing', 'missing-standard'] });
    }],
    ['default look check omitted', /default check captions-cover-look missing from registry/, g => {
        const keep = row => row.id !== 'captions-cover-look';
        g.registry.checks = g.registry.checks.filter(keep);
        g.put('checks/registry.json', g.registry);
        g.evidence.checks = g.evidence.checks.filter(keep);
    }],
    ['line missing from map even if not spoken', /caption 1\.02 has no recording ID/, g => {
        g.sheet.lines['1.02'] = { caption: '1.02' };
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['caption ID differs from line ID', /caption different has no recording ID/, g => {
        g.sheet.lines['1.01'].caption = 'different';
        g.put('content/story/beats/ferry.json', g.sheet);
    }],
    ['played caption missing from map', /caption extra has no recording ID/, g => g.evidence.runner.captions.push('extra')],
    ['visit never played', /run.json visit town was not played/, g => {
        g.runSheet.parts.push({ id: 'town' });
        g.put('content/story/run.json', g.runSheet);
    }],
    ['no motion reading', /missing motion-reader results/, g => g.evidence.motionReader.results = []],
    ['no observer pairs', /missing observer pairs/, g => g.evidence.observer.pairs = []],
    ['no fresh-play capture', /missing fresh-play capture/, g => delete g.evidence.freshPlay.capture],
    ['missing move history entry', /receipt lost.json missing from moves.json/, g => g.record('receipts/lost.json', {})],
    ['copy without release receipt', /move lost-copy missing a matching release receipt/, g => {
        g.record('moves.json', [{ id: 'lost-copy', target: g.target, move: 'copy',
            fingerprint: g.seal.site.fingerprint, sourceCommit: g.seal.sourceCommit }]);
    }],
    ['kept standard without a citation', only('Stop 1 kept framing has no citation \\(missing: words, time, file\\)'), g => {
        delete g.standard.citation;
        putStandards(g);
    }],
    ['cited words that are not in the file', only('Stop 1 kept framing cites "The fixture framing fails\\.".*not in fixture-words\\.md'), g => {
        g.standard.citation.words = 'The fixture framing fails.';
        putStandards(g);
    }],
    ['cited words said at another time', only('Stop 1 kept framing cites .* \\(2 Jan, about 1:00 AM\\), which is not in fixture-words\\.md'), g => {
        g.standard.citation.time = '2 Jan, about 1:00 AM';
        putStandards(g);
    }],
    // "16 Dec" is on the words' line. "about 12:46 AM" is only in the heading above it.
    ['cited time split between a heading and the quote line', only('Stop 1 kept framing cites "Yes, in that case, the bell scene passes\\." \\(16 Dec, about 12:46 AM\\), which is not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'Yes, in that case, the bell scene passes.', time: '16 Dec, about 12:46 AM' });
        putStandards(g);
    }],
    // The bell words were said on 16 Dec at about 1:58 PM. "6 Dec" is inside "16 Dec", and "8 PM" is inside "1:58 PM".
    // Each time here is cut out of the real one, so each must be refused. The whole time passes in the test above.
    ...['6 Dec, about 1:58 PM', '16 De, about 1:58 PM', '16 Dec, 8 PM', '16 Dec, 58 PM', '16 Dec, about 1', '16 Dec, about 1:5'].map(time => [
        'cited time that is only a piece of the real one: ' + time,
        only(`Stop 1 kept framing cites "Yes, in that case, the bell scene passes\\." \\(${time}\\), which is not in fixture-words\\.md`), g => {
            Object.assign(g.standard.citation, { words: 'Yes, in that case, the bell scene passes.', time });
            putStandards(g);
        }]),
    ['cited words found only in a heading', only('Stop 1 kept framing cites "approving the plan" \\(15 Dec, about 12:46 AM\\), which is not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'approving the plan', time: '15 Dec, about 12:46 AM' });
        putStandards(g);
    }],
    ["Claude's note cited as the owner's words", only('Stop 1 kept framing cites "the fixture framing is fine".*not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'the fixture framing is fine', time: '1 Jan, about 3:00 AM' });
        putStandards(g);
    }],
    ["line under a Claude's note cited as the owner's words", only('Stop 1 kept framing cites "it counts as passed".*not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'it counts as passed', time: '1 Jan, about 3:00 AM' });
        putStandards(g);
    }],
    ["question on the answer's line cited as the owner's words", only('Stop 1 kept framing cites "pass it".*not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'pass it', time: '1 Jan, about 4:00 AM' });
        putStandards(g);
    }],
    ["question on its own line cited as the owner's words", only('Stop 1 kept framing cites "the framing pass".*not in fixture-words\\.md'), g => {
        Object.assign(g.standard.citation, { words: 'the framing pass', time: '1 Jan, about 5:00 AM' });
        putStandards(g);
    }],
    // The owner's "Pass it" came at 6:46:09 PM. 6:50 PM is when the film was sent, inside the entry's parentheses.
    // On 16 Dec the owner said "Pass it" about three different pieces, so a date alone doesn't say which.
    ...[
        ["film's send time cited as the answer's time", 'Pass it', '16 Dec, 6:50 PM'],
        ['cited date with no clock time', 'Pass it', '16 Dec'],
        ['cited date with no clock time, from an entry that has none', 'The framing passes all day.', '1 Jan'],
        ['cited clock time with no date', 'Pass it', '11:00:32 PM'],
        ["question after the answer cited as the owner's words", 'Put all five in place', '16 Dec, about 3:20 AM'],
        ["option label after the answer cited as the owner's words", 'Keep this hair. Work on the beard starts next.', '16 Dec, about 1:20 PM'],
        ['question after an answer whose closing mark is missing', 'Shall the framing stay', '1 Jan, about 8:00 AM'],
        ["quoted question before the answer cited as the owner's words", 'Shall the framing pass', '1 Jan, about 6:00 AM'],
        ["quoted question after an unmatched bracket cited as the owner's words", 'Shall the framing go', '1 Jan, about 9:00 AM'],
        ["dated quote under a Claude's note cited as the owner's words", 'The note says the framing passes.', '1 Jan, about 3:00 AM'],
        ['cited quote found only in an indented heading', 'The indented heading passes.', '1 Jan, about 7:00 AM']
    ].map(([name, words, time]) => [name,
        only(`Stop 1 kept framing cites "${words}" \\(${time}\\), which is not in fixture-words\\.md`), g => {
            Object.assign(g.standard.citation, { words, time });
            putStandards(g);
        }]),
    ['cited words found only in a heading with spaces before it', only('Stop 1 kept framing cites "approving the plan" \\(15 Dec, about 12:46 AM\\), which is not in fixture-words\\.md'), g => {
        g.put('fixture-words.md', ownerWords.replace('## 15 Dec', '  ## 15 Dec'));
        Object.assign(g.standard.citation, { words: 'approving the plan', time: '15 Dec, about 12:46 AM' });
        putStandards(g);
    }],
    ['missing cited file', only('Stop 1 kept framing cites gone\\.md, which is missing.*'), g => {
        g.standard.citation.file = 'gone.md';
        putStandards(g);
    }],
    ['pending standard inside the kept list', only('standard framing must be marked "kept", not "pending owner"'), g => {
        g.standard.status = 'pending owner';
        putStandards(g);
    }],
    ['standard that is neither kept nor pending owner', only('standard other must be marked "pending owner", not "kept"'), g => {
        g.standards.standards.push({ ...g.standard, id: 'other' });
        putStandards(g);
    }],
    ['standard whose check is not registered', only('standard framing needs a registered check'), g => {
        g.standard.check = 'live-11';
        putStandards(g);
    }],
    ['study card that does not exist', only('standard framing study card is missing: gone-card'), g => {
        g.standard.studyCards.push('gone-card');
        putStandards(g);
    }],
    ['marked part that has a sheet', /used: markers: ferry has a beat sheet, so its marker must go\n/, g => {
        g.runSheet.parts[0].marker = marker;
        g.put('content/story/run.json', g.runSheet);
    }],
    ['unmarked part with no sheet', /used: markers: town has no beat sheet and no marker\n/, g => addPart(g, 'town')],
    ['marker with no plan row', only('markers: mill-1 marker names no plan row'), g => addPart(g, 'mill-1', { stop: 'fixture stop' })],
    ['marker with no stop', only('markers: mill-1 marker names no stop'), g => addPart(g, 'mill-1', { row: 'fixture row', stop: ' ' })],
    ['marker outside the ceiling', only("markers: new-part can't be marked, because the marker list only shrinks"),
        g => addPart(g, 'new-part', marker)],
    ...['pick', 'way-in', 'town', 'roost'].map(id => ['first-stretch part still marked: ' + id,
        only(`markers-first-stretch: ${id} is still marked`), g => addPart(g, id, marker)])
];

for (const [name, message, plant] of plants) {
    test('used refuses ' + name, t => {
        const g = game();
        plant(g);
        g.save();
        const result = g.used();
        t.diagnostic(`${g.proof} | exit ${result.code} ${result.output.trim()}`);
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, message);
    });
}

test('the pending ceiling can only shrink from the first rough map', () => {
    const original = [
        'roost.find', 'roost.find-roof', 'roost.find-barrel', 'roost.find-grass',
        'roost.first-home', 'roost.turns', 'roost.gust', 'roost.ten', 'roost.jolt',
        'roost.check', 'roost.last-two', 'roost.thanks', 'roost.thanks-reply',
        'ending.windmill', 'ending.card', 'ending.explore'
    ];
    assert.deepEqual(pendingCeiling.filter(id => !original.includes(id)), []);
});

const pending = {
    id: 'ending.card', disposition: 'pending', targets: [], decision: 'fixture',
    scene: 'ending/card', row: 'fixture B5 row', rowLine: 445, stop: 'fixture sitting'
};

function mapping(row, rows = [row]) {
    const g = game();
    addPart(g, 'ending', marker);
    g.put('content/story/beats.json', { format: 'story-room/beats@1', beats: [{ id: row.id }] });
    g.put('content/story/beat-map.json', rows);
    return g;
}

test('a pending visit reports at rough and blocks strict, even if another visit in its part plays', () => {
    for (const scene of ['ending/card', 'ferry/later']) {
        const g = mapping({ ...pending, scene });
        const rough = g.used('--stage', 'rough');
        assert.equal(rough.code, 0, rough.output);
        assert.ok(rough.output.includes('used: report: content/story/beat-map.json pending beat ending.card awaits ' + scene));
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.match(strict.output, only('content/story/beat-map.json pending beat ending.card awaits ' + scene + ' at fixture sitting'));
    }
});

for (const [fault, change, reason] of [
    ['a first-stretch visit left pending', { scene: 'ferry/greeting' }, /already has a sheet for ferry\/greeting/],
    ['a pending scene outside run.json', { scene: 'absent/card' }, /needs a scene in a run.json part/],
    ['a missing visit', { scene: 'ending/' }, /needs a scene in a run.json part/],
    ['a missing disposition', { disposition: undefined }, /needs a mapping/],
    ['a missing B5 row', { row: ' ' }, /needs its B5 row/],
    ['a missing plan line', { rowLine: undefined }, /needs its B5 row/],
    ['an invalid plan line', { rowLine: -1 }, /needs its B5 row/],
    ['a missing stop', { stop: '' }, /needs its B5 row/],
    ['a missing decision', { decision: ' ' }, /needs a decision/],
    ['a pending row already mapped to a beat', { targets: ['ferry/greeting/Greet'] }, /empty targets list/],
    ['a growing pending list', { id: 'ferry.wake' }, /outside the pending list/],
    ['an uncited retirement', { disposition: 'retired' }, /needs an owner or approved plan source/],
    ['a proposal used to retire a row', { disposition: 'retired', source: 'new, for the owner to judge' }, /needs an owner or approved plan source/]
]) {
    test('rough refuses ' + fault, () => {
        const result = mapping({ ...pending, ...change }).used('--stage', 'rough');
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, /used: 1 wiring problems/);
        assert.match(result.output, reason);
    });
}

test('rough refuses a missing map row', () => {
    const result = mapping(pending, []).used('--stage', 'rough');
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /ending\.card needs a mapping/);
});

test('a later visit with a sheet must resolve even inside a grouped file', () => {
    const g = mapping({ ...pending, scene: 'ferry/later' });
    const later = { ...g.sheet, visit: 'later' };
    g.put('content/story/beats/ferry.json', { part: 'ferry', visits: [g.sheet, later] });
    const runner = g.evidence.runner;
    runner.sheets.push({ ...runner.sheets[0], visit: 'later' });
    runner.events.push({ ...runner.events[0], visit: 'later' });
    g.save();
    const result = g.used('--stage', 'rough');
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, only('content/story/beat-map.json pending beat ending.card already has a sheet for ferry/later'));
});

test('an owner or approved plan citation allows a retirement with no targets', () => {
    for (const source of ['owner:fixture', 'PLAN-APPROVED.md#B5']) {
        const result = mapping({ id: pending.id, disposition: 'retired', targets: [], decision: 'fixture', source }).used();
        assert.equal(result.code, 0, result.output);
    }
});
