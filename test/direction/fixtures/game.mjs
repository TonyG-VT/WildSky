// Minimal proof contract. All sites and results are synthetic, including the gate
// statuses. Nothing in this fixture starts a game, a real gate or another Git repo.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../../..');
const skills = join(homedir(), '.claude/skills');
const manifest = join(skills, 'build-checks/scripts/site_manifest.mjs');
const { sha256 } = await import(pathToFileURL(manifest));
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const hash = path => sha256(readFileSync(path));
const defaults = read(join(skills, 'new-game/default-checks.json'));
const sourceCommit = sha256('fixture source').slice(0, 40);
const gameGate = read(join(root, 'gate.json'));
const usedTool = join(root, 'tools/direction/used.mjs');
const releaseTool = pathToFileURL(join(root, 'tools/direction/release.mjs'));
// The tools read the release stops from the sample plan, never the approved one (fixtures/sample-plan.mjs).
const samplePlan = ['--import', new URL('./sample-plan.mjs', import.meta.url).href];

export function game(move = 'copy') {
    const base = realpathSync(mkdtempSync(join(process.env.WILDSKY_TEST_DIR || tmpdir(), 'wildsky-')));
    const cwd = join(base, 'game');
    const proof = join(base, 'proof');
    const target = join(base, 'target');
    const put = (path, value) => {
        const file = resolve(cwd, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    };
    const record = (name, value) => put(join(proof, name), value);
    const load = name => read(join(proof, name));
    function run(...args) {
        const child = spawnSync(process.execPath, args, {
            cwd, encoding: 'utf8', env: { ...process.env, WILDSKY_PROOF: proof }
        });
        assert.ifError(child.error);
        assert.equal(child.signal, null);
        return { code: child.status, output: child.stdout + child.stderr };
    }
    // Only the clean Git identity is supplied by the fixture. Run the real command
    // handler in a child so cwd, exit status and messages match command-line use.
    function release(...args) {
        return run(...samplePlan, '--input-type=module', '-e', `
            import { release } from '${releaseTool.href}';
            process.exitCode = await release(process.argv.slice(1), () => '${sourceCommit}');
        `, ...args);
    }
    const used = (...args) => run(...samplePlan, usedTool, ...args);
    const before = join(base, 'original.json');
    function verify(file = before) {
        const result = run(manifest, 'verify', target, file);
        assert.equal(result.code, 0, result.output);
        assert.match(result.output, /site_manifest: matches/);
        return result.output.trim();
    }

    put('dist/index.html', '<!doctype html>');
    put('dist/assets/site.js', 'void 0;');
    put(join(target, 'index.html'), 'previous');
    put(join(target, 'assets/old.js'), 'void 1;');
    const original = run(manifest, 'write', target, before);
    assert.equal(original.code, 0, original.output);

    const sheet = {
        format: 'wildsky/beats@1', part: 'ferry', visit: 'greeting',
        first: 'Meet', beats: [{ id: 'Meet', incoming: [], next: 'Greet' }, { id: 'Greet', incoming: ['Meet'] }],
        lines: { '1.01': { caption: '1.01' } }
    };
    const runSheet = { format: 'aetherwild/story-run/1', parts: [{ id: 'ferry' }] };
    const registry = {
        version: 1, defaults: '0.4.0',
        checks: [
            ...defaults.checks.map(({ id }) => ({ id, file: 'default_checks.mjs' })),
            ...Array.from({ length: 10 }, (_, i) => ({ id: 'live-' + (i + 1), live: i + 1, file: 'live.mjs' }))
        ]
    };
    const citation = { words: 'The fixture framing passes.', time: '1 Jan, about 1:00 AM', file: 'fixture-words.md' };
    const standard = { id: 'framing', check: 'live-1', field: 'beats.camera', studyCards: ['fixture-card'],
        status: 'kept', citation };
    const standards = { version: 'v1', standards: [standard] };
    put('gate.json', gameGate);
    put('content/story/run.json', runSheet);
    put('content/story/beats/ferry.json', sheet);
    put('content/story/caption-recordings.json', { '1.01': '1.01' });
    put('checks/registry.json', registry);
    put('checks/default_checks.mjs', 'export {};');
    put('checks/live.mjs', 'export {};');
    put('standards/current.json', { version: 'v1', kept: ['framing'] });
    put('standards/v1/manifest.json', standards);
    put('fixture-card', 'fixture study card');
    put('fixture-words.md', '- 1 Jan, about 1:00 AM: "Not yet."\n- 1 Jan, about 1:00 AM (fixture): "The fixture framing passes. Next."\n'
        + '- 1 Jan, about 2:00 AM: "The fixture framing passes."\n  - Claude\'s note: 1 Jan, about 3:00 AM, the fixture framing is fine.\n'
        + '    - So on 1 Jan, about 3:00 AM it counts as passed.\n- 1 Jan, about 4:00 AM (asked "Fixture framing: pass it, or fix it?"): "Fix it."\n'
        + '- Question: 1 Jan, about 5:00 AM, does the framing pass?\n  - Answer: "Not yet."\n');
    const sealed = release('seal');
    assert.equal(sealed.code, 0, sealed.output);
    const seal = load('seal.json');
    const { fingerprint } = seal.site;
    const gate = {
        config: join(cwd, 'gate.json'), cwd, quick: false, only: null, at: new Date().toISOString(),
        results: gameGate.steps.map(({ name }) => ({ name, status: 'passed', seconds: 1 })),
        verdict: 'gate: green'
    };
    const capture = 'fixture capture';
    record('capture.bin', capture);
    record('moves.json', []);
    const evidence = {
        version: 1, standardsVersion: 'v1', sourceCommit, fingerprint, sealedAt: seal.sealedAt,
        runner: {
            fingerprint, visits: ['ferry'], captions: ['1.01'],
            sheets: [{ part: 'ferry', visit: 'greeting', bindings: ['Meet', 'Greet'] }],
            events: ['Meet', 'Greet'].map(beat => ({ kind: 'beat.enter', part: 'ferry', visit: 'greeting', beat }))
        },
        checks: registry.checks.map(({ id, live }) => ({
            id, fingerprint, status: 'pass', result: { samples: 1 },
            maker: { ai: 'fixture-a', job: 'build' }, checker: { ai: 'fixture-b', job: 'measure' },
            ...live && { watcher: { ai: 'fixture-c', job: 'look' }, observation: 'fixture observation' }
        })),
        motionReader: { fingerprint, results: [{ samples: 1 }] },
        observer: { fingerprint, pairs: [{ observed: { frame: 1 }, game: { frame: 1 } }] },
        freshPlay: { fingerprint, capture: { file: 'capture.bin', sha256: sha256(capture) } },
        findings: []
    };
    const approval = {
        version: 1, decision: 'approve move', decisionId: 'fixture-1', approvedBy: 'fixture approver',
        source: 'fixture decision record', approvedAt: new Date().toISOString(), sourceCommit, fingerprint, move, target
    };
    function save() {
        record('runner.json', evidence.runner);
        record('evidence.json', evidence);
        record('gate.json', gate);
        approval.evidenceSha256 = hash(join(proof, 'evidence.json'));
        approval.gateSha256 = hash(join(proof, 'gate.json'));
        record('approval.json', approval);
    }
    save();
    return { used, release, target, proof, put, load, record, save, verify, approval, gate, evidence, seal,
        sheet, runSheet, registry, standards, standard };
}
