#!/usr/bin/env node
// node tools/direction/used.mjs from the game root. WILDSKY_PROOF holds the private
// seal, coverage and results, outside the served site. See test/direction/fixtures/game.mjs.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { keptOrPending } from './kept.mjs';
import { marked, markers } from './markers.mjs';
import { scopeFor } from './stops.mjs';

const skills = join(homedir(), '.claude/skills');
export const proofDir = () => resolve(process.env.WILDSKY_PROOF || 'test-results/direction');
export const manifest = () => import(pathToFileURL(join(skills, 'build-checks/scripts/site_manifest.mjs')));
export const text = value => typeof value === 'string' && value.trim().length > 0;
const list = value => Array.isArray(value) ? value : [];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const data = value => text(value) || Number.isFinite(value) || typeof value === 'boolean'
    || (typeof value === 'object' && value !== null && Object.values(value).some(data));
const hasResult = value => object(value) && data(value);
// Validate the original spelling before trimming or folding ASCII case.
function identity(value) {
    if (typeof value !== 'string' || /[^A-Za-z0-9. -]/.test(value)) return '';
    return value.trim().replace(/ +/g, ' ').toUpperCase();
}
const named = value => identity(value?.ai) && identity(value?.job);
const same = (a, b) => ['ai', 'job'].some(key => identity(a[key]) === identity(b[key]));

// Do not recurse through links (including cycles), or drop a linked leaf.
function files(dir, problem, extension) {
    const root = lstatSync(dir, { throwIfNoEntry: false });
    if (!root) return [];
    if (root.isSymbolicLink()) {
        problem('unexpected symlink: ' + dir);
        return [];
    }
    const found = [];
    function walk(relative) {
        for (const entry of readdirSync(join(dir, relative), { withFileTypes: true })) {
            const file = join(relative, entry.name);
            if (entry.isSymbolicLink()) {
                problem('unexpected symlink: ' + join(dir, file));
                continue;
            }
            if (dir === 'checks' && file === 'registry.json' && entry.isFile()) continue;
            if (extension && (!entry.isFile() || /[^\x20-\x7e]/.test(entry.name)
                || extname(entry.name).toLowerCase() !== extension)) {
                problem('unexpected entry ' + JSON.stringify(join(dir, file)) + ' (expected printable ASCII and ' + extension + ')');
            } else if (entry.isFile()) found.push(file);
            if (entry.isDirectory()) walk(file);
        }
    }
    walk('');
    return found.sort();
}

// Only the root of a grouped sheet can declare visits. Look through every
// object and array, including fields the runner does not otherwise consume.
function checkVisits(sheet, file, problem, allowRoot) {
    const pending = [sheet];
    while (pending.length) {
        const row = pending.pop();
        if (row === null || typeof row !== 'object') continue;
        if (Array.isArray(row.visits) && (row !== sheet || !allowRoot)) {
            return problem(file + ' has an unsupported nested visits array');
        }
        for (const child of Object.values(row)) pending.push(child);
    }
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

// Check the sheet independently of the runner's binding and playback proof.
// A recovery route or a beat's own wait cannot give it an ordinary predecessor.
function checkIncoming(scene, beats, name, problem) {
    const targets = value => text(value) ? [value] : list(value);
    const first = new Set(targets(scene.first));
    const incoming = new Map([...beats.keys()].map(id => [id, new Set()]));
    for (const [from, beat] of beats) {
        for (const to of targets(beat.next)) incoming.get(to)?.add(from);
    }
    for (const action of Object.values(scene.actions ?? {})) {
        const sources = incoming.get(action?.outcome?.to);
        for (const from of list(action?.at)) if (beats.has(from)) sources?.add(from);
    }
    for (const [id, beat] of beats) {
        const sources = incoming.get(id);
        if (!first.has(id) && ![...sources].some(from => from !== id)) {
            problem(`${name} beat ${id} is not named by first, another beat's next or an action's to`);
        }
        if (!Array.isArray(beat.incoming) || beat.incoming.length !== sources.size ||
            [...sources].some(from => !beat.incoming.includes(from))) {
            problem(`${name} beat ${id} has inconsistent incoming, expected [${[...sources].join(', ')}]`);
        }
    }
}

// The first pending set only shrinks as later scenes land. Keep this
// independent of the proposed map so an edit cannot grant itself a deferral.
export const pendingCeiling = [
    'roost.find', 'roost.find-roof', 'roost.find-barrel', 'roost.find-grass',
    'roost.first-home', 'roost.turns', 'roost.gust', 'roost.ten', 'roost.jolt',
    'roost.check', 'roost.last-two', 'roost.thanks', 'roost.thanks-reply',
    'ending.windmill', 'ending.card', 'ending.explore'
];

// The old story-room rows have no part/visit keys. Only the continuity
// decision can link them to new beats, including splits and retirements.
function oldBeats(read, destinations, parts, scenes, problem, pending) {
    const path = 'content/story/beats.json';
    const file = lstatSync(path, { throwIfNoEntry: false });
    if (!file) return;
    if (!file.isFile()) return problem(path + ' must be a plain file');
    const sheet = read(path);
    checkVisits(sheet, path, problem, false);
    const rows = byId(sheet?.beats, path, problem);
    if (sheet?.format !== 'story-room/beats@1' || !rows.size) problem(path + ' needs story-room/beats@1 rows');
    const map = 'content/story/beat-map.json';
    const decisions = byId(read(map), map, problem);
    for (const id of decisions.keys()) if (!rows.has(id)) problem(map + ' names unknown old beat ' + id);
    for (const id of rows.keys()) {
        const row = decisions.get(id);
        const targets = list(row?.targets);
        if (row?.disposition === 'pending') {
            const label = map + ' pending beat ' + id;
            if (!pendingCeiling.includes(id)) problem(label + ' is outside the pending list');
            else if (!text(row.scene) || !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(row.scene) || !parts.has(row.scene.split('/')[0]))
                problem(label + ' needs a scene in a run.json part');
            else if (scenes.has(row.scene)) problem(label + ' already has a sheet for ' + row.scene);
            else if (!text(row.row) || !Number.isSafeInteger(row.rowLine) || row.rowLine <= 0 || !text(row.stop))
                problem(label + ' needs its B5 row, rowLine and stop');
            else if (!text(row.decision) || !Array.isArray(row.targets) || targets.length)
                problem(label + ' needs a decision and an empty targets list');
            else pending(label, row);
            continue;
        }
        if (row?.disposition === 'retired' &&
            (!text(row.source) || !/^(?:owner:|plan:|PLAN-APPROVED\.md[#:])\s*\S/.test(row.source)))
            problem(map + ' retired beat ' + id + ' needs an owner or approved plan source');
        if (!text(row?.decision) || !['kept', 'replaced', 'retired'].includes(row.disposition)
            || (row.disposition === 'retired' ? targets.length : !targets.length)) {
            problem(path + ' beat ' + id + ' needs a mapping in ' + map);
        }
        for (const target of targets) {
            if (!destinations.has(target)) problem(path + ' beat ' + id + ' maps to missing beat ' + target);
        }
    }
}

// The checked map contains only the bank's recordings. At rough the measured
// temporary take is a second source of recording IDs, never a bank entry. A release
// named Stop 2 also takes it, only when its entry is marked standIn: true.
function recordings(read, spoken, captions, stage, problem, scope, standIn) {
    const map = read('content/story/caption-recordings.json');
    if (!object(map)) return problem('caption-to-recording map is missing or invalid');
    let temporary, measured;
    function hasTemporary(id, lines) {
        if ((stage !== 'rough' && !scope?.standIns) || !/^[\w.-]+$/.test(id) || !lines?.length
            || !lines.every(line => line?.file === 'not recorded yet: ' + id)) return false;
        temporary ??= read('content/voice/temporary/markers.json') ?? {};
        measured ??= read('content/story/voice-onsets.json') ?? {};
        const take = temporary[id], onset = measured[id];
        if (!text(take?.voice) || !text(take.text) || !Array.isArray(take.starts) || !take.starts.length
            || !take.starts.every(Number.isFinite) || onset?.file !== 'temporary/' + id + '.ogg'
            || !Number.isInteger(onset.sample) || onset.sample < 0 || onset.rate !== 48000
            || !lines.every(line => take.text === line.text && take.starts.length === list(line.words).length
                && onset.sample / onset.rate < line.end)) return false;
        const path = join('content/voice', onset.file);
        if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return false;
        const bytes = readFileSync(path);
        return bytes.indexOf('OggS') === 0 && bytes.includes('OpusHead');
    }
    for (const id of new Set([...spoken, ...captions.keys()])) {
        const lines = captions.get(id);
        if (text(id) && Object.hasOwn(map, id) && text(map[id])) continue;
        if (['screen.title.name', 'screen.loading'].includes(id) && !spoken.has(id)
            && lines?.every(line => line?.file === 'no recording: read on screen only (' + id + ')')) continue;
        if (!hasTemporary(id, lines)) problem(`caption ${id} has no recording ID`);
        else if (stage === 'rough') continue;
        else if (temporary[id].standIn !== true) {
            problem(`caption ${id} has a temporary take not marked as a stand-in (standIn in content/voice/temporary/markers.json)`);
        } else standIn(id);
    }
}

// Compare observations from the running game with independent inputs. The runner
// records keys from its code's binding table, never a second list made from the sheet.
function story(read, runner, problem, pending, stage, scope, standIn) {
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
    const captions = new Map();
    function lines(table, name) {
        if (!object(table)) return problem(`${name} missing lines table`);
        for (const [id, line] of Object.entries(table)) {
            const caption = line?.caption ?? id;
            if (!captions.has(caption)) captions.set(caption, []);
            captions.get(caption).push(line);
        }
    }
    const played = new Set(list(runner?.visits));
    const loadedParts = new Set(), enteredParts = new Set(), destinations = new Set();
    const written = new Set();
    const run = read('content/story/run.json');
    if (run?.format !== 'aetherwild/story-run/1') problem('unknown run.json version');
    const visits = byId(run?.parts, 'run.json', problem);
    if (!visits.size) problem('run.json has no visits');

    const folder = 'content/story/beats';
    const sheets = files(folder, problem, '.json');
    if (!sheets.length) problem(`${folder}/ has no beat sheets`);
    for (const file of sheets) {
        const sheet = read(join(folder, file));
        checkVisits(sheet, file, problem, true);
        const part = sheet?.part;
        if (!text(part) || file.slice(0, -5) !== part) {
            problem(`${file} must name its part`);
            continue;
        }
        const scenes = byId(sheet.visits ?? [sheet], file, problem, 'visit');
        if (!scenes.size) problem(`${file} has no visits`);
        // A grouped sheet may share rows across visits. Each shared beat
        // needs a binding in at least one of this sheet's loaded visits.
        const shared = sheet.visits ? byId(sheet.beats, file, problem) : new Map();
        const unbound = new Set(shared.keys());
        if (sheet.visits && sheet.lines !== undefined) lines(sheet.lines, file);
        for (const [visit, scene] of scenes) {
            const name = key({ part, visit });
            written.add(name);
            if (scene.part !== undefined && scene.part !== part) problem(`${name} names another part`);
            if (scene.format !== undefined && scene.format !== 'wildsky/beats@1') problem(`${name} unknown beat-sheet version`);
            const beats = byId(scene.beats, name, problem);
            if (!beats.size && !shared.size) problem(`${name} has no beats`);
            lines(scene.lines, name);
            const seen = loaded.get(name);
            if (!seen) {
                problem(`runner did not load ${folder}/${file} visit ${visit}`);
                continue;
            }
            loaded.delete(name);
            loadedParts.add(part);
            const bound = new Set(list(seen.bindings));
            const rows = new Map(beats);
            for (const [id, row] of shared) if (bound.has(id)) rows.set(id, row);
            checkIncoming(scene, rows, name, problem);
            for (const id of beats.keys()) if (!bound.has(id)) problem(`${name} beat ${id} has no binding in code`);
            for (const id of bound) {
                if (!beats.has(id) && !shared.has(id)) problem(`${name} binding ${id} has no sheet beat`);
                else {
                    unbound.delete(id);
                    destinations.add(`${name}/${id}`);
                }
            }
            if (!fired.has(name)) problem(`${name} has no fired beats`);
            for (const id of fired.get(name) ?? []) {
                if (!beats.has(id) && !shared.has(id)) problem(`${name} fired ${id} but no sheet has that beat`);
                else if (!bound.has(id)) problem(`${name} fired ${id} without a binding`);
                else enteredParts.add(part);
            }
        }
        for (const id of unbound) problem(`${file} beat ${id} has no binding in code`);
    }
    for (const name of loaded.keys()) problem(`runner loaded ${name} without a beat sheet`);
    for (const [id, part] of visits) {
        if (marked(part)) continue;
        if (!played.has(id)) problem(`run.json visit ${id} was not played by the runner`);
        else if (!loadedParts.has(id)) problem(`run.json visit ${id} has no loaded beat sheet`);
        else if (!enteredParts.has(id)) problem(`run.json visit ${id} has no beat.enter for a bound beat`);
    }
    oldBeats(read, destinations, visits, written, problem, pending);

    recordings(read, new Set(list(runner?.captions)), captions, stage, problem, scope, standIn);
}

function registry(read, problem) {
    const config = read('checks/registry.json');
    const checks = byId(config?.checks, 'checks/registry.json', problem);
    if (config?.version !== 1 || config?.defaults !== '0.4.0') problem('checks/registry.json needs version 1 and defaults 0.4.0');
    const defaults = read(join(skills, 'new-game/default-checks.json'));
    const expected = byId(defaults?.checks, 'default checks', problem);
    if (defaults?.format !== 'nerdy-default-checks/1' || defaults.version !== '0.4.0' || expected.size !== 16) problem('expected all 16 default checks v0.4.0');
    for (const id of expected.keys()) if (!checks.has(id)) problem(`default check ${id} missing from registry`);

    const scripts = new Set(files('checks', problem, '.mjs'));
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

function standards(read, checks, evidence, problem, sealedVersion) {
    const current = read('standards/current.json');
    const version = current?.version;
    if (!text(version) || !/^[\w-][\w.-]*$/.test(version)) return problem('no current standards version');
    const path = `standards/${version}/manifest.json`;
    const doc = read(path);
    if (doc?.version !== version) problem(`expected standards version ${version} in manifest`);
    if (evidence?.standardsVersion !== version) sealedVersion(`expected standards version ${version} in evidence`);
    const rows = byId(doc?.standards, path, problem);
    if (!rows.size) problem(`${path} has no standards`);
    if (!Array.isArray(current.kept)) problem('missing Stop 1 kept list');
    for (const id of list(current.kept)) if (!rows.has(id)) problem(`Stop 1 kept ${id} missing from ${path}`);
    for (const [id, row] of rows) {
        if (!checks.has(row.check)) problem(`standard ${id} needs a registered check`);
        if (!text(row.field)) problem(`standard ${id} needs a beat-sheet field`);
        if (!list(row.studyCards).length || !row.studyCards.every(text)) problem(`standard ${id} needs a study card`);
    }
    keptOrPending(list(current.kept), rows, problem);
}

// The word the waiver line uses. A recorded fail says "failed". No row says "did not run".
// Any other blocked reason is printed as itself, so the line says what happened.
function happened(blocked) {
    if (blocked.some(message => message.endsWith(' failed'))) return 'failed';
    if (blocked.some(message => message.endsWith(' did not run'))) return 'did not run';
    return blocked[0].replace(/^check \S+ /, '');
}

function results(checks, evidence, fingerprint, problem, failSink, gap, cover) {
    // A check listed twice is not a result. On a seal that blocks at every stage. With no
    // seal it stays on the results section, a note until strict. An entry with no id stays there too.
    const rows = byId(evidence?.checks, 'check results', message => {
        if (gap && message.startsWith('check results repeats ')) gap(message);
        else problem(message);
    });
    for (const id of rows.keys()) if (!checks.has(id)) problem(`unregistered result ${id}`);
    // No row, another build, an unknown status or an empty result is not a result on this build.
    // `gap` is set only when the proof folder holds a seal (or a seal file that cannot stand in
    // for "no seal"). That blocks at every stage. With no seal file, `problem` still applies, and
    // that stays a note until strict.
    // A recorded fail uses `failSink`. On a sealed build that list blocks at every stage. With no
    // seal it stays a note until strict. `cover` holds check ids a waiver may clear. Maker, checker
    // and watcher lines are not cleared.
    const miss = gap || problem;
    const waived = new Map();
    for (const [id, check] of checks) {
        const row = rows.get(id);
        const blocked = [];
        if (!row) blocked.push(`check ${id} did not run`);
        else {
            if (row.fingerprint !== fingerprint) blocked.push(`check ${id} ran on another fingerprint`);
            if (!['pass', 'fail'].includes(row.status)) blocked.push(`check ${id} skipped or unknown result status`);
            if (!hasResult(row.result)) blocked.push(`check ${id} returned nothing`);
            if (!named(row.maker) || !named(row.checker)) {
                problem(`check ${id} self-graded status unknown: missing maker or checker AI or job, or invalid name`);
            } else if (same(row.maker, row.checker)) problem(`check ${id} self-graded`);
            if (check.live) {
                if (!named(row.watcher)) problem(`live check ${id} watcher self-graded status unknown: missing or invalid name`);
                else if (!text(row.observation)) problem(`live check ${id} needs a watcher and observation`);
                else if (named(row.maker) && same(row.maker, row.watcher)) problem(`live check ${id} watcher self-graded`);
            }
            if (row.status === 'fail') blocked.push(`check ${id} failed`);
        }
        if (blocked.length && cover?.has(id)) waived.set(id, happened(blocked));
        else for (const message of blocked) {
            if (message.endsWith(' failed')) failSink.push(message);
            else miss(message);
        }
    }
    return waived;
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

// The proof's parent is the release area. Look for sites independently of
// moves.json, including nested destinations. Never walk into the source game
// or through a link. Each site is one unit, including its subpages.
export const releaseRecords = dir => dir + '.releases';
export function* siteFolders(dir, problem) {
    function* walk(parent) {
        for (const entry of readdirSync(parent, { withFileTypes: true })) {
            const path = join(parent, entry.name);
            if (entry.isSymbolicLink()) problem('unexpected symlink: ' + path);
            if (!entry.isDirectory()) continue;
            if (path === process.cwd() || path === resolve('dist')) continue;
            if (existsSync(join(path, 'index.html'))) yield path;
            else yield* walk(path);
        }
    }
    if (existsSync(dirname(dir))) yield* walk(dirname(dir));
}

// The release custodian keeps the original site fingerprints and one
// write-once hash per move outside WILDSKY_PROOF. Never take their path from
// a receipt or ledger, or let a missing ledger hide one of those records.
function receipts(dir, read, { sha256, describeSite }, problem) {
    const log = read(join(dir, 'moves.json'));
    if (!Array.isArray(log)) problem('missing copy move history (moves.json)');
    if (existsSync(join(dir, 'moves.pending'))) problem('unfinished release in moves.pending');
    const moves = byId(log, 'moves.json', problem);
    for (const file of files(join(dir, 'receipts'), problem)) {
        if (/\.json$/i.test(file) && !moves.has(file.slice(0, -5))) problem(`receipt ${file} missing from moves.json`);
    }
    const records = releaseRecords(dir);
    const hashes = new Set(files(records, problem));
    const initial = hashes.delete('initial.json') && read(join(records, 'initial.json'));
    if (!object(initial)) problem(`missing initial site record in ${records}`);
    const sites = new Map(Object.entries(initial || {}));
    for (const file of hashes) {
        if (!file.endsWith('.sha256') || !moves.has(file.slice(0, -7))) problem(`release record ${file} missing from moves.json`);
    }
    for (const [id, move] of moves) {
        if (!/^[\w-]+$/.test(id)) {
            problem(`invalid move ID ${id}`);
            continue;
        }
        const path = join(dir, 'receipts', id + '.json');
        const receipt = read(path);
        const hash = id + '.sha256';
        const hashPath = join(records, hash);
        if (hashes.has(hash) && lstatSync(hashPath).nlink > 1) {
            problem('unexpected hard link to receipt hash ' + hashPath);
            continue;
        }
        if (receipt?.version !== 1 || receipt.id !== id || receipt.tool !== 'release.mjs'
            || receipt.target !== move.target || receipt.fingerprint !== move.fingerprint
            || receipt.sourceCommit !== move.sourceCommit || receipt.move !== move.move
            || !['join', 'batch', 'copy'].includes(move.move) || !text(move.target)
            || !/^[a-f0-9]{64}$/.test(move.fingerprint) || !/^[a-f0-9]{40}$/.test(move.sourceCommit)
            || receipt.approval?.decision !== 'approve move' || !list(receipt.checks).length
            || sha256(readFileSync(path)) !== move.receiptSha256
            || !hashes.has(hash) || readFileSync(hashPath, 'utf8') !== move.receiptSha256) {
            problem(`move ${id} missing a matching release receipt`);
            continue;
        }
        if (receipt.previous) sites.set(receipt.previous, sites.get(move.target));
        sites.set(move.target, move.fingerprint);
    }
    for (const site of siteFolders(dir, problem)) {
        if (!sites.has(site) || sites.get(site) !== describeSite(site).fingerprint) {
            problem(`site ${site} missing from moves.json or changed without a release`);
        }
    }
}

// First stage that blocks on each section. A new or misspelled section
// blocks immediately. The markers themselves come from the inputs branch.
const stages = ['groundwork', 'rough', 'strict'];
const gateFrom = {
    stop: 'groundwork',
    registry: 'groundwork',
    standards: 'groundwork',
    markers: 'groundwork',
    firstStretchMarkers: 'rough',
    story: 'rough',
    pending: 'strict',
    seal: 'strict',
    evidence: 'strict',
    standardsVersion: 'strict',
    results: 'strict',
    coverage: 'strict',
    receipts: 'strict'
};

export function gates(stage, section) {
    if (!stages.includes(stage)) throw new Error('unknown used stage');
    if (!Object.hasOwn(gateFrom, section)) return true;
    return stages.indexOf(stage) >= stages.indexOf(gateFrom[section]);
}

// The release's stop is the one record its seal keeps (release.mjs seal --stop). A stop named here, as used.mjs
// --stop does, stands in before there is a seal and must agree with the seal once there is one. No stop on
// either side keeps the plain audit: every pending beat blocks at strict, and the plan is never read.
function releaseStop(seal, options, problem) {
    const sealed = object(seal) && Object.hasOwn(seal, 'stop');
    const named = Object.hasOwn(options, 'stop');
    const name = value => value === undefined ? 'no stop' : JSON.stringify(value);
    if (named && object(seal) && (!sealed || seal.stop !== options.stop)) {
        problem(`the seal names ${name(seal.stop)} as the release stop, not ${name(options.stop)}`);
        return null;
    }
    return sealed || named ? scopeFor(sealed ? seal.stop : options.stop, problem) : null;
}

// No seal.json is an ordinary gate: a missing result stays a note until strict.
// A file that is there but cannot be read, or that is not a seal for a build, is not that case.
function sealShape(value) {
    if (!object(value)) return 'not a JSON object';
    if (value.version !== 1) return 'version is not 1';
    if (!/^[a-f0-9]{40}$/.test(value.sourceCommit)) return 'commit is not 40 hex characters';
    if (!text(value.sealedAt) || !(Date.parse(value.sealedAt) <= Date.now())) return 'time is missing or in the future';
    if (!/^[a-f0-9]{64}$/.test(value.site?.fingerprint)) return 'fingerprint is missing or not 64 hex characters';
    return '';
}

function sealStanding(file) {
    // A link is a seal that cannot be read, broken or not. readFileSync would follow it and
    // report a dangling link as a missing file, which is the ordinary "no seal" case.
    const entry = lstatSync(file, { throwIfNoEntry: false });
    if (!entry) return { kind: 'absent' };
    if (entry.isSymbolicLink()) return { kind: 'unreadable', reason: 'symlink' };
    let raw;
    try { raw = readFileSync(file, 'utf8'); }
    catch (error) {
        return { kind: 'unreadable', reason: error?.code || error.message };
    }
    try {
        const reason = sealShape(JSON.parse(raw));
        return reason ? { kind: 'mismatch', reason } : { kind: 'sealed' };
    } catch {
        return { kind: 'unreadable', reason: 'invalid JSON' };
    }
}

// Same fold as evidence.mjs findingsRecord and release.mjs checkFindings: the first hyphen only.
const gradeWords = ['blocks play', 'confuses', 'must fix', 'noticeable rough spot'];
function gradeWord(level) {
    if (!text(level)) return '';
    const grade = level.trim().toLowerCase().replace('-', ' ');
    return gradeWords.includes(grade) ? grade : 'unknown';
}
function gradesFor(id, checks, findings) {
    const grades = [];
    let unknown = false;
    const take = level => {
        const grade = gradeWord(level);
        if (!grade) return;
        if (grade === 'unknown') unknown = true;
        else grades.push(grade);
    };
    for (const finding of list(findings)) {
        if (object(finding) && (finding.id === id || finding.check === id)) take(finding.severity);
    }
    for (const row of list(checks)) {
        if (row?.id !== id) continue;
        take(row.severity);
        take(row.grade);
        take(row.result?.severity);
        take(row.result?.grade);
    }
    return { grades, unknown };
}

// waivers.json is a list. A row counts only for this seal, on a registered check, when the check
// has a grade and none of those grades is blocks play, confuses or a word this step does not know.
// A file that is missing changes nothing. A file that is there but cannot be read, or that is not
// a list, is not "no waiver": it blocks when a seal file is present, and it is only a note when
// there is no seal. `sink` is that destination.
const waiverKeys = ['check', 'fails', 'why', 'by', 'at', 'fingerprint'];
function waiversFor(file, checks, evidence, standing, fingerprint, sink) {
    const eligible = new Map();
    const notes = [];
    let raw;
    try { raw = readFileSync(file, 'utf8'); }
    catch (error) {
        if (error?.code === 'ENOENT') return { eligible, notes };
        sink.push(`waivers.json cannot be read: ${file}: ${error?.code || error.message}`);
        return { eligible, notes };
    }
    let value;
    try { value = JSON.parse(raw); }
    catch {
        sink.push(`waivers.json cannot be read: ${file}: invalid JSON`);
        return { eligible, notes };
    }
    if (!Array.isArray(value)) {
        sink.push('waivers.json is not a list');
        return { eligible, notes };
    }
    for (const row of value) {
        const id = object(row) && text(row.check) ? row.check.trim() : '';
        const note = reason => notes.push(id ? `waiver does not count: ${id}: ${reason}` : `waiver does not count: ${reason}`);
        if (!object(row)) {
            note('not an object');
            continue;
        }
        const missing = waiverKeys.filter(key => !text(row[key]));
        if (missing.length) {
            note('missing ' + missing.join(', '));
            continue;
        }
        if (!checks.has(id)) {
            note('is not registered');
            continue;
        }
        if (standing.kind !== 'sealed') {
            note('no seal for this build');
            continue;
        }
        if (row.fingerprint.trim() !== fingerprint) {
            note("fingerprint is not this seal's");
            continue;
        }
        const { grades, unknown } = gradesFor(id, evidence?.checks, evidence?.findings);
        if (unknown) {
            note('unknown grade');
            continue;
        }
        const hard = grades.find(grade => grade === 'blocks play' || grade === 'confuses');
        if (hard) {
            note('graded ' + hard);
            continue;
        }
        if (!grades.length) {
            note('has no grade');
            continue;
        }
        const rows = eligible.get(id) || [];
        rows.push(row);
        eligible.set(id, rows);
    }
    return { eligible, notes };
}

export async function audit(dir = proofDir(), stage = 'strict', options = {}) {
    const problems = [], failed = [], reports = [], deferred = [], standIns = [];
    // Route missing JSON and validation failures through the same section.
    function section(name) {
        const destination = gates(stage, name) ? problems : reports;
        const problem = message => destination.push(message);
        function read(file) {
            try { return JSON.parse(readFileSync(file, 'utf8')); }
            catch { problem(`missing or invalid JSON: ${file}`); return null; }
        }
        return { read, problem };
    }
    const sealCheck = section('seal');
    const evidenceCheck = section('evidence');
    const sealFile = join(dir, 'seal.json');
    const seal = sealCheck.read(sealFile);
    const evidence = evidenceCheck.read(join(dir, 'evidence.json'));
    const standing = sealStanding(sealFile);
    const fingerprint = seal?.site?.fingerprint;
    const tools = await manifest();
    const { compareSite, sha256 } = tools;
    if (seal?.version !== 1 || !/^[a-f0-9]{40}$/.test(seal?.sourceCommit)
        || !text(seal?.sealedAt) || !(Date.parse(seal.sealedAt) <= Date.now())) {
        sealCheck.problem('missing or unknown seal version, commit or time');
    }
    if (!list(seal?.site?.files).some(file => file?.path === 'index.html' && file.size)
        || !compareSite(seal.site, 'dist').ok) sealCheck.problem('dist does not match the sealed fingerprint');
    if (evidence?.version !== 1 || evidence.sourceCommit !== seal?.sourceCommit
        || evidence.fingerprint !== fingerprint || evidence.sealedAt !== seal?.sealedAt) {
        const message = 'missing, unknown version or stale evidence for this seal';
        // An evidence file that is present but stamped for another build blocks at every stage
        // on a seal. A missing file stays on the evidence section, a note until strict.
        if (object(evidence) && standing.kind !== 'absent' && !gates(stage, 'evidence')) problems.push(message);
        else evidenceCheck.problem(message);
    }
    const storyCheck = section('story');
    const registryCheck = section('registry');
    const standardsCheck = section('standards');
    const receiptCheck = section('receipts');
    // The rough walk never writes into sealed evidence. Strict checks
    // always read their own fingerprinted runner, even after a rough gate.
    const walk = join(dir, 'runner.json');
    const runner = stage === 'rough' ? storyCheck.read(walk) : evidence?.runner;
    const scope = releaseStop(seal, options, section('stop').problem);
    const pendingCheck = section('pending');
    // A pending beat the plan defers past this release's stop is listed, not blocking.
    function pending(label, row) {
        const message = label + ' awaits ' + row.scene + ' at ' + row.stop;
        const deferral = scope?.defer(row);
        if (!scope) pendingCheck.problem(message);
        else if (typeof deferral === 'string') pendingCheck.problem(message + '; not deferred: ' + deferral);
        else {
            deferred.push(deferral);
            reports.push(label.replace(' pending beat ', ' deferred beat ') + ' awaits ' + row.scene + ' at ' + row.stop
                + ', after this release\'s ' + scope.stop);
        }
    }
    function standIn(id) {
        standIns.push(id);
        reports.push(`caption ${id} plays its temporary take, marked as a stand-in, at this release's ${scope.stop}`);
    }
    story(storyCheck.read, runner, storyCheck.problem, pending, stage, scope, standIn);
    const markerCheck = section('markers');
    markers(markerCheck.read, markerCheck.problem, section('firstStretchMarkers').problem);
    const checks = registry(registryCheck.read, registryCheck.problem);
    standards(standardsCheck.read, checks, evidence, standardsCheck.problem, section('standardsVersion').problem);
    if (standing.kind === 'unreadable') problems.push(`seal.json cannot be read: ${sealFile}: ${standing.reason}`);
    else if (standing.kind === 'mismatch') problems.push(`seal.json does not match a seal for this build: ${standing.reason}`);
    // release.mjs distinguishes a recorded failure from missing wiring.
    // A present seal makes a missing result, and a recorded fail, blocking before strict.
    // Strict already blocks both, so the gap sink stays off there and the fail is not counted twice.
    const blockGaps = standing.kind !== 'absent' && !gates(stage, 'results');
    const sealedNow = standing.kind !== 'absent';
    const failSink = sealedNow
        ? (gates(stage, 'results') ? failed : problems)
        : (gates(stage, 'results') ? failed : reports);
    const waiverFile = join(dir, 'waivers.json');
    // With no seal, an unreadable or non-list waiver file is a note. The ordinary gate still passes.
    const waiverSink = standing.kind === 'absent' ? reports : problems;
    const { eligible, notes: waiverNotes } = waiversFor(waiverFile, checks, evidence, standing, fingerprint, waiverSink);
    const covered = results(checks, evidence, fingerprint, section('results').problem, failSink,
        blockGaps ? message => problems.push(message) : null, new Set(eligible.keys()));
    const waived = [];
    for (const [id, rows] of eligible) {
        const verb = covered.get(id);
        if (!verb) {
            waiverNotes.push(`waiver does not count: ${id}: did not fail`);
            continue;
        }
        for (const row of rows) {
            waived.push(`waived: check ${id} ${verb}: ${row.fails.trim()}. Why: ${row.why.trim()} (${row.by.trim()}, ${row.at.trim()})`);
        }
    }
    coverage(evidence, fingerprint, dir, sha256, section('coverage').problem);
    receipts(dir, receiptCheck.read, tools, receiptCheck.problem);
    return { problems, failed, reports, seal, evidence, scope, deferred, standIns, waived, waiverNotes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const args = process.argv.slice(2);
        const options = {};
        let stage;
        for (let at = 0; at < args.length; at += 2) {
            const [flag, value] = args.slice(at, at + 2);
            if (flag === '--stage' && stage === undefined && stages.includes(value)) stage = value;
            else if (flag === '--stop' && !Object.hasOwn(options, 'stop') && value !== undefined) options.stop = value;
            else throw new Error('usage: node tools/direction/used.mjs [--stage groundwork|rough|strict] [--stop STOP]');
        }
        const { problems, failed, reports, waived, waiverNotes } = await audit(proofDir(), stage, options);
        for (const message of reports) console.log(`used: report: ${message}`);
        for (const message of waiverNotes) console.log(`used: ${message}`);
        for (const message of waived) console.log(`used: ${message}`);
        const blocking = [...problems, ...failed];
        for (const message of blocking) console.error(`used: ${message}`);
        console.log(`used: ${blocking.length} wiring problems, ${waived.length} waived`);
        process.exitCode = blocking.length ? 1 : 0;
    } catch (error) {
        console.error(`used: ${error.message}`);
        process.exitCode = 1;
    }
}
