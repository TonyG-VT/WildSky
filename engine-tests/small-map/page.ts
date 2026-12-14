// The small map's test page. engine-tests/small-map/check.mjs drives it through window.__smallMap; nothing here is
// part of the game.
//
// It shows the island in 3D with the game's own stage and sky at midday, a stand-in child (the game's child
// model) on a scripted 20-second walk, a camera that follows behind it, the controls the map must keep clear of
// (the menu button, the caption card at its biggest, the touch stick, the jump and help buttons, each from the
// game's own styles), and the small map, told each tick where the child is, which way it faces and which way the
// camera looks, the way the game will tell it. The next place changes during the walk: the square (first past
// the map's edge, then on it), the windmill (past the edge), none, then the bakery (beside the child).
//
// The controls come in two arrangements (hook.hud): 'morning', the morning scene's own (its place name, its sum
// hint, its caption line with "Bigger captions" on, the help button, the touch stick and the jump button) under
// the menu button; and 'card', the same with the studio's caption card (src/captions/card.ts) at its biggest in
// place of the scene's caption line. The words are the game's own: lines.json, and the hint the scene writes.
//
// Address switches: ?turn=north (default: the camera's way is up), ?world=0 (no 3D: the map, the controls and
// the walk only, for the cost runs and the films), ?hud=0 (no controls), ?reach=METRES.
import { Asset, Entity, type AnimTrack, type ContainerResource, type RenderComponent, type StandardMaterial } from 'playcanvas';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { startStage, type StartedStage } from '../../src/stage/stage.ts';
import { createSky } from '../../src/world/sky/sky.ts';
import { groundDataOf } from '../../src/world/grass/index.ts';
import { picture } from '../../src/ui/dom.ts';
import { PICTURES } from '../../src/ui/pictures.ts';
import { createSmallMap, type NextPlace, type SmallMapState } from '../../src/ui/small-map.ts';
import { pointerPastEdge, starPastEdge } from '../../src/core/small-map-math.ts';
import words from '../../src/game/morning/lines.json';
import layout from '../../art/3d/greybox/layout.json';
import townUrl from '../../art/3d/greybox/haven-greybox.glb?url';
import { applyIslandLook } from '../greybox/page/island-look.mjs';
import '../../src/ui/menu/menu.css';
import '../../src/captions/card.css';
import '../../src/game/morning/scene.css';

const q = new URLSearchParams(location.search);
const WORLD = q.get('world') !== '0';
const HUD = q.get('hud') !== '0';
const TURN = q.get('turn') === 'north' ? 'north' : 'view';
const REACH = Number(q.get('reach')) > 0 ? Number(q.get('reach')) : undefined;

const DEG = Math.PI / 180;
const wrap = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;
const smooth = (u: number): number => {
    const v = Math.min(1, Math.max(0, u));
    return v * v * (3 - 2 * v);
};

// ------------------------------------------------------------------------------------------------- the walk
/** Where the walk starts: on the path between the roost and the square, facing west. */
const START = { x: -12, z: 6.5, facing: -90 };
/** The way the child faces at game second t: two sudden turnarounds (a key pressed the other way) at 8 s and
 *  9.2 s, smooth turns elsewhere. Degrees, Math.atan2(dx, dz): -90 is west, 180 is north. */
function facingAt(t: number): number {
    if (t < 8) return -90 + (t > 1.5 ? 7 * Math.sin((t - 1.5) * 1.1) : 0);
    if (t < 9.2) return 90;
    if (t < 11) return -90;
    if (t < 12.5) return -90 - 30 * smooth((t - 11) / 1.5);
    if (t < 14) return -120;
    if (t < 16) return -120 - 60 * smooth((t - 14) / 2);
    return 180;
}
/** Metres a second: stands, runs (the morning scene's run is 5.3, its walk 2.8), stops, walks. */
function speedAt(t: number): number {
    if (t < 1.5) return 0;
    if (t < 12.5) return 3.6;
    if (t < 14) return 0;
    return 2.8;
}
/** The next place through the walk (layout.json's places; each one's middle and half its narrower side). */
const PLAN: readonly { at: number; place: string | null }[] = [
    { at: 0, place: 'square' }, { at: 9.5, place: 'windmill' }, { at: 13, place: null }, { at: 15, place: 'bakery' }
];
const WALK_SECONDS = 20;
/** The follow camera: behind the child, swinging round behind it when it turns (game ms to close most of a turn). */
const CAMERA = { back: 6.2, rise: 2.7, look: 1.25, easeMs: 280 };

type Box = { lo: readonly number[]; hi: readonly number[] };
function placeOf(id: string): NextPlace {
    const b = (layout.places as unknown as Record<string, Box>)[id];
    if (!b) throw new Error(`layout.json has no place ${id}`);
    return {
        id, label: id,
        pos: [(b.lo[0]! + b.hi[0]!) / 2, b.lo[1]!, (b.lo[2]! + b.hi[2]!) / 2],
        radius: Math.min(b.hi[0]! - b.lo[0]!, b.hi[2]! - b.lo[2]!) / 2
    };
}

// ------------------------------------------------------------------------------------------------- the hook
interface Measure {
    t: number;
    child: { x: number; z: number; facing: number };
    view: number;
    place: NextPlace | null;
    /** The map's box on the page, and its round window's (the picture's frame: the picture's transform is from its
     *  top-left corner). */
    root: [number, number, number, number];
    win: [number, number, number, number];
    /** The picture: its laid-out size (CSS px, before its transform) and its transform (a, b, c, d, e, f). */
    img: { w: number; h: number; m: [number, number, number, number, number, number] };
    /** The arrow's turn from its transform, degrees clockwise, and its middle on the page. */
    arrow: number;
    arrowAt: [number, number];
    /** The star's middle on the page, or null when it isn't shown. */
    star: [number, number] | null;
    /** The rim point's turn, or null when it isn't shown. */
    toward: number | null;
    state: SmallMapState;
}
type Spot = { x: number; y: number; r: number } | { left: number; top: number; right: number; bottom: number } | null;
interface Hook {
    ready: boolean;
    failed?: string;
    errors: string[];
    info: Record<string, unknown>;
    /** Steps the game clock `frames` times by `ms`; with `measure`, the map as it stands after each step. */
    run(frames: number, ms: number, measure: boolean): Measure[];
    /** Waits for `frames` drawn frames, so the 3D view catches up with the walk. */
    settle(frames?: number): Promise<void>;
    measure(): Measure;
    /** Screen spots for tools/work-spots' check_frame_layout.py: what the map must not cover, and the map, grown by
     *  `margin` px: as a circle, and as the 64 strips the checker takes (its covers are boxes; each strip is as
     *  wide as the circle anywhere in it, so the strips hold the whole circle). */
    layout(margin: number): { things: Record<string, Spot>; covers: Record<string, Spot>; circle: { x: number; y: number; r: number } };
    /** For the pixel checks and films: which of the map's parts are drawn (only their visibility; the map keeps
     *  placing them). */
    show(parts: { star?: boolean; arrow?: boolean; toward?: boolean; rim?: boolean }): void;
    setHidden(hidden: boolean): void;
    /** Off: the map is hidden and no longer told about the walk (for cost runs). On: back, told every tick. */
    attach(on: boolean): void;
    /** Which controls are on the page: 'morning', 'card' or 'none'. */
    hud(which: 'morning' | 'card' | 'none'): void;
    /** Cost: `n` calls to frame() along the walk, without (styled false) or with the page's style worked out after each. */
    cost(n: number, styled: boolean): { calls: number; ms: number; usPerCall: number };
    /** Cost: `frames` animation frames, each stepping the walk 1/60 s (step) or not; with `busy`, the touch stick's
     *  thumb also moves every frame, as it does while the child is steered. */
    loop(frames: number, step: boolean, busy?: boolean): Promise<{ frames: number; ms: number }>;
    /** A camera that trembles: `frames` ticks where the camera's way jumps by up to `amp` degrees each tick (a fixed
     *  seed), and the map's turn after each. */
    tremble(frames: number, amp: number): { input: number; turn: number }[];
}
const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String((e.reason as Error)?.message ?? e.reason)));
const notReady = (): never => { throw new Error('not ready'); };
const hook: Hook = {
    ready: false, errors, info: {},
    run: notReady, settle: () => Promise.reject(new Error('not ready')), measure: notReady, layout: notReady,
    show: notReady, setHidden: notReady, attach: notReady, hud: notReady, cost: notReady,
    loop: () => Promise.reject(new Error('not ready')), tremble: notReady
};
(window as unknown as { __smallMap: Hook }).__smallMap = hook;

// ------------------------------------------------------------------------------------------------- the world
function loadContainer(stage: StartedStage, url: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        const asset = new Asset(url, 'container', { url });
        stage.app.assets.add(asset);
        asset.once('load', () => resolve(asset.resource as ContainerResource));
        asset.once('error', (e: unknown) => reject(new Error(`${url}: ${String(e)}`)));
        stage.app.assets.load(asset);
    });
}
async function model(stage: StartedStage, url: string): Promise<Entity> {
    const root = (await loadContainer(stage, url)).instantiateRenderEntity();
    for (const r of root.findComponents('render') as RenderComponent[]) {
        if (/collision|keepout/i.test(r.entity.name)) r.enabled = false;
    }
    return root;
}

/** The island ground's height under any spot: its triangles laid on a half-metre grid, the highest kept. */
function heightsOf(ground: Entity): (x: number, z: number) => number {
    const cell = 0.5, x0 = -150, z0 = -120, nx = 420, nz = 420;
    const top = new Float32Array(nx * nz).fill(Number.NEGATIVE_INFINITY);
    for (const d of groundDataOf(ground)) {
        const p = d.positions, idx = d.indices;
        for (let t = 0; t + 2 < idx.length; t += 3) {
            const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3;
            const ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
            const bx = p[b]!, by = p[b + 1]!, bz = p[b + 2]!;
            const cx = p[c]!, cy = p[c + 1]!, cz = p[c + 2]!;
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-9) continue;
            const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell - 0.5));
            const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / cell - 0.5));
            const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / cell - 0.5));
            const j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / cell - 0.5));
            for (let j = j0; j <= j1; j++) {
                const pz = z0 + (j + 0.5) * cell;
                for (let i = i0; i <= i1; i++) {
                    const px = x0 + (i + 0.5) * cell;
                    const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det;
                    const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det;
                    const w2 = 1 - w0 - w1;
                    if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
                    const y = w0 * ay + w1 * by + w2 * cy;
                    if (y > top[j * nx + i]!) top[j * nx + i] = y;
                }
            }
        }
    }
    const at = (i: number, j: number): number => {
        const v = top[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))]!;
        return Number.isFinite(v) ? v : 0;
    };
    return (x, z) => {
        const fx = (x - x0) / cell - 0.5, fz = (z - z0) / cell - 0.5;
        const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
}

// ------------------------------------------------------------------------------------------------- the controls
interface Controls {
    /** What the map must keep clear of, by name, with whether each is a round thing. */
    readonly parts: Record<string, { el: HTMLElement; round: boolean }>;
    /** The touch stick's thumb, moved every frame for the busy cost runs. */
    readonly thumb: HTMLElement;
    show(which: 'morning' | 'card' | 'none'): void;
}
function controls(): Controls {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] => {
        const e = document.createElement(tag);
        e.className = cls;
        parent.append(e);
        return e;
    };
    // the menu button (src/ui/menu/menu.ts), always in the top-right corner
    const menu = make('button', 'aw-menu-button', document.body);
    menu.type = 'button';
    menu.append(picture(PICTURES.menu, 'aw-button-picture'));
    // the morning scene's controls (src/game/morning/scene.ts and scene.css)
    const ui = make('section', 'morning-ui', document.body);
    const title = make('h2', 'morning-place', ui);
    title.textContent = words.stops.scale;
    const desk = make('div', 'morning-desk', ui);
    const hint = make('output', 'morning-hint', desk);
    hint.textContent = '4 + 3 = 7';
    const line = make('p', 'morning-caption', desk);
    line.classList.add('big');
    line.textContent = words.feedback.market;
    const help = make('button', 'morning-help', ui);
    help.dataset.act = 'help';
    help.textContent = words.actions.help;
    const pad = make('div', 'morning-pad', ui);
    const thumb = make('i', 'morning-thumb', pad);
    const jump = make('button', 'morning-jump', ui);
    jump.textContent = '↑';
    // the studio's caption card (src/captions/card.ts) at its biggest: first words, "Bigger captions" on
    const card = make('section', 'aw-caption', document.body);
    card.dataset.big = 'true';
    card.dataset.level = 'firstWords';
    const rim = make('div', 'aw-caption-rim', card);
    const body = make('div', 'aw-caption-body', rim);
    make('p', 'aw-caption-text', body).textContent = words.feedback.market;
    const show = (which: 'morning' | 'card' | 'none'): void => {
        menu.style.display = which === 'none' ? 'none' : '';
        ui.style.display = which === 'none' ? 'none' : '';
        line.hidden = which !== 'morning';
        card.dataset.shown = String(which === 'card');
        card.style.display = which === 'card' ? '' : 'none';
    };
    show('morning');
    return {
        parts: {
            menu: { el: menu, round: true }, title: { el: title, round: false }, hint: { el: hint, round: false },
            line: { el: line, round: false }, caption: { el: rim, round: false }, help: { el: help, round: false },
            stick: { el: pad, round: true }, jump: { el: jump, round: true }
        },
        thumb,
        show
    };
}

// ------------------------------------------------------------------------------------------------- main
async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const clock = new GameClock({ onError: (err: unknown) => errors.push(`clock: ${String(err)}`) });
    let stage: StartedStage | null = null;
    let heightAt = (_x: number, _z: number): number => 0;
    let child: { root: Entity; body: Entity; playing: string } | null = null;
    if (WORLD) {
        stage = await startStage(canvas, clock, {
            still: true, maxPixelRatio: 2, base: '/',
            onDeviceFailed: (why) => errors.push(`device: ${why}`),
            onError: (m) => errors.push(m)
        });
        const sky = await createSky(stage, clock, { tier: 'high', builtIslands: false, onError: (m) => errors.push(m) });
        sky.setTime('midday');
        sky.show();
        const world = new Entity('small-map test island');
        stage.app.root.addChild(world);
        for (const key of ['island', 'tower', 'mill', 'water', 'tree', 'square', 'houses', 'bakery', 'wayIn']) {
            world.addChild(await model(stage, `/morning-assets/${key}.glb`));
        }
        const town = await model(stage, townUrl);
        world.addChild(town);
        for (const r of town.findComponents('render') as RenderComponent[]) {
            r.enabled = /^(tree|orchard)\./.test(r.entity.name) && !r.entity.name.endsWith('.collision');
        }
        const island = world.children[0] as Entity;
        const ground = island.findByName('island.ground') as Entity | null;
        if (!ground) throw new Error('the island has no island.ground');
        heightAt = heightsOf(ground);
        // as the walking island draws its ground (engine-tests/greybox/page/main.ts)
        for (const r of ground.findComponents('render') as RenderComponent[]) {
            for (const mi of r.meshInstances) {
                const mat = mi.material as StandardMaterial;
                mat.diffuseVertexColor = false;
                mat.update();
            }
        }
        applyIslandLook(island, null, null);
        sky.addWorldMaterials(world);
        // the stand-in child, as the morning scene sets it up (src/game/morning/workshop.ts)
        const container = await loadContainer(stage, '/morning-assets/child.glb');
        const body = container.instantiateRenderEntity();
        const root = new Entity('stand-in child');
        root.addChild(body);
        body.setLocalEulerAngles(0, -90, 0);
        body.addComponent('anim', { activate: true });
        for (const a of (container as unknown as { animations: Asset[] }).animations) {
            const track = a.resource as AnimTrack;
            if (['idle', 'walk', 'run'].includes(track.name)) body.anim!.assignAnimation(track.name, track);
        }
        body.anim!.baseLayer!.transition('idle', 0);
        stage.app.root.addChild(root);
        sky.addWorldMaterials(root);
        child = { root, body, playing: 'idle' };
    }
    const hud = HUD ? controls() : null;
    const map = createSmallMap({ turn: TURN, ...(REACH ? { reach: REACH } : {}) });
    const parts = {
        win: map.element.querySelector('.aw-small-map-window') as HTMLElement,
        rim: map.element.querySelector('.aw-small-map-rim') as HTMLElement,
        img: map.element.querySelector('.aw-small-map-picture') as HTMLImageElement,
        arrow: map.element.querySelector('.aw-small-map-child') as SVGSVGElement,
        star: map.element.querySelector('.aw-small-map-place') as SVGSVGElement,
        toward: map.element.querySelector('.aw-small-map-toward') as SVGSVGElement
    };
    await parts.img.decode().catch((e: unknown) => errors.push(`map picture: ${String(e)}`));

    // ---- the walk, on the game clock
    let t = 0, x = START.x, z = START.z, facing = START.facing, camYaw = START.facing, view = START.facing;
    let place: NextPlace | null = null;
    let planAt = -1;
    let attached = true;
    const pose = (ms: number, cut: boolean): void => {
        if (stage && child) {
            const y = heightAt(x, z);
            child.root.setPosition(x, y, z);
            child.root.setEulerAngles(0, facing, 0);
            const speed = speedAt(t);
            const motion = speed > 3 ? 'run' : speed > 0 ? 'walk' : 'idle';
            if (motion !== child.playing) {
                child.body.anim!.baseLayer!.transition(motion, 0.18);
                child.playing = motion;
            }
            const cam = stage.camera;
            cam.setPosition(x - Math.sin(camYaw * DEG) * CAMERA.back, y + CAMERA.rise, z - Math.cos(camYaw * DEG) * CAMERA.back);
            cam.lookAt(x, y + CAMERA.look, z);
            const f = cam.forward;
            view = Math.atan2(f.x, f.z) / DEG;
        } else view = camYaw;
        if (attached) map.frame({ x, z, facing, view, ms, cut });
    };
    const schedule = (): void => {
        let k = -1;
        for (let i = 0; i < PLAN.length; i++) if (t >= PLAN[i]!.at - 1e-9) k = i;
        if (k !== planAt) {
            planAt = k;
            const id = k >= 0 ? PLAN[k]!.place : null;
            place = id ? placeOf(id) : null;
        }
        // told every tick with a fresh copy, as a scene that works out its next place each tick would
        if (attached) map.setNextPlace(place ? { ...place, pos: [place.pos[0], place.pos[1], place.pos[2]] } : null);
    };
    clock.on('tick', ({ dt }) => {
        const sec = dt / 1000;
        t += sec;
        facing = facingAt(t);
        const v = speedAt(t);
        x += Math.sin(facing * DEG) * v * sec;
        z += Math.cos(facing * DEG) * v * sec;
        camYaw = wrap(camYaw + wrap(facing - camYaw) * (1 - Math.exp(-dt / CAMERA.easeMs)));
        schedule();
        pose(dt, false);
    });
    schedule();
    pose(0, true);

    const matrixOf = (e: Element): DOMMatrixReadOnly => {
        const s = getComputedStyle(e).transform;
        return s && s !== 'none' ? new DOMMatrixReadOnly(s) : new DOMMatrixReadOnly();
    };
    const measure = (): Measure => {
        const r = map.element.getBoundingClientRect();
        const wr = parts.win.getBoundingClientRect();
        const m = matrixOf(parts.img);
        const a = matrixOf(parts.arrow);
        const ar = parts.arrow.getBoundingClientRect();
        const starShown = !parts.star.hasAttribute('hidden');
        const s = parts.star.getBoundingClientRect();
        const towardShown = !parts.toward.hasAttribute('hidden');
        const w = matrixOf(parts.toward);
        return {
            t, child: { x, z, facing }, view, place,
            root: [r.left, r.top, r.width, r.height],
            win: [wr.left, wr.top, wr.width, wr.height],
            img: { w: parseFloat(getComputedStyle(parts.img).width), h: parseFloat(getComputedStyle(parts.img).height), m: [m.a, m.b, m.c, m.d, m.e, m.f] },
            arrow: Math.atan2(a.b, a.a) / DEG,
            arrowAt: [ar.left + ar.width / 2, ar.top + ar.height / 2],
            star: starShown ? [s.left + s.width / 2, s.top + s.height / 2] : null,
            toward: towardShown ? Math.atan2(w.b, w.a) / DEG : null,
            state: map.read()
        };
    };
    hook.measure = measure;
    hook.run = (frames, ms, wanted) => {
        const out: Measure[] = [];
        for (let i = 0; i < frames; i++) {
            clock.step(ms);
            if (wanted) out.push(measure());
        }
        return out;
    };
    hook.settle = async (frames = 4) => { if (stage) await stage.frames.waitFrames(frames); };
    hook.show = (which) => {
        for (const [key, el] of [['star', parts.star], ['arrow', parts.arrow], ['toward', parts.toward], ['rim', parts.rim]] as const) {
            const on = which[key];
            if (on !== undefined) el.style.visibility = on ? '' : 'hidden';
        }
    };
    hook.setHidden = (hidden) => map.setHidden(hidden);
    hook.attach = (on) => {
        attached = on;
        map.setHidden(!on);
        if (on) map.frame({ x, z, facing, view, ms: 0, cut: true });
    };
    hook.hud = (which) => hud?.show(which);
    hook.layout = (margin) => {
        const things: Record<string, Spot> = {};
        const boxOf = (e: Element): Spot => {
            const b = e.getBoundingClientRect();
            return b.width > 0 && b.height > 0 ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null;
        };
        const roundOf = (e: Element): Spot => {
            const b = e.getBoundingClientRect();
            return b.width > 0 ? { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 } : null;
        };
        for (const [name, { el, round }] of Object.entries(hud?.parts ?? {})) {
            const shown = el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
            if (shown) things[`hud.${name}`] = round ? roundOf(el) : boxOf(el);
        }
        const W = innerWidth, H = innerHeight;
        things['view.middle'] = { left: W * 0.25, top: H * 0.25, right: W * 0.75, bottom: H * 0.75 };
        if (stage && child) {
            const feet = child.root.getPosition(), head = feet.clone();
            head.y += 1.5;
            const a = stage.camera.camera!.worldToScreen(feet), b = stage.camera.camera!.worldToScreen(head);
            const half = Math.max(12, Math.abs(a.y - b.y) * 0.3);
            things['view.child'] = { left: Math.min(a.x, b.x) - half, top: Math.min(a.y, b.y), right: Math.max(a.x, b.x) + half, bottom: Math.max(a.y, b.y) };
        }
        const r = map.element.getBoundingClientRect();
        // The star stays inside the window. The gold point's tip is what still leaves it.
        const poke = Math.max(starPastEdge(r.width), pointerPastEdge(r.width));
        const circle = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 + poke + margin };
        const covers: Record<string, Spot> = {};
        const strips = 64, h = (2 * circle.r) / strips;
        for (let i = 0; i < strips; i++) {
            const top = circle.y - circle.r + i * h, bottom = top + h;
            const near = top <= circle.y && circle.y <= bottom ? circle.y : bottom < circle.y ? bottom : top;
            const half = Math.sqrt(Math.max(0, circle.r * circle.r - (near - circle.y) ** 2));
            covers[`map.${String(i).padStart(2, '0')}`] = { left: circle.x - half, top, right: circle.x + half, bottom };
        }
        return { things, covers, circle };
    };
    hook.cost = (n, styled) => {
        let sink = 0;
        const t0 = performance.now();
        for (let i = 0; i < n; i++) {
            x += 0.06;
            z -= 0.02;
            facing = wrap(facing + 0.7);
            map.frame({ x, z, facing, view: wrap(facing + 3), ms: 1000 / 60 });
            if (styled) sink += getComputedStyle(parts.img).transform.length + getComputedStyle(parts.arrow).transform.length + getComputedStyle(parts.star).transform.length;
        }
        const ms = performance.now() - t0;
        if (sink < 0) errors.push('never');
        return { calls: n, ms, usPerCall: (ms * 1000) / n };
    };
    hook.tremble = (frames, amp) => {
        let seed = 12345;
        const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const out: { input: number; turn: number }[] = [];
        for (let i = 0; i < frames; i++) {
            const v = wrap(view + (rnd() * 2 - 1) * amp);
            map.frame({ x, z, facing, view: v, ms: 1000 / 60 });
            out.push({ input: v, turn: map.read().turn });
        }
        return out;
    };
    let wiggle = 0;
    // A hidden map writes nothing, so headless Chromium paces that round on the display tick (~17 ms)
    // while a shown map, which moves a layer every frame, runs with no frame cap. The difference is
    // the clock, not the map. This one-pixel mark is not the map: it moves on every timed frame so
    // both rounds share one clock. It is created on the first timed loop, after the pictures.
    let beat: HTMLElement | null = null;
    let beatN = 0;
    hook.loop = (frames, stepping, busy = false) => new Promise((resolve) => {
        beat ??= document.body.appendChild(Object.assign(document.createElement('div'), {
            // a promoted layer, so the frame is produced even when the map is hidden
            style: 'position:fixed;left:0;bottom:0;width:1px;height:1px;background:#203040;pointer-events:none;will-change:transform'
        }));
        let left = frames;
        const t0 = performance.now();
        const step = (): void => {
            if (stepping) clock.step(1000 / 60);
            if (busy && hud) hud.thumb.style.transform = `translate(calc(-50% + ${(Math.sin(++wiggle / 9) * 18).toFixed(2)}px), -50%)`;
            beat!.style.transform = `translate3d(${beatN++ & 1}px,0,0)`;
            if (--left <= 0) {
                resolve({ frames, ms: performance.now() - t0 });
                return;
            }
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    });

    if (stage) {
        stage.cover.lift();
        await stage.frames.waitFrames(20);
    }
    hook.info = {
        world: WORLD, hud: HUD, turn: TURN, reach: map.read().reach, walkSeconds: WALK_SECONDS,
        deviceType: stage?.device.deviceType ?? null, renderer: stage?.renderer() ?? null,
        size: map.read().size, dpr: devicePixelRatio, viewport: [innerWidth, innerHeight],
        picture: { url: parts.img.currentSrc, natural: [parts.img.naturalWidth, parts.img.naturalHeight] }
    };
    hook.ready = true;
}

main().catch((err: unknown) => {
    hook.failed = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
});
