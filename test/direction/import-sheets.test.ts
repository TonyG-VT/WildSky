import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { packHalf, packSheets } from '../../tools/direction/import-sheets.mjs';
import run from '../../content/story/run.json';
import blocking from '../../content/story/blocking.json';
import type { Scene } from '../../src/direction/sheet.ts';
import { catalog, beatShot } from '../../src/direction/bindings.ts';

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
        let staged = Buffer.from(JSON.stringify(scene));
        const bytes = original ? readFileSync(join(folder, name + '.json')) : staged;
        // Recreate the exact pre-ruling World input for the signed comparison.
        // The output still has to equal the installed bundle, including 1.33-b.
        if (original && key === 'ferry.islands') {
            const source = JSON.parse(bytes.toString());
            staged = Buffer.from(JSON.stringify({
                ...scene, lines: { ...scene.lines, '1.33-b': source.lines['1.33-b'] }
            }));
        }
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

function edit(world: Map<string, Buffer>, file: string, change: (data: any) => void) {
    const data = JSON.parse(world.get(file)!.toString());
    change(data);
    world.set(file, Buffer.from(JSON.stringify(data)));
}
const job = '04-ferry-job.json', islands = '10-ferry-islands.json';
const findBeat = (scene: any, id: string) => scene.beats.find((beat: { id: string }) => beat.id === id);
function explore(world: Map<string, Buffer>) {
    edit(world, job, scene => {
        const beat = findBeat(scene, 'Explore');
        beat.camera = 'explore';
        Object.assign(beat.view, {
            first: 'From the stern corner of the helm deck: Gale whole at the wheel, turned to him, her arm out toward the bow; the boy beside her, his face turned up to her; the open deck and the bow ahead, an island past it.',
            before: ['gale', 'child'], during: ['gale', 'child', 'bow']
        });
        scene.cast.child[0] += .125;
    });
    edit(world, '04-ferry-job.blocking.json', stage => { stage.shots.explore = stage.shots.pair; });
}
function sail(world: Map<string, Buffer>) {
    edit(world, islands, scene => { findBeat(scene, 'Sail').camera = 'islandsView'; });
    edit(world, '10-ferry-islands.blocking.json', ({ shots }) => {
        if (shots.follow.byBeat) delete shots.follow.byBeat.Sail;
    });
}

it('takes the Director’s follow beats and World’s nested shots without rewriting the sidecars', () => {
    const { director, world } = sources();
    const before = new Map<string, any>();
    for (const [file, ids] of [[job, []], [islands, ['Sail']], ['18-town-walk.json', ['Jerk','Shake']]] as const) {
        const path = file.replace('.json', '.blocking.json');
        edit(world, path, stage => {
            const { follow } = stage.shots;
            for (const [i, id] of ids.entries()) {
                const held = { ...follow, fov: 49 + i, follow: undefined, byBeat: undefined };
                follow.byBeat = { ...follow.byBeat, [id]: held };
            }
        });
        before.set(file.slice(3,-5).replace('-', '.'), JSON.parse(world.get(path)!.toString()));
    }
    const result = packSheets(director, world);
    for (const [key, stage] of before) expect(result.get('blocking.json')[key]).toEqual(stage);
});

it('refuses contradictory held shots when converting the old camera edits', () => {
    for (const [file, id, camera] of [[islands, 'Sail', 'islandsView'], ['18-town-walk.json', 'Jerk', 'showing']]) {
        const { director, world } = sources();
        edit(world, file, scene => { findBeat(scene, id).camera = camera; });
        edit(world, file.replace('.json', '.blocking.json'), ({ shots }) => {
            const hold = shots[camera];
            shots.follow.byBeat = { [id]: { ...hold, fov: hold.fov + 1 } };
        });
        expect(() => packSheets(director, world)).toThrow(file);
    }
});

function townShots() {
    const { director, world } = sources();
    const file = '18-town-walk.json';
    edit(world, file, scene => {
        for (const id of ['Jerk', 'Shake']) findBeat(scene, id).camera = 'showing';
    });
    edit(world, '18-town-walk.blocking.json', ({ shots }) => {
        if (!shots.follow.byBeat) return;
        delete shots.follow.byBeat.Jerk;
        delete shots.follow.byBeat.Shake;
    });
    const result = packSheets(director, world);
    const walk = result.get('beats/town.json').visits[0];
    expect(walk).toEqual(JSON.parse(director.get(file)!.toString()));
    const { follow, showing } = result.get('blocking.json')['town.walk'].shots;
    for (const id of ['Jerk', 'Shake']) expect(follow.byBeat[id]).toEqual(showing);
    return follow;
}

it('18 releases the town shot on first steering and keeps following through Shake', () => {
    const follow = townShots();
    const shot = beatShot(follow, 'Jerk');
    expect(shot(false)).toBe(follow.byBeat.Jerk);
    expect(shot(true, .1)).toBe(follow);
    expect(shot(false, .2)).toBe(follow);
    expect(beatShot(follow, 'Shake', true)(false)).toBe(follow);
});

it('18 ends the whole Jerk and Shake hold by eight seconds', () => {
    const follow = townShots();
    const shot = beatShot(follow, 'Shake');
    expect(shot(false, 7.99)).toBe(follow.byBeat.Shake);
    expect(shot(false, 8)).toBe(follow);
    expect(shot(false, 9)).toBe(follow);
});

it('18 never takes the camera from a child already steering when Jerk lands', () => {
    const follow = townShots();
    const shot = beatShot(follow, 'Jerk', true);
    expect(shot(false, 0)).toBe(follow);
    expect(shot(false, 1)).toBe(follow);
});

it('names any further camera change even with authorised exceptions present', () => {
    const { director, world } = sources();
    explore(world);
    sail(world);
    const other = '11-ferry-approach.json';
    edit(world, other, scene => { findBeat(scene, 'Out').camera = 'follow'; });
    expect(() => packSheets(director, world)).toThrow(other);
});

it('04 Explore keeps follow and the original first, before and during, but takes the staged cast', () => {
    const { director, world } = sources();
    explore(world);
    const result = packSheets(director, world);
    const visit = result.get('beats/ferry.json').visits.find((v: Scene) => v.visit === 'job');
    expect(visit.cast).toEqual(JSON.parse(world.get(job)!.toString()).cast);
    expect(findBeat(visit, 'Explore')).toEqual(findBeat(JSON.parse(director.get(job)!.toString()), 'Explore'));
    expect(catalog.ferry!.job!.beats.Explore!.camera).toBe('follow');
    expect(result.get('blocking.json')['ferry.job'].shots).not.toHaveProperty('explore');
});

it('10 Sail holds only the islands shot within follow until the first input, even if the player stops', () => {
    const { director, world } = sources();
    sail(world);
    const result = packSheets(director, world);
    const visit = result.get('beats/ferry.json').visits.find((v: Scene) => v.visit === 'islands');
    expect(findBeat(visit, 'Sail')).toEqual(findBeat(JSON.parse(director.get(islands)!.toString()), 'Sail'));
    expect(catalog.ferry!.islands!.beats.Sail!.camera).toBe('follow');
    const { follow, islandsView } = result.get('blocking.json')['ferry.islands'].shots;
    expect(follow.byBeat.Sail).toEqual(islandsView);
    const shot = beatShot(follow, 'Sail');
    expect(shot(false)).toBe(follow.byBeat.Sail);
    expect(shot(true)).toBe(follow);
    expect(shot(false)).toBe(follow);
    expect(beatShot(follow, 'Walk')(false)).toBe(follow);
    expect(beatShot(follow, 'Sail')(false)).toBe(follow.byBeat.Sail);
});

it('does not mask another change on either exceptional sheet', () => {
    for (const file of [job, islands]) {
        const { director, world } = sources();
        if (file === job) explore(world);
        else sail(world);
        edit(world, file, scene => { findBeat(scene, file === job ? 'Explore' : 'Sail').view.during.push('gale'); });
        expect(() => packSheets(director, world)).toThrow(file);
    }
});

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

it('imports the two checked halves in turn with exactly the same result as a complete swap', () => {
    const { director, world } = sources();
    const old = packSheets(director, world);
    for (const file of [name, '14-way-in-gap.json']) {
        edit(world, file, scene => { scene.view.fov += 1; });
        edit(world, file.replace('.json', '.blocking.json'), stage => { stage.shots.follow.eye[0] += .25; });
    }
    const ferry = new Map([...world].filter(([file]) => Number(file.slice(0, 2)) <= 13));
    const shore = new Map([...world].filter(([file]) => !ferry.has(file)));
    const first = packHalf(director, ferry, 'ferry', old);
    const full = packSheets(director, world);
    for (const { id } of parts) {
        const path = 'beats/' + id + '.json';
        expect(first.get(path)).toEqual((['pick', 'ferry'].includes(id) ? full : old).get(path));
    }
    for (const [i, key] of Object.keys(blocking).entries())
        expect(first.get('blocking.json')[key]).toEqual((i < 13 ? full : old).get('blocking.json')[key]);
    expect(packHalf(director, shore, 'shore', first)).toEqual(full);
});

it('refuses incomplete or mixed halves, changed words and stale retained signatures by name', () => {
    const { director, world } = sources();
    const old = packSheets(director, world);
    const ferry = new Map([...world].filter(([file]) => Number(file.slice(0, 2)) <= 13));
    const attempt = () => packHalf(director, ferry, 'ferry', old);
    expect(() => packSheets(director, ferry)).toThrow('14-way-in-gap.json');
    expect(() => packHalf(director, world, 'ferry', old)).toThrow('14-way-in-gap.json');
    expect(() => packHalf(director, ferry, 'shore', old)).toThrow('01-pick-title.json');
    ferry.delete(sidecar);
    expect(attempt).toThrow(sidecar);
    ferry.set(sidecar, world.get(sidecar)!);
    edit(ferry, name, scene => { scene.lines['1.01'].text += ' '; });
    expect(attempt).toThrow(name);
    ferry.set(name, world.get(name)!);
    old.get('blocking.json')['way-in.gap'].sheet = 'stale';
    expect(attempt).toThrow('14-way-in-gap.json');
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

it('applies the farm word only after checking the signed count and keeps it through the shore swap', () => {
    const { director, world } = sources();
    // Recreate the earlier signature, even away from the studio machine.
    edit(world, islands, scene => {
        const line = scene.lines['1.33-b'];
        line.text = line.text.replace('farm.', 'tower.');
        line.words.at(-1)[0] = 'tower.';
    });
    director.set(islands, world.get(islands)!);
    edit(world, '10-ferry-islands.blocking.json', stage => {
        stage.sheet = createHash('sha256').update(director.get(islands)!).digest('hex');
    });
    const files = packSheets(director, world);
    const shore = new Map([...world].filter(([file]) => Number(file.slice(0, 2)) >= 14));
    expect(packHalf(director, shore, 'shore', files)).toEqual(files);
    const count = files.get('beats/ferry.json').visits.find((v: Scene) => v.visit === 'islands');
    expect(count).toEqual(scenes.find(v => v.visit === 'islands'));
    count.lines['1.33-b'].words.at(-1)[1] += .01;
    expect(() => packHalf(director, shore, 'shore', files)).toThrow(islands);
    edit(world, islands, scene => { scene.lines['1.33-b'].text += ' '; });
    expect(() => packSheets(director, world)).toThrow(islands);
});
