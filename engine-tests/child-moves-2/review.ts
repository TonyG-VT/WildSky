import {
    AnimClip, AnimEvaluator, DefaultAnimBinder, Entity, PROJECTION_ORTHOGRAPHIC, Vec3,
    FILLMODE_NONE, type AnimTrack, type AppBase, type ContainerResource, type GraphNode, type RenderComponent
} from 'playcanvas';
import { boot } from '../../src/stage/boot';
import { initDecoders } from '../../src/stage/decoders';
import { Stage } from '../characters/page/lib/stage.js';
import { Ground } from '../characters/page/lib/shapes.js';
import { bindPortableGrip, gripWindow } from './portable-grip.mjs';

type Move = { id: string; label: string; frames: number; groups: string[]; contact: { side?: string; first?: number; last?: number } };
type Manifest = { fps: number; clips: Move[] };
type CurvePath = AnimTrack['curves'][number]['paths'][number];
const looks: Record<string, string> = { face: 'child-moves-face.glb', body: 'child-moves.glb' };
const base = import.meta.env.BASE_URL;
const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const status = document.querySelector<HTMLElement>('#status')!;
const look = document.querySelector<HTMLSelectElement>('#look')!;
const move = document.querySelector<HTMLSelectElement>('#move')!;
const camera = document.querySelector<HTMLSelectElement>('#camera')!;
const seek = document.querySelector<HTMLInputElement>('#seek')!;
const frame = document.querySelector<HTMLOutputElement>('#frame')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const proof = { ready: false, error: '', webgpu: false };
Object.assign(window, { childMoves: proof });

function fail(error: unknown) {
    proof.ready = false;
    proof.error = error instanceof Error ? error.message : String(error);
    status.textContent = proof.error;
    play.disabled = seek.disabled = true;
}

// An unresolved transform would silently disappear from playback. Report the node and clip instead.
// Named face morphs use the same weight handler as PlayCanvas's state-graph binder.
class ReviewBinder extends DefaultAnimBinder {
    override resolve(path: CurvePath) {
        const property = path.propertyPath[0];
        const target = property.startsWith('weight.')
            ? this.handlers.weight(this.findNode(path), property.slice('weight.'.length))
            : super.resolve(path);
        if (!target) throw new Error(`Cannot animate ${path.entityPath.join('/')} · ${property}`);
        return target;
    }
}

function load(app: AppBase, file: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(`${base}child-moves-2/${file}`, file, 'container', (error, asset) => {
            if (error || !asset?.resource) reject(new Error(`Loading ${file} failed: ${error ?? 'empty container'}`));
            else resolve(asset.resource as ContainerResource);
        });
    });
}

async function run() {
    if (q.has('film')) document.body.classList.add('filming');
    initDecoders(base);
    const { app, device } = await boot(canvas, { maxPixelRatio: 1 });
    proof.webgpu = device.isWebGPU;
    const stage = new Stage(app, device, {}, {});
    stage.ground(new Ground(), 64);
    const view = stage.camera as Entity;
    view.camera!.projection = PROJECTION_ORTHOGRAPHIC;
    app.setCanvasFillMode(FILLMODE_NONE);

    const response = await fetch(`${base}child-moves-2/moves.json`);
    if (!response.ok) throw new Error(`Cannot load moves.json (${response.status})`);
    const manifest = await response.json() as Manifest;
    if (!(manifest.fps >= 24) || !manifest.clips.length) throw new Error('Missing movements or invalid clip rate');
    for (const clip of manifest.clips) move.add(new Option(clip.label, clip.id));
    function choose(select: HTMLSelectElement, value: string | null) {
        if (value === null) return;
        if (![...select.options].some(o => o.value === value)) throw new Error(`Unknown ${select.id}: ${value}`);
        select.value = value;
    }
    choose(move, q.get('move'));
    choose(look, q.get('look'));
    choose(camera, q.get('camera'));

    const cache = new Map<string, Promise<ContainerResource>>();
    const groupNames = new Set(manifest.clips.flatMap(clip => clip.groups));
    let generation = 0;
    let actor: Entity | undefined;
    let evaluator: AnimEvaluator;
    let playingClip: AnimClip;
    let grip: ReturnType<typeof bindPortableGrip> | null = null;
    let selected: Move;
    let running = false;
    let time = 0;
    const probes: Record<string, GraphNode> = {};
    const probeNames = ['Hip', 'Head', 'R_PalmSocket', 'L_PalmSocket', 'R_PinchSocket', 'L_PinchSocket',
        'R_Foot', 'L_Foot', 'R_ToeBase', 'L_ToeBase', 'MoveProp'];

    function pose(seconds: number) {
        playingClip.time = Math.min(playingClip.track.duration, Math.max(0, seconds));
        evaluator.update(0);
        grip?.update(playingClip.time * manifest.fps);
    }

    function drawTime(seconds: number) {
        time = Math.min(playingClip.track.duration, Math.max(0, seconds));
        pose(time);
        const value = Math.min(selected.frames, Math.round(time * manifest.fps) + 1);
        seek.value = String(value);
        frame.value = `${value} / ${selected.frames}`;
    }

    function pause() {
        running = false;
        play.textContent = 'Play';
    }

    // Frame the entire shot once. A fixed camera and 10 cm floor grid expose planted-foot drift.
    function fitCamera() {
        if (!actor || !playingClip) return;
        const shot = camera.value;
        const hand = shot === 'right' ? 'R' : 'L';
        const handShot = shot === 'right' || shot === 'left';
        const markers = handShot ? [hand + '_PalmSocket', hand + '_PinchSocket'] :
            shot === 'feet' ? ['L_Foot', 'R_Foot', 'L_ToeBase', 'R_ToeBase'] : probeNames.filter(n => n !== 'MoveProp');
        const direction = new Vec3(-.82, .24, .92);
        if (shot === 'side') direction.set(-1, .10, .04);
        else if (handShot) direction.set(hand === 'R' ? -1 : 1, .32, .72);
        else if (selected.contact.side === 'L') direction.set(.88, .29, .71);
        else if (selected.id === 'climb-ladder') direction.set(-1, .14, -.44);
        direction.normalize();
        const right = new Vec3().cross(Vec3.UP, direction).normalize();
        const up = new Vec3().cross(direction, right).normalize();
        const min = new Vec3(Infinity, Infinity, Infinity);
        const max = new Vec3(-Infinity, -Infinity, -Infinity);
        const include = (p: Vec3) => {
            const v = new Vec3(p.dot(right), p.dot(up), p.dot(direction));
            min.min(v);
            max.max(v);
        };
        const prop = (grip?.group ?? probes.MoveProp) as Entity;
        const renders = prop.findComponents('render') as RenderComponent[];
        for (let n = 0; n <= 32; n++) {
            pose(playingClip.track.duration * n / 32);
            for (const name of markers) {
                const p = probes[name].getPosition();
                include(p);
                if (name === 'Head') include(new Vec3(p.x, p.y + .20, p.z));
            }
            if (!handShot && shot !== 'feet') {
                for (const render of renders) {
                    if (!render.entity.enabled || !render.enabled) continue;
                    for (const mesh of render.meshInstances) {
                        const { center, halfExtents: h } = mesh.aabb;
                        for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
                            include(new Vec3(center.x + x * h.x, center.y + y * h.y, center.z + z * h.z));
                        }
                    }
                }
            }
        }
        pose(time);
        const mid = new Vec3().add2(min, max).mulScalar(.5);
        const target = new Vec3().addScaled(right, mid.x).addScaled(up, mid.y).addScaled(direction, mid.z);
        const padding = handShot ? .075 : (shot === 'feet' ? .10 : .13);
        const aspect = canvas.width / Math.max(1, canvas.height);
        view.camera!.orthoHeight = Math.max((max.y - min.y) / 2 + padding, ((max.x - min.x) / 2 + padding) / aspect);
        view.setPosition(target.clone().addScaled(direction, 3.5));
        view.lookAt(target);
    }

    function resize() {
        const panel = document.querySelector('aside')!;
        app.resizeCanvas(innerWidth, Math.max(100, innerHeight - panel.offsetHeight));
        fitCamera();
    }

    async function select(id: string, body: string) {
        choose(move, id);
        choose(look, body);
        pause();
        const ticket = ++generation;
        proof.ready = false;
        proof.error = '';
        play.disabled = seek.disabled = true;
        status.textContent = 'Loading the movement…';
        const filename = looks[body];
        let promise = cache.get(filename);
        if (!promise) {
            promise = load(app, filename);
            cache.set(filename, promise);
        }
        let resource: ContainerResource;
        try { resource = await promise; }
        catch (error) {
            cache.delete(filename);
            if (ticket === generation) throw error;
            return;
        }
        if (ticket !== generation) return;
        const clip = manifest.clips.find(c => c.id === id)!;
        const track = resource.animations.map(a => a.resource).find(t => t?.name === id);
        if (!track) throw new Error(`${filename} has no clip named ${id}`);
        if (Math.abs(track.duration - (clip.frames - 1) / manifest.fps) > 1.1 / manifest.fps) {
            throw new Error(`${id}: exported duration disagrees with moves.json`);
        }
        grip = null;
        actor?.destroy();
        actor = resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        app.root.addChild(actor);
        if (!(actor.findComponents('render') as RenderComponent[]).some(r => r.meshInstances.some(m => m.skinInstance))) {
            throw new Error(`${filename} has no skinned body`);
        }
        for (const name of probeNames) {
            const node = actor.findByName(name);
            if (!node) throw new Error(`${filename} has no ${name}`);
            probes[name] = node;
        }
        for (const name of groupNames) {
            const node = actor.findByName(name);
            if (!node) throw new Error(`${filename} has no prop group ${name}`);
            node.enabled = clip.groups.includes(name);
        }
        selected = clip;
        playingClip = new AnimClip(track, 0, 1, false, false);
        evaluator = new AnimEvaluator(new ReviewBinder(actor));
        evaluator.addClip(playingClip);
        const window = gripWindow(clip);
        if (window) {
            const group = actor.findByName(window.group);
            if (!group || group.parent !== probes.MoveProp) throw new Error('Portable prop is missing its animated carrier');
            pose(window.first / manifest.fps);
            grip = bindPortableGrip(group, probes[clip.contact.side + "_PalmSocket"], window);
        }
        seek.max = String(clip.frames);
        time = 0;
        resize();
        drawTime(time);
        status.textContent = '';
        play.disabled = seek.disabled = false;
        proof.ready = true;
    }

    const change = () => { select(move.value, look.value).catch(fail); };
    look.onchange = move.onchange = change;
    camera.onchange = fitCamera;
    seek.oninput = () => { pause(); drawTime((Number(seek.value) - 1) / manifest.fps); };
    play.onclick = () => {
        if (running) { pause(); return; }
        if (time >= playingClip.track.duration) drawTime(0);
        running = true;
        play.textContent = 'Pause';
    };
    app.on('update', (dt: number) => {
        if (!running || !proof.ready) return;
        drawTime(time + dt);
        if (time >= playingClip.track.duration) pause();
    });
    addEventListener('resize', resize);
    Object.assign(proof, {
        looks: Object.keys(looks), clips: manifest.clips, fps: manifest.fps, select,
        view(shot: string) { choose(camera, shot); fitCamera(); },
        async at(n: number) {
            if (!proof.ready || !Number.isInteger(n) || n < 0 || n >= selected.frames) throw new Error('Frame outside selected clip');
            pause();
            drawTime(n / manifest.fps);
            await new Promise<void>(resolve => app.once('frameend', () => resolve()));
            const positions = Object.fromEntries(probeNames.map(name => {
                const { x, y, z } = probes[name].getPosition();
                return [name, [x, y, z]];
            }));
            const portable = grip ? {
                group: grip.group.name, attached: grip.group.parent === probes[selected.contact.side + "_PalmSocket"],
                matrix: Array.from(grip.group.getWorldTransform().data)
            } : null;
            return { positions, portable };
        }
    });
    app.start();
    await select(move.value, look.value);
}

run().catch(fail);
