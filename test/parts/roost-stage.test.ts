import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    AppBase, AppOptions, ASPECT_MANUAL, Asset, CameraComponentSystem, ContainerHandler, Entity, NullGraphicsDevice,
    RenderComponentSystem, meshoptInitialize
} from 'playcanvas';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { expect, it, vi } from 'vitest';
import type { Shell } from '../../src/game/shell.ts';
import { loadContainer } from '../../src/actors/gearlings/gearling.js';
import { createStage, type Stage } from '../../src/parts/roost/stage.ts';
import { stageReach, whistleSeconds, workingStand } from '../../src/parts/roost/stage-reach.ts';
import { cameraViews } from '../../src/parts/roost/view.ts';
import { lipCheck } from './roost-lip.ts';
import { sightCheck } from './roost-rows.ts';

meshoptInitialize({ decoder: MeshoptDecoder });
const local = (url: string) => resolve(url.split('?')[0].replace(/^\//, ''));

// Keep the shipping geometry, skeleton and clips. Only image decoding is unavailable
// on the CPU device, just as in test/movement/sole-contact.test.ts.
function loadAssets(app: AppBase) {
    vi.stubGlobal('fetch', async (url: string) => ({
        ok: true, json: async () => JSON.parse(readFileSync(local(url), 'utf8'))
    }));
    vi.spyOn(app.assets, 'loadFromUrlAndFilename').mockImplementation((url, name, type, done) => {
        const bytes = readFileSync(local(url)), length = bytes.readUInt32LE(12);
        const json = JSON.parse(bytes.toString('utf8', 20, 20 + length));
        delete json.images;
        delete json.textures;
        delete json.materials;
        for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.material;
        bytes.fill(32, 20, 20 + length);
        bytes.write(JSON.stringify(json), 20, length);
        const contents = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
        const asset = new Asset(name, type, { url: name, contents });
        app.assets.add(asset);
        asset.ready(() => done(null, asset));
        asset.once('error', done);
        app.assets.load(asset);
    });
}

it.each(['high', 'low'])('holds the line and seats the crew on the fixed layout (%s)', async tier => {
    const device = new NullGraphicsDevice(), app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem, CameraComponentSystem];
    options.resourceHandlers = [ContainerHandler];
    app.init(options);
    loadAssets(app);
    try {
        const haven = new Entity('Morning in Highwind Haven'), old = new Entity('Gearling digger');
        app.root.addChild(haven);
        haven.addChild(old);
        const slate = new Entity('Market slate'), placed = new Entity('Market slate');
        haven.addChild(slate);
        haven.addChild(placed);
        placed.setPosition(-62,1.84,3.73);
        const name = 'roost-' + tier + '.glb';
        const { container } = await loadContainer(app, 'art/3d/roost/' + name, name);
        const frame = container.instantiateRenderEntity();
        haven.addChild(frame);
        const camera = new Entity('camera');
        app.root.addChild(camera);
        camera.addComponent('camera');
        camera.setPosition(0, 3.75, 9);
        camera.lookAt(0, 1.03, .2);
        camera.camera!.fov = 38;
        camera.camera!.aspectRatioMode = ASPECT_MANUAL;
        camera.camera!.aspectRatio = 16 / 9;
        Object.assign(device.canvas, {getBoundingClientRect: () => ({left: 0, top: 0, width: 1920, height: 1080})});
        const shell = { stage: {app, camera, device}, params: {tier} } as unknown as Shell;
        const stage = await createStage(shell);
        expect(slate.enabled).toBe(false);
        expect(placed.enabled).toBe(true);
        const at = (name: string) => app.root.findByName(name)!;
        const pos = (slug: string) => {
            const {x, y, z} = (at('roost.' + slug) ?? at('waiting.' + slug)).getPosition();
            return [x, y, z].map(v => +v.toFixed(5));
        };
        const wait = (frames: number) => { for (let i = 0; i < frames; i++) stage.tick(1 / 30); };
        const seat = (n: number) => { stage.move(n, 'seat', 2); wait(61); };
        expect(stage.temporary).toBe(false);
        expect(haven.find(node => node.name === 'Rafi.roost')).toHaveLength(1);
        const solids = frame.find(node => node.name.endsWith('.collision'));
        expect(solids).toHaveLength(11);
        expect(solids.every(node => !node.enabled)).toBe(true);
        expect(old.enabled).toBe(false);
        expect(at('chalk.blank').enabled).toBe(true);
        for (let i = 1; i <= 10; ++i) {
            const suffix = String(i).padStart(2, '0');
            const pad = at('pad.' + suffix).getPosition();
            const plate = at('plate.' + suffix).getPosition();
            const [x,y,z] = stage.point(`pad.${i}`);
            const [u,v,w] = stage.point(`bell.${i}`);
            expect(Math.hypot(pad.x - x, pad.y + .1 - y, pad.z + .11 - z)).toBeLessThan(.00001);
            expect(Math.hypot(plate.x - u, plate.y - v, plate.z + .01 - w)).toBeLessThan(.00001);
            expect(at('bell.' + suffix)).toBeTruthy();
            expect(stage.project(stage.point(`bell.${i}`)).visible).toBe(true);
        }
        for (let i = 4; i <= 10; ++i) stage.friend(i, i < 9 ? 'line' : 'fence');
        stage.tick(0);
        stage.show(3, false);
        const guide = at('climbing.post');
        const guideHome = guide.getLocalPosition().clone(), front = guide.getLocalRotation().clone();
        const saveView = (shot: string) => {
            const proof = sightCheck(camera,frame,at('Rafi') as Entity);
            if (process.env.ROOST_SIGHTS) writeFileSync(resolve(process.env.ROOST_SIGHTS,
                tier + '-' + shot + '.json'), JSON.stringify(proof,null,2) + '\n');
            return proof;
        };
        // Positive control. With the original view and both runners out the
        // front guide covered the last pad, even though its centre was visible.
        camera.setPosition(0,3.25,5.96);
        camera.lookAt(0,.85,-.16);
        camera.camera!.fov = 36;
        expect(saveView('before').rows[9].platform.blocked).toBeGreaterThan(0);
        stage.move(4, 'seat', 3);
        wait(42);
        const winch = app.root.findByName('waiting.crawler');
        if (winch) expect(winch.findByName('hook')!.getPosition().y - .02).toBeCloseTo(1.21, 5);
        wait(14);
        expect(pos('crawler')).toEqual([.956, .875, .045]);
        expect(guide.getLocalPosition().equals(guideHome)).toBe(true);
        expect(guide.getLocalRotation().equals(front)).toBe(true);
        wait(35);
        stage.show(4, false);
        expect(at('chalk.4').enabled).toBe(true);
        expect(pos('crawler')).toEqual([.64, 1.2, -.274]);
        expect(pos('flyer')).toEqual([2.52, 1.44, .35]);
        stage.move(5, 'seat', 2);
        wait(31);
        expect(pos('flyer')).toEqual([2.52, 1.44, .35]);
        wait(30);
        expect(pos('flyer')).toEqual([1.28, 1.2, -.274]);
        stage.show(5, false);
        for (const miss of ['bump', 'skip', 'no-pad'] as const) {
            stage.move(6, 'line', 2, miss);
            wait(61);
            expect(pos('hopper')).toEqual([-1.28, .116, .705]);
        }
        seat(6);
        stage.show(6, true);
        expect(at('cover.dropped').enabled).toBe(true);
        expect(at('chalk.5').enabled).toBe(true);
        stage.mark([0, 6], true);
        wait(1);
        expect(at('covered.tick').enabled).toBe(true);
        expect(at('tick.6').enabled).toBe(true);
        seat(7);
        expect(pos('digger')).toEqual([-.64, .4, -.274]);
        expect(pos('tractor')).toEqual([.866, .06, 2.11]);
        stage.move(7, 'line', 1);
        wait(31);
        expect(pos('digger')).toEqual([-.02, .06, 2.11]);
        seat(7);
        seat(8);
        stage.show(8, true);
        expect(at('chalk.8').enabled).toBe(true);
        expect(pos('grabber')).toEqual([2.821, .06, -1.155]);
        stage.move(9, 'line', 1);
        stage.move(10, 'line', 1);
        wait(31);
        seat(9);
        expect(pos('paddleboat')).toEqual([1.72, .06, 2.11]);
        seat(10);
        const clapper = at('chime.clapper');
        const resting = clapper.getLocalPosition().clone();
        const bell = at('bell.03'), still = bell.getLocalRotation().clone();
        stage.bell(3);
        wait(2);
        expect(clapper.getLocalPosition().equals(resting)).toBe(true);
        expect(bell.getLocalRotation().equals(still)).toBe(false);
        stage.bell(0);
        stage.show(10, true);
        expect(clapper.getLocalPosition().x).toBeCloseTo(resting.x - .124, 6);
        stage.bell(0);
        stage.show(10, false);
        expect(clapper.getLocalPosition().x).toBeCloseTo(resting.x - .124, 6);
        vi.stubGlobal('innerWidth',1920);
        vi.stubGlobal('innerHeight',1080);
        const view = cameraViews(shell);
        for (const shot of ['greetings','whole']) {
            view.tick(shot, 2, 0);
            const proof = saveView(shot);
            const [left,top,right,bottom] = proof.bounds;
            expect(left > 0 && right < 1920 && top > 0 && bottom < 1080).toBe(true);
            for (const row of proof.rows) for (const part of [row.platform,row.friend]) {
                expect(part.samples).toBeGreaterThan(500);
                expect(part.blocked, shot + ' / ' + row.pad).toBe(0);
            }
        }
        stage.gesture('draw');
        stage.drawing(true);
        wait(121);
        expect(clapper.getLocalPosition().equals(resting)).toBe(true);
        expect(at('chalk.10').enabled).toBe(true);
        expect(at('cover.open').enabled).toBe(true);
        expect(at('Rafi.drawing').enabled).toBe(true);
        const child = new Entity('Skywright');
        app.root.addChild(child);
        child.addComponent('render', { type: 'box' });
        child.setPosition(...workingStand('whistle')!.feet);
        const reach = stageReach({stage: {app}} as unknown as Shell, stage);
        const pipe = at('whistle'), hook = at('whistle.home');
        const home = pipe.getPosition().clone(), fixed = hook.getPosition().clone();
        const grip = home.clone().set(0, -.06, .0215);
        reach.tick(reach.tap('whistle') + whistleSeconds * .5);
        expect(pipe.getEulerAngles().x).toBeCloseTo(-48, 3);
        expect(pipe.getPosition().y).toBeCloseTo(.978, 6);
        expect(pipe.getPosition().z).toBeCloseTo(.039, 6);
        expect(reach.lifted()).toBe(false);
        child.translate(0, 0, .25);
        reach.tick(.016);
        expect(reach.active()).toBe(false);
        expect(pipe.getPosition().equals(home)).toBe(true);
        expect(pipe.getEulerAngles().x).toBeCloseTo(0);
        child.setPosition(...workingStand('whistle')!.feet);
        reach.tick(reach.tap('whistle'));
        // Frame 23 in the fixed reach table, left shoulder and grip limit.
        const shoulder = home.clone().set(1.9647, .9684, .2927);
        view.tick('loan', 2, 0);
        const check = lipCheck(camera, pipe as Entity, at('Skywright at a work spot') as Entity);
        const lip = [];
        const times = new Set(Array.from({ length: 481 }, (_, i) => i * 1000 * whistleSeconds / 480));
        // Include each movie frame as well as the 2 ms sweep.
        for (let i = 0; i / 60 < whistleSeconds; i++) times.add(i * 1000 / 60);
        let last = 0;
        for (const ms of [...times].sort((a, b) => a - b)) {
            if (ms > last) reach.tick((ms - last) / 1000);
            last = ms;
            lip.push({ms, ...check()});
            const palm = at('left glove').getPosition();
            expect(pipe.getWorldTransform().transformPoint(grip).distance(palm)).toBeLessThan(.00001);
            expect(shoulder.distance(palm)).toBeLessThan(.44);
            expect(hook.getPosition().equals(fixed)).toBe(true);
        }
        if (process.env.ROOST_LIP) writeFileSync(resolve(process.env.ROOST_LIP, tier + '.json'), JSON.stringify(lip));
        for (const row of lip) expect(row.gap, row.nearest + ' at ' + row.ms + ' ms').toBeGreaterThan(0);
        expect(reach.lifted()).toBe(true);
        expect(pipe.getPosition().y).toBeCloseTo(1.002, 6);
        expect(pipe.getPosition().z).toBeCloseTo(.076, 6);
        expect(pipe.getEulerAngles().x).toBeCloseTo(0);
        reach.destroy();
        stage.whistle(false);
        expect(at('whistle').enabled).toBe(false);
        // The frame belongs to Haven and survives quitting in mid-strike.
        stage.show(10, true);
        stage.bell(3);
        stage.bell(0);
        wait(2);
        stage.destroy();
        stage.destroy();
        expect(at('cover.open').enabled).toBe(true);
        expect(at('cover.dropped').enabled).toBe(false);
        expect(at('chalk.blank').enabled).toBe(true);
        expect(at('chalk.10').enabled).toBe(false);
        expect(at('whistle').enabled).toBe(true);
        expect(pipe.getPosition().equals(home)).toBe(true);
        expect(bell.getLocalRotation().equals(still)).toBe(true);
        expect(clapper.getLocalPosition().equals(resting)).toBe(true);
        expect(solids.every(node => !node.enabled)).toBe(true);
        expect(old.enabled).toBe(true);
        expect(slate.enabled).toBe(true);
        expect(guide.getLocalPosition().equals(guideHome)).toBe(true);
        expect(guide.getLocalRotation().equals(front)).toBe(true);
        expect(at('The roost lesson')).toBeFalsy();
        // The shell's Quit path unloads Haven before the run stops its part.
        const next = await createStage({ stage: {app, camera, device}, params: {tier} } as unknown as Shell);
        next.show(10, false);
        expect(guide.getLocalRotation().equals(front)).toBe(false);
        next.bell(0);
        haven.destroy();
        expect(() => next.destroy()).not.toThrow();
        expect(at('The roost lesson')).toBeFalsy();
    } finally {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        app.destroy();
    }
});

it('meets the 57 surveyed contacts without editing the walking child or showing two children', () => {
    const layout = JSON.parse(readFileSync('engine-tests/staging/gearlings/layout/02-roost/asks.json', 'utf8'));
    const device = new NullGraphicsDevice(), app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app.init(options);
    try {
        const child = new Entity('Skywright');
        app.root.addChild(child);
        child.addComponent('render', { type: 'box' });
        const proxy = stageReach({stage: {app}} as unknown as Shell, {pipePitch: () => 0} as Stage);
        const aliases: Record<string, string> = {
            'pier.barrel.push': 'barrel', 'waiting.hopper': 'hopper', 'slate.face': 'board',
            'roof.crawler.snag': 'roof.4', 'roof.flyer.snag': 'roof.5', 'whistle.prop': 'whistle'
        };
        let count = 0;
        for (const ask of layout.asks) for (const row of ask.reaches) {
            const key = aliases[row.id] ?? row.id.split('.').slice(0, 2).join('.');
            const start = [...row.stand.pos] as [number, number, number];
            const pushed = ask.id === '13-barrel-aside';
            if (pushed) start[0]--;
            child.setPosition(...start);
            expect(workingStand(key)?.drop).toBe(Math.min(.32, row.stand.drop));
            proxy.tick(proxy.tap(key) + (pushed ? 1.1 : 0));
            expect(child.render!.enabled).toBe(false);
            const stand = app.root.findByName('Skywright at a work spot')!;
            expect(stand.enabled).toBe(true);
            const palm = stand.findByName(row.side === 'L' ? 'left glove' : 'right glove')!.getPosition();
            const error = Math.hypot(palm.x - row.point[0], palm.y - row.point[1], palm.z - row.point[2]);
            expect(error, ask.id + ' / ' + row.id).toBeLessThan(.00001);
            expect(child.getPosition().x).toBeCloseTo(start[0]);
            proxy.cancel();
            expect(child.render!.enabled).toBe(true);
            expect(stand.enabled).toBe(false);
            count++;
        }
        expect(count).toBe(57);
        proxy.tap('board');
        child.translate(0, 0, .25);
        proxy.tick(.05);
        expect(proxy.active()).toBe(false);
        proxy.destroy();
        expect(app.root.findByName('Skywright at a work spot')).toBeNull();
    } finally {
        app.destroy();
    }
});
