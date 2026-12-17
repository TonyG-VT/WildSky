// node tools/direction/import-sheets.mjs BLOCKING_DIR [--half ferry|shore]
// World signs the Director's bytes, before World places the cast and the camera.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv';
import schema from '../../test/direction/beat-sheet.schema.json' with { type: 'json' };

const valid = new Ajv().compile(schema);
const parts = ['pick', 'ferry', 'way-in', 'town', 'roost'];
const sidecar = name => name.replace(/\.json$/, '.blocking.json');

// Only scene-level stage fields can change. In particular, keep actor names,
// what they know, all beat overrides and the view's text in the comparison.
function script({ cast, actors, view: { eye, aim, fov, ...view }, ...rest }) {
    return {
        ...rest, view,
        actors: Object.fromEntries(Object.entries(actors).map(([name, { position, facing, ...role }]) => [name, role]))
    };
}

const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const lens = shot => point(shot?.eye) && point(shot.aim) && shot.fov > 0 && shot.fov < 180;
const validShot = shot => lens(shot) && Number.isFinite(shot.in) && shot.in >= 0 &&
    (shot.follow === undefined || shot.follow === 'child');

// Game Director, 17 Dec, received about 9:33 and 9:50 AM. Recognise the exact
// incoming edits before the ordinary full-script comparison. None ships
// as a change to a Director beat. All other fields still have to compare.
function followStaging(name, source, scene, stage) {
    if (name === '18-town-walk.json') {
        const { follow, showing } = stage.shots;
        if (follow?.follow !== 'child') throw Error('Expected town follow');
        for (const id of ['Jerk', 'Shake']) {
            const beat = scene.beats.find(b => b.id === id);
            if (beat?.camera !== 'showing') continue;
            if (!validShot(showing) || showing.follow) throw Error('Expected held showing');
            if (follow.byBeat?.[id] && !isDeepStrictEqual(follow.byBeat[id], showing))
                throw Error('Conflicting town shot ' + id);
            if (source.beats.find(b => b.id === id)?.camera !== 'follow') throw Error('Expected follow for ' + id);
            follow.byBeat = { ...follow.byBeat, [id]: showing };
            beat.camera = 'follow';
        }
        return;
    }
    const explore = name === '04-ferry-job.json';
    if (!explore && name !== '10-ferry-islands.json') return;
    const id = explore ? 'Explore' : 'Sail';
    const original = source.beats.find(b => b.id === id);
    const beat = scene.beats.find(b => b.id === id);
    const follow = stage.shots.follow;
    if (original?.camera !== 'follow' || follow?.follow !== 'child') throw Error('Expected follow for ' + id);
    if (explore) {
        if (follow.byBeat?.Explore) throw Error('Explore must use the live camera');
        if (beat?.camera !== 'explore') return;
        delete stage.shots.explore;
        const { first, before, during } = beat.view;
        if (!isDeepStrictEqual({ first, before, during }, {
            first: 'From the stern corner of the helm deck: Gale whole at the wheel, turned to him, her arm out toward the bow; the boy beside her, his face turned up to her; the open deck and the bow ahead, an island past it.',
            before: ['gale', 'child'], during: ['gale', 'child', 'bow']
        })) throw Error('Unrecognised Explore view');
        for (const key of ['first', 'before', 'during']) beat.view[key] = original.view[key];
    } else {
        if (beat?.camera !== 'islandsView') return;
        const hold = stage.shots.islandsView;
        if (follow.byBeat?.Sail && !isDeepStrictEqual(follow.byBeat.Sail, hold)) throw Error('Conflicting Sail shot');
        if (!validShot(hold) || hold.follow) throw Error('Missing held islandsView');
        follow.byBeat = { ...follow.byBeat, Sail: hold };
    }
    beat.camera = original.camera;
}

function checkStage(scene, stage) {
    const frame = ['pick', 'ferry'].includes(scene.part) ? 'ferry' : 'world';
    if (stage.frame !== frame || !lens(scene.view)) throw Error('Invalid scene frame or view');
    for (const camera of new Set([scene.release.camera, ...scene.beats.map(b => b.camera)])) {
        const shot = stage.shots[camera];
        if (!validShot(shot)) throw Error('Missing or invalid shot ' + camera);
        for (const [id, override] of Object.entries(shot.byBeat ?? {}))
            if (!validShot(override) || !scene.beats.some(b => b.id === id && b.camera === camera))
                throw Error('Invalid shot for ' + camera + '/' + id);
    }
    for (const beat of scene.beats) {
        const marks = stage.marks[beat.id];
        if (!marks) throw Error('Missing marks for ' + beat.id);
        for (const [actor, role] of Object.entries({ ...scene.actors, ...beat.actors })) {
            const mark = marks[actor];
            if (role.present && (!point(mark?.position) || !Number.isFinite(mark.yaw)))
                throw Error('Missing or invalid mark for ' + beat.id + '/' + actor);
        }
    }
}

// Director as writer, 17 Dec 14:32. World signed the earlier sheet.
// Apply the one-word ruling only AFTER the signed scripts compare exactly.
// The temporary voice markers, as for all other takes, carry its spoken times.
const countSheet = '10-ferry-islands.json';
function writerCount(line) {
    const old = 'One, with a big tree. Two, with a windmill. And three, with a tower.';
    const text = old.replace('tower.', 'farm.');
    if (line.caption !== '1.33-b' || line.sourceKind !== 'new, for the owner to judge' ||
        ![old, text].includes(line.text) || line.words.map(w => w[0]).join(' ') !== line.text)
        throw Error('Unexpected 1.33-b for the 14:32 count ruling');
    const words = structuredClone(line.words);
    words.at(-1)[0] = 'farm.';
    return { ...line, text, words };
}

// Validate the complete hand-over in memory before replacing any part.
export function packSheets(director, world) {
    const names = [...director.keys()].sort();
    const expected = new Set([...names, ...names.map(sidecar)]);
    for (const file of world.keys()) if (!expected.has(file)) throw Error('Unexpected sheet ' + file);
    for (const file of expected) if (!world.has(file)) throw Error('Missing sheet ' + file);
    if (names.length !== 26) throw Error('Expected the 26 first-stretch sheets');
    const bundles = new Map(parts.map(part => [part, { part, visits: [] }]));
    const blocking = {};
    for (const [index, name] of names.entries()) {
        try {
            const bytes = director.get(name);
            const source = JSON.parse(bytes);
            const scene = JSON.parse(world.get(name));
            const stage = JSON.parse(world.get(sidecar(name)));
            if (stage.sheet !== createHash('sha256').update(bytes).digest('hex'))
                throw Error(sidecar(name) + ' has a stale Director sheet sha256');
            followStaging(name, source, scene, stage);
            if (!isDeepStrictEqual(script(scene), script(source))) throw Error('Changed outside stage fields');
            if (name === countSheet) scene.lines['1.33-b'] = writerCount(scene.lines['1.33-b']);
            if (!valid(scene)) throw Error('Invalid scene ' + JSON.stringify(valid.errors));
            const { part, visit } = scene;
            const key = part + '.' + visit;
            if (name !== String(index + 1).padStart(2, '0') + '-' + part + '-' + visit + '.json' ||
                !bundles.has(part) || Object.hasOwn(blocking, key)) throw Error('Unexpected or duplicate visit ' + key);
            checkStage(scene, stage);
            bundles.get(part).visits.push(scene);
            blocking[key] = stage;
        } catch (error) {
            throw Error(name + ': ' + error.message);
        }
    }
    const files = new Map();
    for (const [part, bundle] of bundles) {
        if (!bundle.visits.length) throw Error('Missing part ' + part);
        files.set('beats/' + part + '.json', bundle);
    }
    files.set('blocking.json', blocking);
    return files;
}

// The Director cleared two deliveries, 01–13 and 14–26. Never fill a gap
// in the incoming half from disk. Revalidate the other half with it.
export function packHalf(director, incoming, half, installed) {
    if (half !== 'ferry' && half !== 'shore') throw Error('Expected ferry or shore');
    const names = [...director.keys()].sort();
    const ferry = half === 'ferry';
    const wanted = ferry ? names.slice(0, 13) : names.slice(13);
    const expected = new Set([...wanted, ...wanted.map(sidecar)]);
    for (const file of incoming.keys()) if (!expected.has(file)) throw Error('Unexpected sheet ' + file);
    const combined = new Map(incoming);
    const blocking = installed.get('blocking.json');
    for (const name of names) {
        if (expected.has(name)) continue;
        const source = JSON.parse(director.get(name));
        const { part, visit } = source;
        const scene = installed.get('beats/' + part + '.json')?.visits.find(v => v.visit === visit);
        const stage = blocking[part + '.' + visit];
        if (!scene || !stage) throw Error('Missing installed scene or blocking for ' + name);
        if (name === countSheet) {
            // Only the installed half carries the approved edit. Verify it
            // before reconstructing the signed input for the full comparison.
            const signed = source.lines['1.33-b'];
            if (!isDeepStrictEqual(scene.lines['1.33-b'], writerCount(signed)))
                throw Error(name + ': changed installed count');
            combined.set(name, JSON.stringify({ ...scene, lines: { ...scene.lines, '1.33-b': signed } }));
        } else combined.set(name, JSON.stringify(scene));
        combined.set(sidecar(name), JSON.stringify(stage));
    }
    return packSheets(director, combined);
}

function jsonFiles(dir) {
    return new Map(readdirSync(dir).filter(file => file.endsWith('.json')).map(file => [file, readFileSync(join(dir, file))]));
}

if (import.meta.main) {
    const [folder, flag, half] = process.argv.slice(2);
    if (!folder || !(process.argv.length === 3 || (process.argv.length === 5 && flag === '--half' && half)))
        throw Error('Usage: node tools/direction/import-sheets.mjs BLOCKING_DIR [--half ferry|shore]');
    const director = join(homedir(), 'ai-runs/aetherwild-direction-2026-12-14/02/first-stretch/beats');
    const sheets = join(folder, 'sheets');
    const story = join(import.meta.dirname, '../../content/story');
    const incoming = jsonFiles(existsSync(sheets) ? sheets : folder);
    const installed = new Map();
    if (half) for (const file of [...parts.map(part => 'beats/' + part + '.json'), 'blocking.json'])
        installed.set(file, JSON.parse(readFileSync(join(story, file))));
    const files = half ? packHalf(jsonFiles(director), incoming, half, installed) : packSheets(jsonFiles(director), incoming);
    for (const [file, data] of files) {
        if (!isDeepStrictEqual(installed.get(file), data))
            writeFileSync(join(story, file), JSON.stringify(data, null, 2) + '\n');
    }
    console.log('Validated 26 visits. Imported ' + (half ? half + ' (13 visits)' : 'all 26 visits') + ' with shots and marks.');
}
