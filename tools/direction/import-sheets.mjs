// node tools/direction/import-sheets.mjs BLOCKING_DIR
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

function checkStage(scene, stage) {
    const frame = ['pick', 'ferry'].includes(scene.part) ? 'ferry' : 'world';
    if (stage.frame !== frame || !lens(scene.view)) throw Error('Invalid scene frame or view');
    for (const camera of new Set([scene.release.camera, ...scene.beats.map(b => b.camera)])) {
        const shot = stage.shots[camera];
        if (!lens(shot) || !Number.isFinite(shot.in) || shot.in < 0 ||
            (shot.follow !== undefined && shot.follow !== 'child'))
            throw Error('Missing or invalid shot ' + camera);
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
            if (!isDeepStrictEqual(script(scene), script(source))) throw Error('Changed outside stage fields');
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

function jsonFiles(dir) {
    return new Map(readdirSync(dir).filter(file => file.endsWith('.json')).map(file => [file, readFileSync(join(dir, file))]));
}

if (import.meta.main) {
    const folder = process.argv[2];
    if (!folder || process.argv.length !== 3) throw Error('Usage: node tools/direction/import-sheets.mjs BLOCKING_DIR');
    const director = join(homedir(), 'ai-runs/aetherwild-direction-2026-12-14/02/first-stretch/beats');
    const sheets = join(folder, 'sheets');
    const files = packSheets(jsonFiles(director), jsonFiles(existsSync(sheets) ? sheets : folder));
    for (const [file, data] of files)
        writeFileSync(join(import.meta.dirname, '../../content/story', file), JSON.stringify(data, null, 2) + '\n');
    console.log('Imported 26 visits with shots and marks into ' + [...files.keys()].join(', '));
}
