#!/usr/bin/env node
// From the game root, with WILDSKY_PROOF set as for release.mjs:
//   node tools/direction/evidence.mjs list|write RUNS
// RUNS contains defaults.json, --stand/live-1.json (and three siblings),
// live-1.json ... live-10.json, reviews/ID.json, runner.json, observer/
// {observer-evidence,report}.json, freshPlay.json and findings.json.
// The blind rig's archive belongs beside seal.json, where strict hashes it.
// list inventories the inputs. Only write audits and publishes the candidate.
import { createHash } from 'node:crypto';
import {
    copyFileSync, cpSync, createReadStream, lstatSync, mkdirSync, mkdtempSync,
    readFileSync, realpathSync, rmSync, writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { audit, manifest, proofDir, releaseRecords, text } from './used.mjs';

function json(file) {
    const content = readFileSync(file, 'utf8');
    try { return JSON.parse(content); }
    catch { throw Error('invalid JSON in ' + file); }
}
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const data = x => text(x) || Number.isFinite(x) || typeof x === 'boolean'
    || (x !== null && typeof x === 'object' && Object.values(x).some(data));
const reading = x => object(x) && data(x);
const someRows = (rows, valid) => Array.isArray(rows) && rows.length > 0 && rows.every(valid);
const variants = ['--stand', '--steer', '--stand-proposed', '--steer-proposed'];
const proofFiles = new Set(['seal.json', 'evidence.json', 'moves.json', 'moves.pending',
    'gate.json', 'approval.json', 'site.json', 'runner.json', 'waivers.json']);

function need(condition, why) {
    if (!condition) throw Error(why);
}

function plain(file) {
    const info = lstatSync(file, { bigint: true });
    need(info.isFile() && info.nlink === 1n && info.size > 0n && realpathSync(file) === file,
        'expected a nonempty plain file without links');
    return info;
}

// Keep the assignment tied to its file. Strict compares the actual identities.
function review(row, spec) {
    const { id, maker, checker, watcher, observation } = row;
    need(id === spec.id, 'review for another check');
    need(maker && checker, 'missing maker or checker');
    if (!spec.live) return { maker, checker };
    need(watcher, 'missing watcher');
    need(text(observation) && observation.trim() !== spec.watcher?.trim(),
        'missing observation or copied watcher prompt');
    return { maker, checker, watcher, observation };
}

// Match the literal command recorded by checks/default_checks.mjs. The run
// may come from a separate checkout, so use its recorded game directory.
function registeredCommand(template, game) {
    // Without a recorded workspace only the exact registered text can match.
    if (game === undefined) return template;
    need(text(game) && isAbsolute(game), 'invalid defaults game directory');
    const quote = value => /^[A-Za-z0-9_./:=@%+-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
    const root = quote(join(homedir(), 'Code/nerdy-games/library'));
    const library = quote(process.env.NEW_GAME_LIBRARY_CMD || join(homedir(), '.local/bin/library'));
    const args = {
        library: library + ' --root ' + root,
        library_root: root,
        skills: quote(process.env.NEW_GAME_SKILLS_DIR || join(homedir(), '.claude/skills')),
        game: quote(template.includes('{skills}/build-checks/') ? join(game, 'test') : game)
    };
    return template.replace(/\{(\w+)\}/g, (_, key) => args[key]);
}

function defaultResult(defaults, definition, afterSeal, build) {
    const row = defaults?.byId.get(definition.id);
    need(row, 'did not run');
    need(['PASS', 'FAIL'].includes(row.state), 'skipped or incomplete default result');
    const pass = row.state === 'PASS';
    if (definition.kind === 'look') {
        const report = row.report;
        need(report && !row.runs, 'missing independent look report');
        need(afterSeal(report.at) <= defaults.at, 'look report newer than defaults.json');
        // default_checks uses NUL between path and digest. The seal uses a space.
        need(report.subject?.config?.build === build && report.subject.fingerprint === build,
            'look judged another build');
        need(report.check === row.id && report.verdict === (pass ? 'pass' : 'fail')
            && text(report.by) && someRows(report.evidence, text), 'missing or inconsistent look report');
    } else {
        // A failing script stops at the first nonzero exit. A pass needs every command.
        need(!row.report && someRows(row.runs, run => text(run?.cmd) && Number.isInteger(run.status))
            && row.runs.length <= definition.run.length && (!pass || row.runs.length === definition.run.length)
            && row.runs.slice(0, -1).every(run => run.status === 0)
            && (row.runs.at(-1).status === 0) === pass, 'missing or inconsistent command results');
        for (const [i, { cmd }] of row.runs.entries()) {
            need(!/[;&|`$<>\r\n]/.test(cmd) && cmd === registeredCommand(definition.run[i], defaults.game),
                'unregistered command or shell chaining at run ' + (i + 1));
        }
    }
    return { status: pass ? 'pass' : 'fail', result: row };
}

// play.mjs withControl counts a passing run with a slow empty page, but
// never one with a hidden page, no intervals or invalid frame times.
function validControl(control) {
    if (control?.visible !== true) return false;
    const { intervals, under17, under20, settled, times } = control;
    if (!Number.isInteger(intervals) || intervals <= 0 || typeof settled !== 'boolean'
        || !Number.isFinite(under17) || !Number.isFinite(under20)
        || under17 < 0 || under17 > under20 || under20 > 1) return false;
    if (times === undefined) return true;
    if (!Array.isArray(times) || times.length !== intervals + 1 || !times.every(Number.isFinite)) return false;
    const dt = times.slice(1).map((t, i) => t - times[i]);
    return dt.every(ms => Number.isFinite(ms) && ms > 0)
        && under17 === dt.filter(ms => ms < 17).length / intervals
        && under20 === dt.filter(ms => ms < 20).length / intervals;
}

function runnerRecord(row) {
    need(someRows(row.visits, text) && someRows(row.captions, text)
        && someRows(row.sheets, s => text(s?.part) && text(s.visit) && someRows(s.bindings, text))
        && someRows(row.events, reading), 'missing visits, caption IDs, sheets, bindings or events');
    return row; // Strict checks these against every sheet and recording.
}

const severity = level => text(level) && level.trim().toLowerCase().replace('-', ' ');
function findingsRecord(row) {
    need(text(row.standardsVersion), 'missing standardsVersion');
    need(Array.isArray(row.findings), 'missing findings list');
    for (const finding of row.findings) {
        need(text(finding?.id) && ['blocks play', 'confuses', 'must fix', 'noticeable rough spot']
            .includes(severity(finding.severity)) && ['open', 'resolved'].includes(finding.status),
        'unknown or incomplete finding');
        need(finding.status !== 'resolved' || text(finding.resolution), 'missing resolution for ' + finding.id);
    }
    return row;
}

// Strict resolves the sites recorded in the ledger by absolute path and scans
// the proof's parent. Keep the same parent, and copy only what audit reads.
// Never follow a link or turn a linked receipt hash into a trusted plain file.
async function preflight(proof, body, capture) {
    const scratch = mkdtempSync(proof + '.audit-');
    const records = releaseRecords(scratch);
    function copy(source, target) {
        if (!lstatSync(source, { throwIfNoEntry: false })) return;
        cpSync(source, target, { recursive: true, filter(file) {
            const stat = lstatSync(file);
            need(stat.isDirectory() || (stat.isFile() && stat.nlink === 1), 'unexpected link or special file: ' + file);
            return true;
        } });
    }
    try {
        mkdirSync(records, { mode: 0o700 });
        try {
            for (const name of ['seal.json', capture]) copyFileSync(join(proof, name), join(scratch, name));
            for (const name of ['moves.json', 'moves.pending', 'receipts', 'waivers.json']) copy(join(proof, name), join(scratch, name));
            copy(releaseRecords(proof), records);
            writeFileSync(join(scratch, 'evidence.json'), body, { flag: 'wx', mode: 0o600 });
            // Match used.mjs --stage strict, including recorded check failures.
            const { problems, failed } = await audit(scratch, 'strict');
            const blocking = [...problems, ...failed];
            need(!blocking.length, 'strict audit: ' + blocking.join('\n'));
        } finally {
            rmSync(records, { recursive: true });
        }
    } finally {
        rmSync(scratch, { recursive: true });
    }
}

async function collect(mode, runs) {
    const proof = proofDir();
    const output = join(proof, 'evidence.json');
    const sealPath = join(proof, 'seal.json');
    const dist = resolve('dist');
    need(proof !== dist && !proof.startsWith(dist + sep) && !dist.startsWith(proof + sep),
        'proof must be outside dist');
    const sealTime = plain(sealPath).mtimeNs;
    const nowNs = () => BigInt(Date.now()) * 1000000n;
    need(sealTime <= nowNs(), 'seal.json modified in the future');
    const { version, sourceCommit, sealedAt, site } = json(sealPath);
    const fingerprint = site?.fingerprint;
    const start = Date.parse(sealedAt);
    need(version === 1 && text(sourceCommit) && /^[a-f0-9]{40}$/.test(sourceCommit)
        && text(sealedAt) && start <= Date.now() && text(fingerprint) && /^[a-f0-9]{64}$/.test(fingerprint), 'invalid seal');
    const { compareSite } = await manifest();
    need(lstatSync(dist).isDirectory() && site.files.some(f => f.path === 'index.html' && f.size)
        && compareSite(site, dist).ok, 'dist does not match the sealed fingerprint');

    const registry = json('checks/registry.json');
    const specs = registry.checks;
    const config = json('test/checks/default-checks.json');
    const defaults = new Map(config.checks.map(check => [check.id, check]));
    need(registry.version === 1 && registry.defaults === '0.4.0' && specs.length === 26
        && config.list.version === registry.defaults && defaults.size === 16
        && new Set(specs.map(s => s.id)).size === specs.length
        && specs.every(s => text(s.id) && /^[\w-]+$/.test(s.id) && (s.live === undefined) === defaults.has(s.id))
        && Array.from({ length: 10 }, (_, i) => i + 1).every(n =>
            specs.some(s => s.live === n && s.id === 'live-' + n)), 'expected 16 defaults and 10 live checks');

    const files = new Map([[sealPath, sealTime]]);
    function afterSeal(value) {
        const time = text(value) && Date.parse(value);
        need(time && time > start && time <= Date.now(), 'stale or invalid run time');
        return time;
    }
    function fresh(file) {
        const time = plain(file).mtimeNs;
        need(time > sealTime && time > BigInt(start) * 1000000n, 'input not newer than the seal');
        need(time <= nowNs(), 'input modified in the future');
        files.set(file, time);
    }

    // Collect all gaps in one pass. Nothing on disk is changed by validation.
    let gaps = 0;
    function inspect(label, get) {
        try {
            const result = get();
            if (mode === 'list') console.log('present ' + label + (result?.status ? ' ' + result.status : ''));
            return result;
        } catch (error) {
            gaps++;
            console.error('missing or invalid ' + label + ' — ' + error.message);
        }
    }
    function metadata(row, wrapper = false) {
        need(object(row), 'expected a JSON object');
        if (!wrapper || 'fingerprint' in row) {
            need(row.fingerprint === fingerprint, 'missing or different sealed fingerprint');
        }
        if ('sourceCommit' in row) need(row.sourceCommit === sourceCommit, 'different source commit');
        if ('sealedAt' in row) need(row.sealedAt === sealedAt, 'different seal time');
        if ('at' in row) afterSeal(row.at);
    }
    function input(name, check, nested) {
        return inspect(name, () => {
            const file = join(runs, name);
            fresh(file);
            const raw = json(file);
            if (nested) metadata(raw, true);
            const row = nested ? raw[nested] : raw;
            metadata(row);
            return check(row);
        });
    }

    const report = input('defaults.json', row => {
        const at = afterSeal(row.at);
        need(row.full === true && row.list?.version === registry.defaults && Array.isArray(row.results),
            'need default_checks.mjs --full --json results for the installed version');
        need(row.ok === row.results.every(r => ['PASS', 'SKIP'].includes(r?.state)),
            'inconsistent default verdict');
        const byId = new Map();
        for (const result of row.results) {
            need(defaults.has(result?.id) && !byId.has(result.id), 'unknown or repeated default check');
            byId.set(result.id, result);
        }
        return { byId, at, game: row.game };
    });
    const { fingerprint: defaultFingerprint } = await import(
        join(homedir(), '.claude/skills/build-checks/scripts/defaults/lib.mjs'));
    const build = report && defaultFingerprint(dist);

    function live(spec, variant) {
        const path = join(variant ?? '', spec.id + '.json');
        return input(path, row => {
            need(row.id === spec.id && text(spec.version) && row.version === spec.version, 'wrong live check or version');
            need(['pass', 'fail'].includes(row.status), 'skipped, unsettled or unknown result');
            need(reading(row.result?.reading), 'empty live result');
            const capture = row.result.capture;
            // test/checks/play.mjs attaches capture to every live result.
            need(object(capture), 'missing live capture');
            need(capture.variant === variant, 'wrong windmill route');
            const commit = capture.build?.commit;
            need(text(commit) && /^[a-f0-9]{8,40}$/.test(commit)
                && sourceCommit.startsWith(commit), 'captured a different commit');
            if (spec.live !== 4) need(someRows(row.result.evidence, reading), 'missing measured live evidence');
            if ([3, 6, 8, 10].includes(spec.live)) {
                const control = row.result.captureControl;
                need(text(capture.gpuLoad) && validControl(control),
                    'missing load or simultaneous empty-page measurement');
                need(row.status === 'pass' || control.settled, 'unsettled under load');
            }
            const dock = row.result.reading.dock;
            if (dock?.fingerprint !== undefined) need(dock.fingerprint === fingerprint, 'dock on another fingerprint');
            return { status: row.status, result: row.result };
        });
    }

    const checks = [];
    let motionReader;
    for (const spec of specs) {
        const { id } = spec;
        let outcome;
        if (spec.live === 1) {
            // The four windmill routes override the town hill mentions in named.mjs.
            const town = live(spec);
            const routes = variants.map(v => live(spec, v));
            if (town && routes.every(Boolean)) outcome = {
                status: [town, ...routes].every(r => r.status === 'pass') ? 'pass' : 'fail',
                result: { town, routes }
            };
        } else if (spec.live) outcome = live(spec);
        else outcome = inspect(id, () => defaultResult(report, defaults.get(id), afterSeal, build));

        if (spec.live === 4) motionReader = inspect('live-4 motion-reader results', () => {
            const results = outcome?.result.evidence;
            need(someRows(results, track => text(track?.id) && text(track.kind)
                && Number.isInteger(track.samples) && track.samples > 0), 'missing motion-reader results');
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
        need(row.mismatchCount === 0 && Array.isArray(row.mismatches) && row.mismatches.length === 0,
            'observer mismatches or missing mismatch data');
        need(observer && text(row.run) && row.run === observer.run && row.counts?.pairs === observer.pairs.length,
            'incomplete or unrelated observer pairs');
    });
    const freshPlay = input('freshPlay.json', row => {
        const name = row.capture?.file;
        need(text(name) && /^[\w.-]+$/.test(name) && !['.', '..'].includes(name)
            && /^[a-f0-9]{64}$/.test(row.capture.sha256), 'missing capture basename or SHA-256');
        need(!proofFiles.has(name.toLowerCase()), 'reserved proof file cannot be a capture');
        return row;
    }, 'freshPlay');
    if (freshPlay) {
        const { file, sha256 } = freshPlay.capture;
        const path = join(proof, file);
        // For write, strict hashes the scratch copy of this file.
        if (inspect(path, () => { fresh(path); return true; }) && mode === 'list') {
            const hash = createHash('sha256');
            for await (const chunk of createReadStream(path)) hash.update(chunk);
            inspect('fresh-play capture SHA-256', () => need(hash.digest('hex') === sha256, 'capture changed'));
        }
    }
    const record = input('findings.json', findingsRecord);
    if (gaps) throw Error(gaps + ' missing or invalid inputs. No evidence written.');
    need(checks.length === specs.length, 'missing registered results');
    const { standardsVersion, findings } = record;
    const evidence = { version, sourceCommit, sealedAt, fingerprint, standardsVersion,
        checks, runner, motionReader, observer, freshPlay, findings };
    const failures = checks.filter(c => c.status === 'fail');
    const open = findings.filter(f => f.status === 'open');
    const issues = [...failures, ...open].map(row => row.id);
    if (issues.length) console.log('Failed checks or open findings: ' + issues.join(', '));
    if (mode === 'list') return;
    for (const finding of open) need(severity(finding.severity) !== 'blocks play', 'blocks play: ' + finding.id);
    const body = JSON.stringify(evidence) + '\n';
    await preflight(proof, body, freshPlay.capture.file);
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
