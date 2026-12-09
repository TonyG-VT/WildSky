// PlayCanvas 2.24.0 WebGPU test stage for Orin (1.70 m) and Plum (1.56 m).
// Driven deterministically frame-by-frame by run.mjs for talking films, 5-move showcases, and comparison boards.
import * as pc from 'playcanvas';
import { FaceDriver, type FaceFrameInput, type RigMap } from './face-driver.js';

interface ActorSlot {
    id: string;
    rigMap: RigMap;
    place: pc.Entity;
    root: pc.Entity;
    tracks: Map<string, pc.AnimTrack>;
    evaluator: pc.AnimEvaluator;
    clips: Map<string, pc.AnimClip>;
    currentClip: pc.AnimClip | null;
    joints: pc.GraphNode[];
    face: FaceDriver;
}

interface CameraSpec {
    eye: [number, number, number];
    target: [number, number, number];
    fovDeg: number;
}

const state: Record<string, unknown> = { ready: false, failed: null, errors: [] as string[] };
(window as unknown as { __cast: unknown }).__cast = state;
addEventListener('error', (e) => (state['errors'] as string[]).push(String(e.message)));
addEventListener('unhandledrejection', (e) => (state['errors'] as string[]).push(String((e.reason && e.reason.message) || e.reason)));

async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const device = await pc.createGraphicsDevice(canvas, {
        deviceTypes: [pc.DEVICETYPE_WEBGPU],
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
    });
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

    const loadContainer = (url: string, name: string): Promise<pc.Asset> => new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, a) =>
            err || !a ? reject(new Error(`load ${name}: ${err}`)) : resolve(a)
        );
    });
    const loadTexture = (url: string, name: string): Promise<pc.Asset> => new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'texture', (err, a) =>
            err || !a ? reject(new Error(`load tex ${name}: ${err}`)) : resolve(a)
        );
    });

    // Studio lighting: aw-env-sky HDR env atlas + Aetherwild sun (1.7036) + warm studio fill + Khronos PBR Neutral!
    const skyAsset = await loadTexture('/env/day-sky-256.hdr', 'day-sky-256.hdr');
    const skyTex = skyAsset.resource as pc.Texture;
    const lighting = pc.EnvLighting.generateLightingSource(skyTex);
    app.scene.envAtlas = pc.EnvLighting.generateAtlas(lighting);
    app.scene.skyboxIntensity = 0.78;

    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional',
        color: new pc.Color(1.0, 0.967299, 0.906463),
        intensity: 1.7036,
        castShadows: true,
        shadowDistance: 12,
        shadowResolution: 4096,
        shadowBias: 0.2,
        normalOffsetBias: 0.04,
        numCascades: 2
    });
    sun.setEulerAngles(48, 0, 0);
    sun.rotate(0, -28, 0);
    app.root.addChild(sun);

    const fill = new pc.Entity('fill');
    fill.addComponent('light', { type: 'directional', color: new pc.Color(0.84, 0.89, 1.0), intensity: 0.55, castShadows: false });
    fill.setEulerAngles(28, 0, 0);
    fill.rotate(0, 145, 0);
    app.root.addChild(fill);

    const rim = new pc.Entity('rim');
    rim.addComponent('light', { type: 'directional', color: new pc.Color(1.0, 0.97, 0.91), intensity: 0.45, castShadows: false });
    rim.setEulerAngles(40, 0, 0);
    rim.rotate(0, 185, 0);
    app.root.addChild(rim);

    // Calm studio cyclorama floor (soft neutral tone with subtle 1 m scale markers — clean & ZERO shake-check noise!)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = floorCanvas.height = 1024;
    const ctx = floorCanvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#c8c3bb';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = 'rgba(92, 86, 78, 0.16)';
    ctx.lineWidth = 3;
    for (let k = 0; k <= 4; k++) {
        const p = k * 256;
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke();
    }
    const floorTex = new pc.Texture(device, {
        width: 1024, height: 1024, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true,
        addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, anisotropy: 8
    });
    floorTex.setSource(floorCanvas);
    const floorMat = new pc.StandardMaterial();
    floorMat.diffuse = new pc.Color(1, 1, 1);
    floorMat.diffuseMap = floorTex;
    floorMat.diffuseMapTiling = new pc.Vec2(10, 10);
    floorMat.gloss = 0.15;
    floorMat.metalness = 0;
    floorMat.useMetalness = true;
    floorMat.update();

    const ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'plane', material: floorMat, castShadows: false, receiveShadows: true });
    ground.setLocalScale(40, 1, 40);
    app.root.addChild(ground);

    // Optional 1.25 m Rafi height reference post (hidden unless scale lineup mode turns it on!)
    const postMat = new pc.StandardMaterial();
    postMat.diffuse = new pc.Color(0.32, 0.44, 0.56);
    postMat.gloss = 0.25;
    postMat.metalness = 0;
    postMat.useMetalness = true;
    postMat.update();
    const heightBar = new pc.Entity('height_bar_125');
    heightBar.addComponent('render', { type: 'box', material: postMat, castShadows: true, receiveShadows: true });
    heightBar.setLocalScale(0.06, 1.25, 0.06);
    heightBar.setLocalPosition(-1.05, 0.625, 0);
    heightBar.enabled = false;
    app.root.addChild(heightBar);

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.84, 0.82, 0.79), fov: 32, nearClip: 0.05, farClip: 120 });
    const cc = camera.camera as pc.CameraComponent;
    cc.toneMapping = pc.TONEMAP_NEUTRAL;
    cc.gammaCorrection = pc.GAMMA_SRGB;
    app.root.addChild(camera);

    // Load both Orin & Plum!
    const actors = new Map<string, ActorSlot>();
    async function loadActor(id: string): Promise<ActorSlot> {
        const rigMap = (await (await fetch(`/cast/${id}/rig-map.json`)).json()) as RigMap;
        const asset = await loadContainer(`/cast/${id}/${id}.glb`, `${id}.glb`);
        const res = asset.resource as pc.ContainerResource;
        const root = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        const place = new pc.Entity(`${id}_place`);
        place.addChild(root);
        app.root.addChild(place);

        const tracks = new Map<string, pc.AnimTrack>();
        for (const a of res.animations) {
            const t = a.resource as pc.AnimTrack;
            tracks.set(t.name, t);
        }
        const binder = new pc.DefaultAnimBinder(root);
        const evaluator = new pc.AnimEvaluator(binder);
        const joints: pc.GraphNode[] = [];
        root.forEach((n) => joints.push(n));
        const face = new FaceDriver(root, rigMap);
        const slot: ActorSlot = {
            id, rigMap, place, root, tracks, evaluator,
            clips: new Map(), currentClip: null, joints, face
        };
        actors.set(id, slot);
        return slot;
    }

    await loadActor('orin');
    await loadActor('plum');

    const setCamera = (spec: CameraSpec): void => {
        camera.setPosition(spec.eye[0], spec.eye[1], spec.eye[2]);
        camera.lookAt(spec.target[0], spec.target[1], spec.target[2]);
        cc.fov = spec.fovDeg;
    };

    const showOnly = (ids: string[], showBar = false): void => {
        for (const [id, slot] of actors) slot.place.enabled = ids.includes(id);
        heightBar.enabled = showBar;
    };

    const placeActor = (id: string, x: number, y: number, z: number, yawDeg: number): void => {
        const s = actors.get(id);
        if (!s) throw new Error(`no actor ${id}`);
        s.place.setLocalPosition(x, y, z);
        s.place.setLocalEulerAngles(0, yawDeg, 0);
    };

    const poseActor = (id: string, clipName: string | null, t: number, faceInp?: FaceFrameInput): void => {
        const s = actors.get(id);
        if (!s) throw new Error(`no actor ${id}`);
        if (clipName) {
            const track = s.tracks.get(clipName);
            if (!track) throw new Error(`${id} has no clip ${clipName}`);
            let clip = s.clips.get(clipName);
            if (!clip) {
                clip = new pc.AnimClip(track, 0, 1, false, false);
                s.clips.set(clipName, clip);
            }
            if (s.currentClip !== clip) {
                if (s.currentClip) s.evaluator.removeClip(s.evaluator.clips.indexOf(s.currentClip));
                s.evaluator.addClip(clip);
                s.currentClip = clip;
            }
            clip.time = Math.max(0, Math.min(track.duration, t));
            s.evaluator.update(0);
            for (const j of s.joints) j.setLocalPosition(j.getLocalPosition());
        }
        // Layer live face animation right AFTER body evaluator so face never gets overwritten by body clip!
        if (faceInp) {
            s.face.apply(faceInp);
            for (const j of s.joints) j.setLocalPosition(j.getLocalPosition());
        }
    };

    const measureActorBounds = (id: string): { minY: number; maxY: number; heightM: number; clips: string[]; morphCount: number } => {
        const s = actors.get(id)!;
        // Measure skinned rest world bounds across all meshes
        const box = new pc.BoundingBox();
        let first = true;
        const renders = s.root.findComponents('render') as pc.RenderComponent[];
        for (const r of renders) {
            for (const mi of r.meshInstances) {
                if (first) { box.copy(mi.aabb); first = false; }
                else box.add(mi.aabb);
            }
        }
        const mn = box.getMin();
        const mx = box.getMax();
        return {
            minY: +mn.y.toFixed(4),
            maxY: +mx.y.toFixed(4),
            heightM: +(mx.y - mn.y).toFixed(4),
            clips: [...s.tracks.keys()],
            morphCount: s.face.morphNames.length
        };
    };

    const whereJoint = (id: string, jointName: string): [number, number, number] => {
        const s = actors.get(id)!;
        const n = s.root.findByName(jointName);
        if (!n) throw new Error(`no joint ${jointName} on ${id}`);
        const p = n.getPosition();
        return [p.x, p.y, p.z];
    };

    Object.assign(state, {
        ready: true,
        webgpu: device.isWebGPU,
        deviceType: device.deviceType,
        engine: `${pc.version} (${pc.revision})`,
        setCamera, showOnly, placeActor, poseActor, frame, measureActorBounds, whereJoint,
        clips: {
            orin: Object.fromEntries([...actors.get('orin')!.tracks].map(([k, tr]) => [k, tr.duration])),
            plum: Object.fromEntries([...actors.get('plum')!.tracks].map(([k, tr]) => [k, tr.duration])),
        }
    });
}

main().catch((err) => {
    state['failed'] = String(err && err.stack ? err.stack : err);
});
