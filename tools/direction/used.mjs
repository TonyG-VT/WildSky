#!/usr/bin/env node
// node tools/direction/used.mjs from the game root. WILDSKY_PROOF holds the private
// seal, coverage and results, outside the served site. See test/direction/fixtures/game.mjs.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const skills = join(homedir(), '.claude/skills');
export const proofDir = () => resolve(process.env.WILDSKY_PROOF || 'test-results/direction');
export const manifest = () => import(pathToFileURL(join(skills, 'build-checks/scripts/site_manifest.mjs')));
export const text = value => typeof value === 'string' && value.trim().length > 0;
const list = value => Array.isArray(value) ? value : [];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const data = value => text(value) || Number.isFinite(value) || typeof value === 'boolean'
    || (typeof value === 'object' && value !== null && Object.values(value).some(data));
const hasResult = value => object(value) && data(value);
const named = value => text(value?.ai) && text(value?.job);
const same = (a, b) => ['ai', 'job'].some(key => a[key].trim().toLowerCase() === b[key].trim().toLowerCase());

function files(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { recursive: true }).filter(file => lstatSync(join(dir, file)).isFile()).sort();
}

function byId(rows, where, problem, key = 'id') {
    const found = new Map();
    for (const row of list(rows)) {
        const id = row?.[key];
        if (!text(id)) problem(`${where} has an entry without ${key}`);
        else if (found.has(id)) problem(`${where} repeats ${id}`);
        else found.set(id, row);
    }
    return found;
}

// Compare observations from the running game with independent inputs. The runner
// records keys from its code's binding table, never a second list made from the sheet.
function story(read, runner, problem) {
    const key = row => row?.part + '/' + row?.visit;
    const loaded = byId(list(runner?.sheets).map(row => ({ ...row, key: key(row) })), 'runner sheets', problem, 'key');
    // Use the runner's actual event names. Ignore previews, releases and signals.
    const fired = new Map();
    for (const event of list(runner?.events)) {
        if (event?.kind !== 'beat.enter') continue;
        const name = key(event);
        if (!loaded.has(name)) problem(`${name} fired ${event.beat} without a loaded sheet`);
        if (!fired.has(name)) fired.set(name, new Set());
        fired.get(name).add(event.beat);
    }
    if (!Array.isArray(runner?.captions)) problem('missing runner caption IDs');
    const captions = new Set(list(runner?.captions));
    const played = new Set(list(runner?.visits));
    const run = read('content/story/run.json');
    if (run?.format !== 'aetherwild/story-run/1') problem('unknown run.json version');
    const visits = byId(run?.parts, 'run.json', problem);
    if (!visits.size) problem('run.json has no visits');
    for (const id of visits.keys()) if (!played.has(id)) problem(`run.json visit ${id} was not played by the runner`);

    const folder = 'content/story/beats';
    const sheets = files(folder).filter(file => file.endsWith('.json'));
    if (!sheets.length) problem(`${folder}/ has no beat sheets`);
    for (const file of sheets) {
        const sheet = read(join(folder, file));
        const part = sheet?.part;
        if (!text(part) || file !== part + '.json') {
            problem(`${file} must name its part`);
            continue;
        }
        const scenes = byId(sheet.visits ?? [sheet], file, problem, 'visit');
        if (!scenes.size) problem(`${file} has no visits`);
        for (const [visit, scene] of scenes) {
            const name = key({ part, visit });
            if (scene.part !== undefined && scene.part !== part) problem(`${name} names another part`);
            if (scene.format !== undefined && scene.format !== 'wildsky/beats@1') problem(`${name} unknown beat-sheet version`);
            const beats = byId(scene.beats, name, problem);
            if (!beats.size) problem(`${name} has no beats`);
            if (!object(scene.lines)) problem(`${name} missing lines table`);
            for (const [id, line] of Object.entries(scene.lines ?? {})) captions.add(line?.caption ?? id);
            const seen = loaded.get(name);
            if (!seen) {
                problem(`runner did not load ${folder}/${file} visit ${visit}`);
                continue;
            }
            loaded.delete(name);
            const bound = new Set(list(seen.bindings));
            for (const id of beats.keys()) if (!bound.has(id)) problem(`${name} beat ${id} has no binding in code`);
            for (const id of bound) if (!beats.has(id)) problem(`${name} binding ${id} has no sheet beat`);
            if (!fired.has(name)) problem(`${name} has no fired beats`);
            for (const id of fired.get(name) ?? []) {
                if (!beats.has(id)) problem(`${name} fired ${id} but no sheet has that beat`);
            }
        }
    }
    for (const name of loaded.keys()) problem(`runner loaded ${name} without a beat sheet`);

    const map = read('content/story/caption-recordings.json');
    if (!object(map)) problem('caption-to-recording map is missing or invalid');
    else for (const id of captions) {
        if (!text(id) || !Object.hasOwn(map, id) || !text(map[id])) problem(`caption ${id} has no recording ID`);
    }
}

function registry(read, problem) {
    const config = read('checks/registry.json');
    const checks = byId(config?.checks, 'checks/registry.json', problem);
    if (config?.version !== 1 || config?.defaults !== '0.4.0') problem('checks/registry.json needs version 1 and defaults 0.4.0');
    const defaults = read(join(skills, 'new-game/default-checks.json'));
    const expected = byId(defaults?.checks, 'default checks', problem);
    if (defaults?.format !== 'nerdy-default-checks/1' || defaults.version !== '0.4.0' || expected.size !== 16) problem('expected all 16 default checks v0.4.0');
    for (const id of expected.keys()) if (!checks.has(id)) problem(`default check ${id} missing from registry`);

    const scripts = new Set(files('checks').filter(file => /\.(?:[cm]?[jt]sx?|py|sh|zsh|check\.json)$/.test(file)));
    const registered = new Set();
    const live = new Set();
    for (const [id, check] of checks) {
        if (!scripts.has(check.file) || !lstatSync(join('checks', check.file)).size) {
            problem(`check ${id} missing or empty file checks/${check.file}`);
        }
        registered.add(check.file);
        if (check.live !== undefined) {
            if (expected.has(id) || !Number.isInteger(check.live) || check.live < 1 || check.live > 10 || live.has(check.live)) {
                problem(`invalid or repeated live check ${check.live} on ${id}`);
            }
            live.add(check.live);
        }
    }
    for (const file of scripts) if (!registered.has(file)) problem(`checks/${file} missing from registry`);
    for (let n = 1; n <= 10; n++) if (!live.has(n)) problem(`live check ${n} missing from registry`);
    return checks;
}

function standards(read, checks, evidence, problem) {
    const current = read('standards/current.json');
    const version = current?.version;
    if (!text(version) || !/^[\w-][\w.-]*$/.test(version)) return problem('no current standards version');
    const path = `standards/${version}/manifest.json`;
    const doc = read(path);
    if (doc?.version !== version || evidence?.standardsVersion !== version) problem(`expected standards version ${version}`);
    const rows = byId(doc?.standards, path, problem);
    if (!rows.size) problem(`${path} has no standards`);
    if (!Array.isArray(current.kept)) problem('missing Stop 1 kept list');
    for (const id of list(current.kept)) if (!rows.has(id)) problem(`Stop 1 kept ${id} missing from ${path}`);
    for (const [id, row] of rows) {
        if (!checks.has(row.check)) problem(`standard ${id} needs a registered check`);
        if (!text(row.field)) problem(`standard ${id} needs a beat-sheet field`);
        if (!list(row.studyCards).length || !row.studyCards.every(text)) problem(`standard ${id} needs a study card`);
    }
}

function results(checks, evidence, fingerprint, problem, failed) {
    const rows = byId(evidence?.checks, 'check results', problem);
    for (const id of rows.keys()) if (!checks.has(id)) problem(`unregistered result ${id}`);
    for (const [id, check] of checks) {
        const row = rows.get(id);
        if (!row) {
            problem(`check ${id} did not run`);
            continue;
        }
        if (row.fingerprint !== fingerprint) problem(`check ${id} ran on another fingerprint`);
        if (!['pass', 'fail'].includes(row.status)) problem(`check ${id} skipped or unknown result status`);
        if (!hasResult(row.result)) problem(`check ${id} returned nothing`);
        if (!named(row.maker) || !named(row.checker)) problem(`check ${id} missing maker or checker AI and job`);
        else if (same(row.maker, row.checker)) problem(`check ${id} self-graded`);
        if (check.live) {
            if (!named(row.watcher) || !text(row.observation)) problem(`live check ${id} needs a watcher and observation`);
            else if (named(row.maker) && same(row.maker, row.watcher)) problem(`live check ${id} watcher self-graded`);
        }
        if (row.status === 'fail') failed.push(`check ${id} failed`);
    }
}

function coverage(evidence, fingerprint, dir, sha256, problem) {
    for (const key of ['runner', 'motionReader', 'observer', 'freshPlay']) {
        if (!fingerprint || evidence?.[key]?.fingerprint !== fingerprint) problem(`${key} missing for this sealed fingerprint`);
    }
    const motion = list(evidence?.motionReader?.results);
    if (!motion.length || !motion.every(hasResult)) problem('missing motion-reader results');
    const pairs = list(evidence?.observer?.pairs);
    if (!pairs.length || !pairs.every(pair => hasResult(pair?.observed) && hasResult(pair?.game))) problem('missing observer pairs');
    const capture = evidence?.freshPlay?.capture;
    if (!text(capture?.file) || !/^[\w.-]+$/.test(capture.file)) return problem('missing fresh-play capture');
    const file = join(dir, capture.file);
    if (!existsSync(file) || !lstatSync(file).isFile() || !lstatSync(file).size || sha256(readFileSync(file)) !== capture.sha256) {
        problem(`fresh-play capture missing, empty or changed: ${capture.file}`);
    }
}

// A move is an independent record. Deleting a receipt cannot make that move disappear.
function receipts(dir, read, sha256, problem) {
    const log = read(join(dir, 'moves.json'));
    if (!Array.isArray(log)) return problem('missing copy move history (moves.json)');
    if (existsSync(join(dir, 'moves.pending'))) problem('unfinished release in moves.pending');
    const moves = byId(log, 'moves.json', problem);
    for (const file of files(join(dir, 'receipts'))) {
        if (file.endsWith('.json') && !moves.has(file.slice(0, -5))) problem(`receipt ${file} missing from moves.json`);
    }
    for (const [id, move] of moves) {
        if (!/^[\w-]+$/.test(id)) {
            problem(`invalid move ID ${id}`);
            continue;
        }
        const path = join(dir, 'receipts', id + '.json');
        const receipt = read(path);
        if (receipt?.version !== 1 || receipt.id !== id || receipt.tool !== 'release.mjs'
            || receipt.target !== move.target || receipt.fingerprint !== move.fingerprint
            || receipt.sourceCommit !== move.sourceCommit || receipt.move !== move.move
            || !['join', 'batch', 'copy'].includes(move.move) || !text(move.target)
            || !/^[a-f0-9]{64}$/.test(move.fingerprint) || !/^[a-f0-9]{40}$/.test(move.sourceCommit)
            || receipt.approval?.decision !== 'approve move' || !list(receipt.checks).length
            || sha256(readFileSync(path)) !== move.receiptSha256) problem(`move ${id} missing a matching release receipt`);
    }
}

export async function audit(dir = proofDir()) {
    const problems = [], failed = [];
    const problem = message => problems.push(message);
    function read(file) {
        try { return JSON.parse(readFileSync(file, 'utf8')); }
        catch { problem(`missing or invalid JSON: ${file}`); return null; }
    }
    const seal = read(join(dir, 'seal.json'));
    const evidence = read(join(dir, 'evidence.json'));
    const fingerprint = seal?.site?.fingerprint;
    const { compareSite, sha256 } = await manifest();
    if (seal?.version !== 1 || !/^[a-f0-9]{40}$/.test(seal?.sourceCommit)
        || !text(seal?.sealedAt) || !(Date.parse(seal.sealedAt) <= Date.now())) {
        problem('missing or unknown seal version, commit or time');
    }
    if (!list(seal?.site?.files).some(file => file?.path === 'index.html' && file.size)
        || !compareSite(seal.site, 'dist').ok) problem('dist does not match the sealed fingerprint');
    if (evidence?.version !== 1 || evidence.sourceCommit !== seal?.sourceCommit
        || evidence.fingerprint !== fingerprint || evidence.sealedAt !== seal?.sealedAt) {
        problem('missing, unknown version or stale evidence for this seal');
    }
    story(read, evidence?.runner, problem);
    const checks = registry(read, problem);
    standards(read, checks, evidence, problem);
    results(checks, evidence, fingerprint, problem, failed);
    coverage(evidence, fingerprint, dir, sha256, problem);
    receipts(dir, read, sha256, problem);
    return { problems, failed, seal, evidence };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const { problems } = await audit();
        for (const message of problems) console.error(`used: ${message}`);
        console.log(`used: ${problems.length} wiring problems`);
        process.exitCode = problems.length ? 1 : 0;
    } catch (error) {
        console.error(`used: ${error.message}`);
        process.exitCode = 1;
    }
}
