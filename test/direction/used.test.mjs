import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { game } from './fixtures/game.mjs';

test('used is the last quick step and runs the wiring tool', () => {
    const { steps } = JSON.parse(readFileSync(new URL('../../gate.json', import.meta.url)));
    assert.deepEqual(steps.filter(s => !s.full).at(-1), { name: 'used', run: [['node', 'tools/direction/used.mjs']] });
    assert.equal(steps.filter(s => s.name === 'used').length, 1);
});

test('complete wiring passes on the sealed bytes', () => {
    const result = game().used();
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 wiring problems/);
});

// Start from complete proof every time. No refusal can ride on an earlier plant.
const plants = [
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
    }]
];

for (const [name, message, plant] of plants) {
    test('used refuses ' + name, () => {
        const g = game();
        plant(g);
        g.save();
        const result = g.used();
        assert.equal(result.code, 1, result.output);
        assert.match(result.output, message);
    });
}
