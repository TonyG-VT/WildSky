import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { packSheets } from '../../tools/direction/import-sheets.mjs';
import run from '../../content/story/run.json';
import blocking from '../../content/story/blocking.json';
import type { Scene } from '../../src/direction/sheet.ts';

const parts = run.parts.slice(0, 5);
const bundles = parts.map(({ id }) => JSON.parse(readFileSync('content/story/beats/' + id + '.json', 'utf8')) as
    { part: string; visits: Scene[] });
const scenes = bundles.flatMap(bundle => bundle.visits);
const folder = process.env.WILDSKY_BEATS ?? join(homedir(), 'ai-runs/aetherwild-direction-2026-12-14/02/first-stretch/beats');

// Use the actual signed sources on the studio machine. Elsewhere, the same
// swap and fault tests run with the checked-in scenes as a fresh signed set.
function sources(original = false) {
    const director = new Map<string, Buffer>(), world = new Map<string, Buffer>();
    for (const [index, scene] of scenes.entries()) {
        const key = scene.part + '.' + scene.visit;
        const name = String(index + 1).padStart(2, '0') + '-' + scene.part + '-' + scene.visit;
        const staged = Buffer.from(JSON.stringify(scene));
        const bytes = original ? readFileSync(join(folder, name + '.json')) : staged;
        const stage = { ...blocking[key as keyof typeof blocking] };
        if (!original) stage.sheet = createHash('sha256').update(bytes).digest('hex');
        director.set(name + '.json', bytes);
        world.set(name + '.json', staged);
        world.set(name + '.blocking.json', Buffer.from(JSON.stringify(stage)));
    }
    return { director, world };
}

it('keeps the complete 26 scenes and blocking in run order with no first-stretch markers', () => {
    expect(parts.every(part => !part.marker)).toBe(true);
    expect(scenes).toHaveLength(26);
    expect(Object.keys(blocking)).toEqual(scenes.map(scene => scene.part + '.' + scene.visit));
    const original = !!process.env.WILDSKY_BEATS || existsSync(folder);
    const { director, world } = sources(original);
    const files = packSheets(director, world);
    for (const bundle of bundles) expect(files.get('beats/' + bundle.part + '.json')).toEqual(bundle);
    if (original) expect(files.get('blocking.json')).toEqual(blocking);
});

const name = '03-ferry-greeting.json', sidecar = '03-ferry-greeting.blocking.json';
it('swaps the stage with the same six files, keeping every line and branch', () => {
    const { director, world } = sources();
    const first = packSheets(director, world);
    const scene = JSON.parse(world.get(name)!.toString());
    const stage = JSON.parse(world.get(sidecar)!.toString());
    scene.cast.child[0] += .1;
    scene.actors.child.position = scene.cast.child;
    scene.actors.child.facing = 'gale';
    scene.view.eye[0] += .2;
    scene.view.aim[1] += .1;
    scene.view.fov += 1;
    stage.shots.pair.eye = scene.view.eye;
    stage.marks.Meet.child.position = scene.cast.child;
    world.set(name, Buffer.from(JSON.stringify(scene)));
    world.set(sidecar, Buffer.from(JSON.stringify(stage)));
    const next = packSheets(director, world);
    expect([...next.keys()]).toEqual([...first.keys()]);
    expect(next.size).toBe(6);
    const ferry = structuredClone(first.get('beats/ferry.json'));
    ferry.visits[1] = scene;
    first.set('beats/ferry.json', ferry);
    first.get('blocking.json')['ferry.greeting'] = stage;
    expect(next).toEqual(first);
});

it('names any changed script, unsigned sheet, missing shot, mark or pair', () => {
    const { director, world } = sources();
    const scene = JSON.parse(world.get(name)!.toString());
    const stage = JSON.parse(world.get(sidecar)!.toString());
    function refused(file: string, value: unknown) {
        const changed = new Map(world);
        changed.set(file, Buffer.from(JSON.stringify(value)));
        expect(() => packSheets(director, changed)).toThrow(name);
    }
    refused(name, { ...scene, first: ['Greet', 'Meet'] });
    refused(name, { ...scene, actors: { ...scene.actors, child: { ...scene.actors.child, knows: [] } } });
    refused(name, { ...scene, view: { ...scene.view, controls: scene.view.controls + ' ' } });
    scene.lines['1.01'].text += ' ';
    refused(name, scene);
    refused(sidecar, { ...stage, sheet: createHash('sha256').update(director.get(name)!).update('\n').digest('hex') });
    refused(sidecar, { ...stage, shots: {} });
    refused(sidecar, { ...stage, marks: {} });
    world.delete(sidecar);
    expect(() => packSheets(director, world)).toThrow(sidecar);
});
