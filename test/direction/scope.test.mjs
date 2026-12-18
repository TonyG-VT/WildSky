// The release's stop: seal --stop names it, the audit and the release both read it from the seal, and the plan
// decides what waits past it. The tools read fixtures/plan.md here, never the approved plan
// (fixtures/sample-plan.mjs).
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { game as fixture } from './fixtures/game.mjs';

const ownerWords = readFileSync(new URL('./fixtures/owner-words.md', import.meta.url), 'utf8');
const planLines = readFileSync(new URL('./fixtures/plan.md', import.meta.url), 'utf8').split('\n');
const lineOf = start => planLines.findIndex(line => line.startsWith(start)) + 1;
const sitting1 = lineOf('- **Preview sitting 1, after Stop 3.**');
const sitting2 = lineOf('- **Preview sitting 2.**');
const everyScene = lineOf('- **Every scene**');
const stop3Row = lineOf('| Stop 3 |');
const stops = 'Stop 1, Stop 2, Stop 3, Preview sitting 1, Preview sitting 2, Stop 4, Stop 5';
const map = 'content/story/beat-map.json';

const cite = (words, line) => `${words} (PLAN-APPROVED.md:${line})`;
// Both scenes sit in one later part, so the first stretch's marker rule stays out of the way.
const row = (id, scene, stop) => ({
    id, disposition: 'pending', targets: [], decision: 'fixture', scene, row: 'fixture B5 row', rowLine: 445, stop
});
const first = row('roost.find', 'ending/find', cite('Preview sitting 1, after Stop 3', sitting1));
const second = row('ending.card', 'ending/card', cite('Preview sitting 2', sitting2));
const waits = beat => `${beat.id} awaits ${beat.scene} at ${beat.stop}`;
const blocked = (beat, reason) => `${map} pending beat ${waits(beat)}` + (reason ? '; not deferred: ' + reason : '');
const deferred = (beat, stop) => `${map} deferred beat ${waits(beat)}, after this release's ${stop}`;
// The tool's whole output: reports, the count, then the blocking problems.
const output = (reports, problems) => reports.map(message => `used: report: ${message}\n`).join('')
    + `used: ${problems.length} wiring problems, 0 waived\n` + problems.map(message => `used: ${message}\n`).join('');

// A game whose seal names STOP as `release.mjs seal --stop STOP` records it, approved for that stop, with
// pending rows in the beat map. No stop leaves the seal and approval as they are today.
function game(stop, rows = [], move = 'copy') {
    const g = fixture(move);
    g.put('fixture-words.md', ownerWords);
    if (stop !== undefined) {
        g.record('seal.json', { ...g.seal, stop });
        g.approval.stop = stop;
    }
    pendingRows(g, rows);
    g.save();
    return g;
}
function pendingRows(g, rows) {
    if (!rows.length) return;
    for (const id of new Set(rows.map(beat => beat.scene.split('/')[0]))) {
        g.runSheet.parts.push({ id, marker: { row: 'fixture row', stop: 'fixture stop' } });
    }
    g.put('content/story/run.json', g.runSheet);
    g.put('content/story/beats.json', { format: 'story-room/beats@1', beats: rows.map(beat => ({ id: beat.id })) });
    g.put(map, rows);
}
const copy = g => g.release('copy', g.target);
const receipt = g => g.load('receipts/' + g.load('moves.json').at(-1).id + '.json');

// The real content's measured temporary take for 1.33-b, as used.test.mjs plays it at rough, with MARK added
// to its entry in content/voice/temporary/markers.json.
const content = path => JSON.parse(readFileSync(new URL('../../content/' + path, import.meta.url)));
const take = '1.33-b';
function temporaryTake(g, mark) {
    const scene = content('story/beats/ferry.json').visits.find(visit => visit.visit === 'islands');
    g.sheet.lines[take] = Object.values(scene.lines).find(line => line.caption === take);
    g.put('content/story/beats/ferry.json', g.sheet);
    // Keep the measured take, but let the case supply the mark. An empty
    // case must stay unmarked even when the real take is marked for Stop 2.
    const { standIn: _installed, ...takeData } = content('voice/temporary/markers.json')[take];
    g.put('content/voice/temporary/markers.json', { [take]: { ...takeData, ...mark } });
    g.put('content/story/voice-onsets.json', { [take]: content('story/voice-onsets.json')[take] });
    const path = 'content/voice/temporary/' + take + '.ogg';
    cpSync(new URL('../../' + path, import.meta.url), join(g.proof, '../game', path));
    g.evidence.runner.captions.push(take);
    g.save();
}
const noRecording = `caption ${take} has no recording ID`;
const unmarked = `caption ${take} has a temporary take not marked as a stand-in (standIn in content/voice/temporary/markers.json)`;
const standIn = stop => `caption ${take} plays its temporary take, marked as a stand-in, at this release's ${stop}`;

test('seal --stop keeps a stop the plan defines, the approval must name it, and the copy records it', () => {
    const g = game();
    rmSync(join(g.proof, 'seal.json'));
    rmSync(g.proof + '.releases', { recursive: true });
    for (const [args, message] of [
        [['--stop', 'Stop 9'], `release: unknown release stop "Stop 9"; the plan names ${stops}\n`],
        [['--stop', 'stop 2'], `release: unknown release stop "stop 2"; the plan names ${stops}\n`],
        [['--stop'], 'release: usage: release.mjs seal [--stop STOP] | join|batch|copy TARGET\n'],
        [['--stop', 'Stop 2', 'extra'], 'release: usage: release.mjs seal [--stop STOP] | join|batch|copy TARGET\n']
    ]) {
        const refused = g.release('seal', ...args);
        assert.equal(refused.code, 2, refused.output);
        assert.equal(refused.output, message);
        assert.equal(existsSync(join(g.proof, 'seal.json')), false);
        assert.equal(existsSync(g.proof + '.releases'), false);
    }
    const sealed = g.release('seal', '--stop', 'Stop 2');
    assert.equal(sealed.code, 0, sealed.output);
    assert.match(sealed.output, /^release: sealed [a-f0-9]{40} \S+ for Stop 2\n$/);
    const seal = g.load('seal.json');
    assert.equal(seal.stop, 'Stop 2');
    pendingRows(g, [first, second]);
    // The gate, evidence and approval come after the new seal.
    g.gate.at = new Date().toISOString();
    g.approval.approvedAt = g.gate.at;
    g.evidence.sealedAt = seal.sealedAt;
    for (const stop of [undefined, 'Stop 3']) {
        g.approval.stop = stop;
        g.save();
        const unapproved = copy(g);
        assert.equal(unapproved.code, 2, unapproved.output);
        assert.equal(unapproved.output, 'release: unapproved move or unknown approval version\n');
    }
    g.approval.stop = 'Stop 2';
    g.save();
    const copied = copy(g);
    assert.equal(copied.code, 0, copied.output);
    const proof = receipt(g);
    assert.equal(proof.stop, 'Stop 2');
    assert.deepEqual(proof.deferred, [
        { beat: 'roost.find', scene: 'ending/find', stop: 'Preview sitting 1, after Stop 3', line: sitting1 },
        { beat: 'ending.card', scene: 'ending/card', stop: 'Preview sitting 2', line: sitting2 }
    ]);
    assert.deepEqual(proof.approval, g.approval);
    const after = g.used();
    assert.equal(after.code, 0, after.output);
});

test('an in-scope pending beat blocks, with the reason it is not deferred', () => {
    const g = game('Preview sitting 1', [first, second]);
    const strict = g.used();
    assert.equal(strict.code, 1, strict.output);
    assert.equal(strict.output, output([deferred(second, 'Preview sitting 1')],
        [blocked(first, "Preview sitting 1 does not come after this release's Preview sitting 1")]));
    const refused = copy(g);
    assert.equal(refused.code, 2, refused.output);
    assert.match(refused.output, /not deferred: Preview sitting 1 does not come after this release's Preview sitting 1/);
    assert.deepEqual(g.load('moves.json'), []);
});

test('a deferred beat is listed in the reports and the receipt, does not block, and the copy succeeds', () => {
    for (const stop of ['Stop 1', 'Stop 2', 'Stop 3']) {
        const g = game(stop, [first, second]);
        const strict = g.used();
        assert.equal(strict.code, 0, strict.output);
        assert.equal(strict.output, output([deferred(first, stop), deferred(second, stop)], []));
        const copied = copy(g);
        assert.equal(copied.code, 0, copied.output);
        const proof = receipt(g);
        assert.equal(proof.stop, stop);
        assert.deepEqual(proof.deferred, [
            { beat: 'roost.find', scene: 'ending/find', stop: 'Preview sitting 1, after Stop 3', line: sitting1 },
            { beat: 'ending.card', scene: 'ending/card', stop: 'Preview sitting 2', line: sitting2 }
        ]);
        assert.deepEqual(proof.standIns, []);
        assert.deepEqual(proof.roughSpots, []);
        const after = g.used();
        assert.equal(after.code, 0, after.output);
    }
});

test('a beat falsely marked deferred, whose stop does not come after the release, blocks', () => {
    for (const [stop, beat, reason] of [
        ['Preview sitting 2', first, "Preview sitting 1 does not come after this release's Preview sitting 2"],
        ['Preview sitting 2', second, "Preview sitting 2 does not come after this release's Preview sitting 2"],
        ['Stop 4', second, "Preview sitting 2 does not come after this release's Stop 4"],
        ['Stop 5', first, "Preview sitting 1 does not come after this release's Stop 5"]
    ]) {
        const g = game(stop, [beat]);
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([], [blocked(beat, reason)]));
        assert.equal(copy(g).code, 2);
        assert.deepEqual(g.load('moves.json'), []);
    }
});

test('a beat citing a plan line that is not a deferral line blocks', () => {
    const lines = `${sitting1}, ${sitting2}`;
    for (const [stop, reason] of [
        [cite('Every scene', everyScene), `PLAN-APPROVED.md:${everyScene} is not one of the plan's deferral lines (${lines})`],
        [cite('Stop 3', stop3Row), `PLAN-APPROVED.md:${stop3Row} is not one of the plan's deferral lines (${lines})`],
        [cite('Preview sitting 2', 900), `PLAN-APPROVED.md:900 is not one of the plan's deferral lines (${lines})`],
        ['Preview sitting 2', 'its stop cites no PLAN-APPROVED.md line'],
        [`Preview sitting 2 (PLAN.md:${sitting2})`, 'its stop cites no PLAN-APPROVED.md line'],
        [`Preview sitting 2 (PLAN-APPROVED.md:${sitting2}) later`, 'its stop cites no PLAN-APPROVED.md line']
    ]) {
        const beat = { ...second, stop };
        const g = game('Stop 2', [beat]);
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([], [blocked(beat, reason)]));
    }
});

test('a beat whose stop text does not match its cited deferral line blocks', () => {
    for (const [words, line, label] of [
        ['Preview sitting 2', sitting1, 'Preview sitting 1, after Stop 3'],
        ['Preview sitting 1', sitting1, 'Preview sitting 1, after Stop 3'],
        ['Preview sitting 1, after Stop 3', sitting2, 'Preview sitting 2'],
        ['preview sitting 2', sitting2, 'Preview sitting 2']
    ]) {
        const beat = { ...first, stop: cite(words, line) };
        const g = game('Stop 2', [beat]);
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([],
            [blocked(beat, `its stop "${words}" is not the stop on PLAN-APPROVED.md:${line} ("${label}")`)]));
    }
});

test('an unknown or missing release stop blocks at every stage, and the audit cannot name another', () => {
    for (const stop of ['Stop 9', 'stop 2', 'Preview sittings 1 and 2', '', null, 2]) {
        const g = game(stop, [first]);
        const problem = `unknown release stop ${JSON.stringify(stop)}; the plan names ${stops}`;
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([], [problem, blocked(first)]));
        for (const stage of ['groundwork', 'rough']) {
            const early = g.used('--stage', stage);
            assert.equal(early.code, 1, early.output);
            assert.ok(early.output.includes('used: ' + problem + '\n'), early.output);
        }
        const refused = copy(g);
        assert.equal(refused.code, 2, refused.output);
        assert.ok(refused.output.includes(problem), refused.output);
    }
    const g = game('Stop 3', [first]);
    const other = g.used('--stop', 'Stop 2');
    assert.equal(other.code, 1, other.output);
    assert.equal(other.output, output([], ['the seal names "Stop 3" as the release stop, not "Stop 2"', blocked(first)]));
    for (const args of [['--stop'], ['--stop', 'Stop 3', '--stop', 'Stop 3'], ['--stage', 'strict', '--stop'],
        ['--stop', 'Stop 3', 'extra']]) {
        const result = g.used(...args);
        assert.equal(result.code, 1, result.output);
        assert.equal(result.output, 'used: usage: node tools/direction/used.mjs [--stage groundwork|rough|strict] [--stop STOP]\n');
    }
    const named = g.used('--stage', 'strict', '--stop', 'Stop 3');
    assert.equal(named.code, 0, named.output);
    assert.equal(named.output, output([deferred(first, 'Stop 3')], []));
});

test('a seal with no stop blocks every pending beat, and the audit cannot add one', () => {
    const g = game(undefined, [first, second]);
    assert.equal(Object.hasOwn(g.load('seal.json'), 'stop'), false);
    const strict = g.used();
    assert.equal(strict.code, 1, strict.output);
    assert.equal(strict.output, output([], [blocked(first), blocked(second)]));
    const named = g.used('--stop', 'Stop 2');
    assert.equal(named.code, 1, named.output);
    assert.equal(named.output, output([],
        ['the seal names no stop as the release stop, not "Stop 2"', blocked(first), blocked(second)]));
    const refused = copy(g);
    assert.equal(refused.code, 2, refused.output);
    assert.equal(refused.output, `release: ${blocked(first)}\n${blocked(second)}\n`);
    assert.deepEqual(g.load('moves.json'), []);
});

test('a temporary take marked as a stand-in passes at Stop 2 and is listed in the receipt', () => {
    const g = game('Stop 2');
    temporaryTake(g, { standIn: true });
    const strict = g.used();
    assert.equal(strict.code, 0, strict.output);
    assert.equal(strict.output, output([standIn('Stop 2')], []));
    const copied = copy(g);
    assert.equal(copied.code, 0, copied.output);
    assert.deepEqual(receipt(g).standIns, [take]);
});

test('an unmarked temporary take blocks at Stop 2, and a mark never excuses a take that does not check out', () => {
    for (const mark of [{}, { standIn: false }, { standIn: 'true' }, { standIn: 1 }]) {
        const g = game('Stop 2');
        temporaryTake(g, mark);
        const strict = g.used();
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([], [unmarked]));
        assert.equal(copy(g).code, 2);
    }
    const g = game('Stop 2');
    temporaryTake(g, { standIn: true });
    const markers = g.load('../game/content/voice/temporary/markers.json');
    g.put('content/voice/temporary/markers.json', { [take]: { ...markers[take], text: markers[take].text.slice(1) } });
    assert.equal(g.used().output, output([], [noRecording]));
    g.put('content/voice/temporary/markers.json', markers);
    assert.equal(g.used().output, output([standIn('Stop 2')], []));
});

test('any temporary take blocks at Stop 3 and later, at Stop 1 and with no stop; only Stop 2 takes a stand-in', () => {
    for (const stop of ['Stop 2', 'Stop 1', 'Stop 3', 'Preview sitting 1', 'Preview sitting 2', 'Stop 4', 'Stop 5', undefined]) {
        const g = game(stop);
        temporaryTake(g, { standIn: true });
        const strict = g.used();
        if (stop === 'Stop 2') {
            assert.equal(strict.code, 0, strict.output);
            continue;
        }
        assert.equal(strict.code, 1, strict.output);
        assert.equal(strict.output, output([], [noRecording]), stop);
        const refused = copy(g);
        assert.equal(refused.code, 2, refused.output);
        assert.equal(refused.output, `release: ${noRecording}\n`);
    }
});

const finding = (id, severity) => ({ id, status: 'open', severity });
const roughSpot = finding('fixture-rough', 'noticeable rough spot');

test('an open noticeable rough spot is listed in the receipt at Stop 2 and blocks at Stop 3', () => {
    const g = game('Stop 2');
    g.evidence.findings.push(roughSpot, { ...finding('fixture-fixed', 'must fix'), status: 'resolved', resolution: 'fixture' });
    g.save();
    const copied = copy(g);
    assert.equal(copied.code, 0, copied.output);
    assert.ok(copied.output.endsWith('release: listed, not blocking at Stop 2: noticeable rough spot: fixture-rough\n'),
        copied.output);
    const proof = receipt(g);
    assert.deepEqual(proof.roughSpots, [roughSpot]);
    assert.deepEqual(proof.findings, g.evidence.findings);
    for (const stop of ['Stop 3', 'Preview sitting 1', 'Stop 5', 'Stop 1', undefined]) {
        const later = game(stop);
        later.evidence.findings.push({ ...roughSpot, severity: 'Noticeable rough spot' });
        later.save();
        const refused = copy(later);
        assert.equal(refused.code, 1, refused.output);
        assert.equal(refused.output, 'release: Noticeable rough spot: fixture-rough\n', stop);
        assert.deepEqual(later.load('moves.json'), []);
    }
});

test('an open must-fix finding still blocks at Stop 2, as do blocks-play and confuses', () => {
    const g = game('Stop 2');
    g.evidence.findings.push(roughSpot, finding('fixture-must', 'must fix'), finding('fixture-play', 'blocks play'),
        finding('fixture-confuses', 'confuses'));
    g.save();
    const refused = copy(g);
    assert.equal(refused.code, 1, refused.output);
    assert.equal(refused.output,
        'release: must fix: fixture-must\nrelease: blocks play: fixture-play\nrelease: confuses: fixture-confuses\n');
    assert.deepEqual(g.load('moves.json'), []);
    g.evidence.findings.splice(1);
    g.save();
    assert.equal(copy(g).code, 0);
});
