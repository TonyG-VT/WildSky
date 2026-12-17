#!/usr/bin/env node
// From the game root, with WILDSKY_PROOF set as for release.mjs:
//   node tools/direction/evidence.mjs list|write RUNS
// RUNS contains defaults.json, --stand/live-1.json (and three siblings),
// live-2.json ... live-10.json, reviews/ID.json, runner.json, observer/
// {observer-evidence,report}.json, freshPlay.json and findings.json.
// The blind rig's archive belongs beside seal.json, where strict hashes it.
// Only write creates a file. A complete failed run is evidence of failure.
import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { marked } from './markers.mjs';
import { manifest, proofDir, text } from './used.mjs';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const data = x => text(x) || Number.isFinite(x) || typeof x === 'boolean'
    || (x !== null && typeof x === 'object' && Object.values(x).some(data));
const reading = x => object(x) && data(x);
const someRows = (rows, valid) => Array.isArray(rows) && rows.length > 0 && rows.every(valid);
const variants = ['--stand', '--steer', '--stand-proposed', '--steer-proposed'];

function need(condition, why) {
    if (!condition) throw Error(why);
}

function plain(file) {
    const info = lstatSync(file, { bigint: true });
    need(info.isFile() && info.nlink === 1n && info.size > 0n && realpathSync(file) === file,
        'expected a nonempty plain file without links');
    return info;
}

// Match used.mjs. Either a common AI or a common job makes it a self-grade.
function review(row, spec) {
    const key = value => {
        need(text(value) && !/[^A-Za-z0-9. -]/.test(value), 'missing or invalid AI or job name');
        return value.trim().replace(/ +/g, ' ').toUpperCase();
    };
    const { id, maker, checker, watcher, observation } = row;
    need(id === spec.id, 'review for another check');
    for (const role of spec.live ? ['checker', 'watcher'] : ['checker']) {
        need(row[role], 'missing ' + role);
        for (const field of ['ai', 'job']) {
            need(key(maker?.[field]) !== key(row[role][field]), role + ' self-graded (' + field + ')');
        }
    }
    if (!spec.live) return { maker, checker };
    need(text(observation) && observation.trim() !== spec.watcher?.trim(),
        'missing observation or copied watcher prompt');
    return { maker, checker, watcher, observation };
}

function defaultResult(row, afterSeal) {
    need(row, 'did not run');
    need(['PASS', 'FAIL'].includes(row.state), 'skipped or incomplete default result');
    const pass = row.state === 'PASS';
    if (row.report) {
        const report = row.report;
        afterSeal(report.at);
        need(report.check === row.id && report.verdict === (pass ? 'pass' : 'fail')
            && text(report.by) && someRows(report.evidence, text), 'missing or inconsistent look report');
    } else {
        need(someRows(row.runs, run => text(run?.cmd) && Number.isInteger(run.status))
            && row.runs.every(run => run.status === 0) === pass, 'missing or inconsistent command results');
    }
    return { status: pass ? 'pass' : 'fail', result: row };
}

function runnerRecord(row) {
    need(someRows(row.visits, text) && someRows(row.captions, text)
        && someRows(row.sheets, s => text(s?.part) && text(s.visit) && someRows(s.bindings, text))
        && someRows(row.events, reading), 'missing visits, caption IDs, sheets, bindings or events');
    const parts = json('content/story/run.json').parts.filter(part => !marked(part));
    for (const { id } of parts) {
        need(row.visits.includes(id), 'missing runner visit ' + id);
        const sheet = json('content/story/beats/' + id + '.json');
        for (const scene of sheet.visits ?? [sheet]) {
            const matches = row.sheets.filter(s => s.part === id && s.visit === scene.visit);
            const name = id + '/' + scene.visit;
            need(matches.length === 1, 'missing or repeated runner sheet ' + name);
            const bound = matches[0].bindings;
            need((scene.beats ?? []).every(beat => bound.includes(beat.id)), 'missing runner binding ' + name);
            need(row.events.some(event => event.kind === 'beat.enter' && event.part === id
                && event.visit === scene.visit && bound.includes(event.beat)), 'no bound beat.enter for ' + name);
        }
    }
    return row;
}

function findingsRecord(row) {
    const current = json('standards/current.json').version;
    need(text(current) && /^[\w-][\w.-]*$/.test(current) && row.standardsVersion === current
        && json('standards/' + current + '/manifest.json').version === current, 'missing or stale standardsVersion');
    need(Array.isArray(row.findings), 'missing findings list');
    for (const finding of row.findings) {
        const level = finding?.severity;
        need(text(finding?.id) && text(level) && ['blocks play', 'confuses', 'must fix', 'noticeable rough spot']
            .includes(level.trim().toLowerCase().replace('-', ' ')) && ['open', 'resolved'].includes(finding.status),
        'unknown or incomplete finding');
        need(finding.status !== 'resolved' || text(finding.resolution), 'missing resolution for ' + finding.id);
    }
    return row;
}

async function collect(mode, runs) {
    const proof = proofDir();
    const output = join(proof, 'evidence.json');
    const sealPath = join(proof, 'seal.json');
    const dist = resolve('dist');
    need(proof !== dist && !proof.startsWith(dist + sep) && !dist.startsWith(proof + sep),
        'proof must be outside dist');
    const sealTime = plain(sealPath).mtimeNs;
    const { version, sourceCommit, sealedAt, site } = json(sealPath);
    const fingerprint = site?.fingerprint;
    const start = Date.parse(sealedAt);
    need(version === 1 && /^[a-f0-9]{40}$/.test(sourceCommit) && start <= Date.now()
        && /^[a-f0-9]{64}$/.test(fingerprint), 'invalid seal');
    const { compareSite } = await manifest();
    need(lstatSync(dist).isDirectory() && site.files.some(f => f.path === 'index.html' && f.size)
        && compareSite(site, dist).ok, 'dist does not match the sealed fingerprint');

    const registry = json('checks/registry.json');
    const specs = registry.checks;
    const defaults = specs.filter(s => s.live === undefined).map(s => s.id);
    need(registry.version === 1 && registry.defaults === '0.4.0' && specs.length === 26
        && defaults.length === 16 && new Set(specs.map(s => s.id)).size === specs.length
        && specs.every(s => /^[\w-]+$/.test(s.id))
        && Array.from({ length: 10 }, (_, i) => i + 1).every(n =>
            specs.some(s => s.live === n && s.id === 'live-' + n)), 'expected 16 defaults and 10 live checks');

    const files = new Map([[sealPath, sealTime]]);
    const afterSeal = value => need(Date.parse(value) > start && Date.parse(value) <= Date.now(),
        'stale or invalid run time');
    function fresh(file) {
        const time = plain(file).mtimeNs;
        need(time > sealTime && time > BigInt(start) * 1000000n, 'input not newer than the seal');
        files.set(file, time);
    }

    // Collect all gaps in one pass. Nothing on disk is changed by validation.
    let gaps = 0;
    function inspect(label, get) {
        try {
            const result = get();
            if (mode === 'list') console.log('present ' + label);
            return result;
        } catch (error) {
            gaps++;
            console.error('missing or invalid ' + label + ' — ' + error.message);
        }
    }
    function input(name, check, unwrap = x => x) {
        return inspect(name, () => {
            const file = join(runs, name);
            fresh(file);
            const row = unwrap(json(file));
            need(row?.fingerprint === fingerprint, 'missing or different sealed fingerprint');
            if ('sourceCommit' in row) need(row.sourceCommit === sourceCommit, 'different source commit');
            if ('sealedAt' in row) need(row.sealedAt === sealedAt, 'different seal time');
            if ('at' in row) afterSeal(row.at);
            return check(row);
        });
    }

    const report = input('defaults.json', row => {
        afterSeal(row.at);
        need(row.full === true && Array.isArray(row.results), 'need default_checks.mjs --full --json results');
        const byId = new Map();
        for (const result of row.results) {
            need(defaults.includes(result?.id) && !byId.has(result.id), 'unknown or repeated default check');
            byId.set(result.id, result);
        }
        return byId;
    });

    function live(spec, variant) {
        const path = join(variant ?? '', spec.id + '.json');
        return input(path, row => {
            need(row.id === spec.id && row.version === spec.version, 'wrong live check or version');
            need(['pass', 'fail'].includes(row.status), 'skipped, unsettled or unknown result');
            need(reading(row.result?.reading), 'empty live result');
            const capture = row.result.capture;
            need(capture?.variant === variant, 'wrong windmill route');
            if (capture?.build || variant) need(/^[a-f0-9]{8,40}$/.test(capture?.build?.commit)
                && sourceCommit.startsWith(capture.build.commit), 'captured a different commit');
            return { status: row.status, result: row.result };
        });
    }

    const checks = [];
    let motionReader;
    for (const spec of specs) {
        const { id } = spec;
        let outcome;
        if (spec.live === 1) {
            const routes = variants.map(v => live(spec, v));
            if (routes.every(Boolean)) outcome = {
                status: routes.every(r => r.status === 'pass') ? 'pass' : 'fail', result: { routes }
            };
        } else if (spec.live) outcome = live(spec);
        else outcome = inspect(id, () => defaultResult(report?.get(id), afterSeal));

        if (spec.live === 4) motionReader = inspect('live-4 motion-reader results', () => {
            const results = outcome?.result.evidence;
            need(someRows(results, reading), 'missing motion-reader results');
            return { fingerprint, results };
        });
        const people = input('reviews/' + id + '.json', row => review(row, spec));
        if (outcome && people) checks.push({ id, fingerprint, ...outcome, ...people });
    }

    const runner = input('runner.json', runnerRecord);
    const observer = input('observer/observer-evidence.json', row => {
        need(someRows(row.pairs, pair => reading(pair?.observed) && reading(pair?.game)), 'missing observer pairs');
        return row;
    });
    input('observer/report.json', row => {
        need(row.mismatchCount === 0, 'observer mismatches or missing mismatch count');
        need(observer && text(row.run) && row.run === observer.run && row.counts?.pairs === observer.pairs.length,
            'incomplete or unrelated observer pairs');
    });
    const freshPlay = input('freshPlay.json', row => {
        const name = row.capture?.file;
        need(text(name) && /^[\w.-]+$/.test(name) && !['.', '..'].includes(name)
            && /^[a-f0-9]{64}$/.test(row.capture.sha256), 'missing capture basename or SHA-256');
        return row;
    }, row => row?.freshPlay);
    if (freshPlay) {
        const { file, sha256 } = freshPlay.capture;
        const path = join(proof, file);
        if (inspect(path, () => { fresh(path); return true; })) {
            const hash = createHash('sha256');
            for await (const chunk of createReadStream(path)) hash.update(chunk);
            inspect('fresh-play capture SHA-256', () => need(hash.digest('hex') === sha256, 'capture changed'));
        }
    }
    const record = input('findings.json', findingsRecord);
    if (gaps) throw Error(gaps + ' missing or invalid inputs. No evidence written.');
    const { standardsVersion, findings } = record;
    const evidence = { version, sourceCommit, sealedAt, fingerprint, standardsVersion,
        checks, runner, motionReader, observer, freshPlay, findings };
    const failures = checks.filter(c => c.status === 'fail').map(c => c.id);
    const open = findings.filter(f => f.status === 'open').map(f => f.id);
    if (failures.length || open.length) console.log('Release blocked by ' + [...failures, ...open].join(', '));
    if (mode === 'list') return;
    const body = JSON.stringify(evidence) + '\n';
    for (const [path, time] of files) need(plain(path).mtimeNs === time, 'changed during collection: ' + path);
    writeFileSync(output, body, { flag: 'wx', mode: 0o600 });
    console.log('Wrote ' + output + ' for ' + fingerprint);
}

try {
    const [mode, folder] = process.argv.slice(2);
    need(['list', 'write'].includes(mode) && text(folder) && process.argv.length === 4,
        'usage: node tools/direction/evidence.mjs list|write RUNS');
    await collect(mode, resolve(folder));
} catch (error) {
    console.error('evidence: ' + error.message);
    process.exitCode = 2;
}
