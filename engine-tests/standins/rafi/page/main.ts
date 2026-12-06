// Rafi's stand-in on a test page: his file, his chalk board and his chalk stick in PlayCanvas on WebGPU, posed
// by time (never by the engine's own clock), so a runner can step it frame by frame, film it and measure it.
//
// The clip poser follows Riverheart's proven way (its src/actors/clips.ts): the engine's own clip evaluator,
// without the anim component, with every posed node marked as moved through the engine's public calls.
import * as pc from 'playcanvas';
import { chalkFacts, heldAt, strokeAt, type ChalkClipFacts } from '../../../../src/actors/rafi/chalk-facts';
import { ChalkStick } from '../../../../src/actors/rafi/chalk-stick';

interface Pose { at: [number, number, number]; yawDeg: number }
interface Opts {
    board: Pose;                 // the board in the world (the roost's frame)
    station: Pose;               // Rafi's origin and yaw in the BOARD's frame
    slateZ: number;              // the writing face's plane in the board's frame
    withBoard: boolean;
}
interface CameraAsk { frame: 'world' | 'board' | 'rafi'; eye: [number, number, number]; target: [number, number, number]; fovDeg: number }

const o = (window as unknown as { __opts: Opts }).__opts;
const state: Record<string, unknown> = { ready: false, failed: null, errors: [] as string[] };
(window as unknown as { __rafi: unknown }).__rafi = state;
addEventListener('error', (e) => (state['errors'] as string[]).push(String(e.message)));
addEventListener('unhandledrejection', (e) => (state['errors'] as string[]).push(String((e.reason && e.reason.message) || e.reason)));

function glbJson(buf: ArrayBuffer): { animations?: { name: string; extras?: Record<string, unknown> }[] } {
    const v = new DataView(buf);
    if (v.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb');
    const n = v.getUint32(12, true);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
}

async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!device.isWebGPU) throw new Error(`asked for WebGPU and got ${device.deviceType}`);
    device.maxPixelRatio = 1;
    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    const app = new pc.AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.start();
    const frame = (): Promise<void> => new Promise((r) => app.once('frameend', () => r()));

    const load = (url: string, name: string): Promise<pc.Asset> => new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, a) => (err || !a ? reject(new Error(`could not load ${name}: ${err}`)) : resolve(a)));
    });
    const need = (root: pc.GraphNode, name: string): pc.GraphNode => {
        const n = root.findByName(name);
        if (!n) throw new Error(`no node named ${name}`);
        return n;
    };

    // A plain test light, not the game's look: one sun, flat sky light, Khronos PBR Neutral.
    app.scene.ambientLight = new pc.Color(0.62, 0.66, 0.72);
    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional', color: new pc.Color(1.0, 0.967299, 0.906463), intensity: 1.7036, castShadows: true,
        shadowDistance: 14, shadowResolution: 4096, shadowBias: 0.2, normalOffsetBias: 0.05, numCascades: 2
    });
    // a directional light shines along its own -Y: tipped 50 degrees it comes down from the camera's side
    // (the views look toward -Z), turned a little so shadows fall to the side
    sun.setEulerAngles(50, 0, 0);
    sun.rotate(0, -30, 0);
    app.root.addChild(sun);
    const fill = new pc.Entity('fill');
    fill.addComponent('light', { type: 'directional', color: new pc.Color(0.8, 0.86, 1.0), intensity: 0.35, castShadows: false });
    fill.setEulerAngles(-40, 0, 0);
    fill.rotate(0, 60, 0);
    app.root.addChild(fill);
    const mat = (r: number, g: number, b: number, rough = 0.85): pc.StandardMaterial => {
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(r, g, b); m.gloss = 1 - rough; m.metalness = 0; m.useMetalness = true; m.update();
        return m;
    };
    // The floor: metre squares in two greys with a fine line every 10 cm, so a foot that slides shows.
    const tile = document.createElement('canvas');
    tile.width = tile.height = 1024;                       // one tile is 2 m x 2 m
    const g2 = tile.getContext('2d') as CanvasRenderingContext2D;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        g2.fillStyle = (i + j) % 2 ? '#8b9186' : '#7c8378';
        g2.fillRect(i * 512, j * 512, 512, 512);
    }
    g2.strokeStyle = 'rgba(40,46,40,0.35)'; g2.lineWidth = 2;
    for (let k = 0; k <= 20; k++) { const x = k * 51.2; g2.beginPath(); g2.moveTo(x, 0); g2.lineTo(x, 1024); g2.moveTo(0, x); g2.lineTo(1024, x); g2.stroke(); }
    const floorTex = new pc.Texture(device, { width: 1024, height: 1024, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, anisotropy: 8 });
    floorTex.setSource(tile);
    const floorMat = mat(1, 1, 1, 0.9);
    floorMat.diffuseMap = floorTex; floorMat.diffuseMapTiling = new pc.Vec2(20, 20); floorMat.update();
    const ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'plane', material: floorMat, castShadows: false, receiveShadows: true });
    ground.setLocalScale(40, 1, 40);
    app.root.addChild(ground);

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.72, 0.8, 0.9), fov: 35, nearClip: 0.05, farClip: 200 });
    const cc = camera.camera as pc.CameraComponent;
    cc.toneMapping = pc.TONEMAP_NEUTRAL;
    cc.gammaCorrection = pc.GAMMA_SRGB;
    app.root.addChild(camera);

    // The board, where the roost's layout puts it.
    const boardRoot = new pc.Entity('board-place');
    boardRoot.setPosition(o.board.at[0], o.board.at[1], o.board.at[2]);
    boardRoot.setEulerAngles(0, o.board.yawDeg, 0);
    app.root.addChild(boardRoot);
    if (o.withBoard) {
        const boardAsset = await load('/chalk-board.glb', 'chalk-board.glb');
        const board = (boardAsset.resource as pc.ContainerResource).instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        for (const r of board.findComponents('render') as pc.RenderComponent[]) {
            if (/\.collision(\.\d+)?$/.test(r.entity.name)) r.enabled = false;
        }
        boardRoot.addChild(board);
    }

    // Rafi, at his station (given in the board's frame). His file faces +X.
    const rafiBuf = await (await fetch('/rafi.glb')).arrayBuffer();
    const extrasByClip = new Map<string, Record<string, unknown>>();
    for (const a of glbJson(rafiBuf).animations ?? []) if (a.extras) extrasByClip.set(a.name, a.extras);
    const rafiAsset = await load('/rafi.glb', 'rafi.glb');
    const res = rafiAsset.resource as pc.ContainerResource;
    const rafi = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    const rafiPlace = new pc.Entity('rafi-place');
    rafiPlace.setLocalPosition(o.station.at[0], o.station.at[1], o.station.at[2]);
    rafiPlace.setLocalEulerAngles(0, o.station.yawDeg, 0);
    boardRoot.addChild(rafiPlace);
    rafiPlace.addChild(rafi);
    const socket = need(rafi, 'R_PinchSocket');
    const head = need(rafi, 'Head');

    const tracks = new Map<string, pc.AnimTrack>();
    for (const a of res.animations) {
        const t = a.resource as pc.AnimTrack;
        tracks.set(t.name, t);
    }
    const binder = new pc.DefaultAnimBinder(rafi);
    const evaluator = new pc.AnimEvaluator(binder);
    const clips = new Map<string, pc.AnimClip>();
    const joints: pc.GraphNode[] = [];
    rafi.forEach((n) => { joints.push(n); });
    let current: pc.AnimClip | null = null;
    const pose = (name: string, t: number): void => {
        const track = tracks.get(name);
        if (!track) throw new Error(`no clip named ${name}`);
        let clip = clips.get(name);
        if (!clip) { clip = new pc.AnimClip(track, 0, 1, false, false); clips.set(name, clip); }
        if (current !== clip) {
            if (current) evaluator.removeClip(evaluator.clips.indexOf(current));
            evaluator.addClip(clip);
            current = clip;
        }
        clip.time = Math.max(0, Math.min(track.duration, t));
        evaluator.update(0);
        // the evaluator wrote straight into each node; setting a node's place to itself tells the engine it moved
        for (const n of joints) n.setLocalPosition(n.getLocalPosition());
    };

    // The stick, and the marks its tip leaves on the slate.
    const stickAsset = await load('/chalk-stick.glb', 'chalk-stick.glb');
    const stick = (stickAsset.resource as pc.ContainerResource).instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    app.root.addChild(stick);
    const facts = new Map<string, ChalkClipFacts>();
    for (const [name, ex] of extrasByClip) if (ex['chalk_seconds'] !== undefined) facts.set(name, chalkFacts(ex));
    const anyTray = [...facts.values()].find((f) => f.trayM)?.trayM;
    const chalk = anyTray ? new ChalkStick(stick, rafi, socket, anyTray) : null;
    if (!chalk) stick.enabled = false;
    const chalkWhite = mat(0.95, 0.95, 0.92, 0.95);
    chalkWhite.emissive = new pc.Color(0.25, 0.25, 0.24); chalkWhite.update();
    const marks = new pc.Entity('marks');
    boardRoot.addChild(marks);
    let last: { key: string; p: pc.Vec3 } | null = null;
    const toBoard = new pc.Mat4();
    const dab = (a: pc.Vec3, b: pc.Vec3): void => {
        const e = new pc.Entity('mark');
        e.addComponent('render', { type: 'box', material: chalkWhite, castShadows: false, receiveShadows: false });
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        e.setLocalPosition((a.x + b.x) / 2, (a.y + b.y) / 2, o.slateZ + 0.0004);
        e.setLocalEulerAngles(0, 0, (Math.atan2(dy, dx) * 180) / Math.PI);
        e.setLocalScale(len + 0.004, 0.0045, 0.0004);
        marks.addChild(e);
    };

    const tip = new pc.Vec3();
    const slateN = new pc.Vec3();
    /** Pose Rafi `t` seconds into a clip, place the stick, and draw what the chalk draws. Returns what it measured. */
    const step = (name: string, t: number, strokeKey: string, travelM = 0, follow = false): Record<string, unknown> => {
        // an in-place cycle is moved by the game at the clip's own travel speed: here, along his facing (+X)
        const yaw = (o.station.yawDeg * Math.PI) / 180;
        rafiPlace.setLocalPosition(o.station.at[0] + Math.cos(yaw) * travelM, o.station.at[1], o.station.at[2] - Math.sin(yaw) * travelM);
        pose(name, t);
        if (follow && lastAsk) setCamera(lastAsk);
        const f = facts.get(name);
        const held = f ? heldAt(f, t) : (state['stickHeld'] as boolean | undefined) ?? false;
        const out: Record<string, unknown> = { clip: name, t, held };
        if (chalk) {
            chalk.place(held);
            // with no board drawn there is no tray to stand in: the stick shows only in his hand
            stick.enabled = held || o.withBoard;
            const s = f ? strokeAt(f, t) : null;
            if (s) {
                chalk.tip(tip);
                toBoard.copy(boardRoot.getWorldTransform()).invert();
                const p = toBoard.transformPoint(tip, new pc.Vec3());
                boardRoot.getRotation().transformVector(pc.Vec3.BACK, slateN);   // the board's +Z in the world
                out['stroke'] = s.stroke;
                out['tipOffSlateMm'] = (p.z - o.slateZ) * 1000;
                out['offSquareDeg'] = chalk.offSquare(slateN);
                out['tipOnBoardM'] = [p.x, p.y];
                const key = `${strokeKey}:${s.stroke}`;
                if (last && last.key === key) dab(last.p, p);
                last = { key, p };
            } else {
                last = null;
            }
        }
        return out;
    };

    const tmp = new pc.Vec3();
    let lastAsk: CameraAsk | null = null;
    const setCamera = (ask: CameraAsk): void => {
        lastAsk = ask;
        // 'rafi' is his place (origin and turn), not his file's root node, which carries the Armature's 1.12758 scale
        const base = ask.frame === 'board' ? boardRoot : ask.frame === 'rafi' ? rafiPlace : null;
        const eye = new pc.Vec3(...ask.eye), target = new pc.Vec3(...ask.target);
        if (base) {
            base.getWorldTransform().transformPoint(eye, eye);
            base.getWorldTransform().transformPoint(target, target);
        }
        camera.setPosition(eye);
        camera.lookAt(target);
        cc.fov = ask.fovDeg;
    };

    Object.assign(state, {
        ready: true,
        webgpu: device.isWebGPU,
        deviceType: device.deviceType,
        engine: `${pc.version} (${pc.revision})`,
        clips: Object.fromEntries([...tracks].map(([n, t]) => [n, t.duration])),
        chalkClips: Object.fromEntries(facts),
        step, setCamera, frame,
        clearMarks: (): void => { for (const c of [...marks.children]) c.destroy(); last = null; },
        holdStick: (held: boolean): void => { state['stickHeld'] = held; },
        headAt: (): number[] => { const p = head.getPosition(); return [p.x, p.y, p.z]; },
        /** Where named joints are in the world, as the last step left them (metres). */
        where: (names: string[]): number[][] => names.map((n) => { const p = need(rafi, n).getPosition(); return [p.x, p.y, p.z]; }),
        rafiScale: (): number[] => { const s = socket.getWorldTransform().getScale(tmp); return [s.x, s.y, s.z]; },
        stickSize: (): number[] => {
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (const r of stick.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances) {
                const c = mi.aabb.center, h = mi.aabb.halfExtents;
                [c.x - h.x, c.y - h.y, c.z - h.z].forEach((v, k) => { lo[k] = Math.min(lo[k]!, v); });
                [c.x + h.x, c.y + h.y, c.z + h.z].forEach((v, k) => { hi[k] = Math.max(hi[k]!, v); });
            }
            return hi.map((v, k) => v - lo[k]!);
        }
    });
}

main().catch((e: unknown) => { state['failed'] = String((e as Error)?.stack ?? e); });
