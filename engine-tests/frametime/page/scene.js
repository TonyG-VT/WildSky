// The busiest scene: everyone in the demo on screen at once, in Highwind Haven around Rafi's roost, with every
// built piece of the world around them. The pieces stand where the M1 assembly put them (art/3d/m1/ASSEMBLY.md:
// each prop at its place node in the island ground). The people gather on the plaza in front of the roost; the
// Skywright walks loops round the plaza with four Gearlings following, Tassel by its shoulder, the rest play
// their own clips. Stand-ins are named in CAST.
import * as pc from 'playcanvas';
import { primitives, heightGrid } from './glb.js';
import { Grass } from './grass.js';

const M = '/models/';

/**
 * Everyone in the demo (PASS-MARKS.md). file: which built model draws them; standin: what they stand in for;
 * height: the cast picture's height in metres (grown-ups 1.52 to 1.72 m with their hats; look-art's notes),
 * for the stand-ins only; built: the model's own height. facing: the axis the model looks along.
 */
export const CAST = [
    { id: 'skywright', file: 'skywright.glb', role: 'player', facing: 'x', built: 1.25 },
    { id: 'tassel', file: 'tassel.glb', role: 'tassel', facing: 'z' },
    { id: 'rafi', file: 'rafi.glb', role: 'rafi', facing: 'x', built: 1.10 },
    { id: 'cubby', file: 'cubby.glb', role: 'perch', perch: 1, clip: 'key_turn', facing: 'z' },
    { id: 'yawn', file: 'yawn.glb', role: 'perch', perch: 2, clip: 'doze', facing: 'z' },
    { id: 'champ', file: 'champ.glb', role: 'perch', perch: 3, clip: 'look_around', facing: 'z' },
    { id: 'boing', file: 'boing.glb', role: 'perch', perch: 4, clip: 'idle', facing: 'z' },
    { id: 'dandy', file: 'dandy.glb', role: 'perch', perch: 5, clip: 'breeze', facing: 'z' },
    { id: 'nugget', file: 'nugget.glb', role: 'stand', at: [2.3, 2.0], clip: 'idle', facing: 'z' },
    { id: 'zoom', file: 'zoom.glb', role: 'follow', behind: 1.1, clip: 'move', facing: 'z' },
    { id: 'wag', file: 'wag.glb', role: 'follow', behind: 1.9, clip: 'move', facing: 'z' },
    { id: 'hike', file: 'hike.glb', role: 'follow', behind: 2.7, clip: 'move', facing: 'z' },
    { id: 'tock', file: 'tock.glb', role: 'follow', behind: 3.5, clip: 'move', facing: 'z' },
    { id: 'gale', standin: 'Captain Gale', file: 'skywright.glb', copy: 1, role: 'stand', at: [-5.6, 3.4], height: 1.62, clip: 'idle', facing: 'x', built: 1.25 },
    { id: 'mara', standin: 'Mara', file: 'rafi.glb', copy: 1, role: 'stand', at: [-6.2, 6.3], height: 1.68, clip: 'look_around', facing: 'x', built: 1.10 },
    { id: 'plum', standin: 'Plum', file: 'skywright.glb', copy: 2, role: 'stand', at: [-4.9, 8.8], height: 1.72, clip: 'idle', facing: 'x', built: 1.25 },
    { id: 'orin', standin: 'Orin', file: 'rafi.glb', copy: 2, role: 'stand', at: [5.6, 3.6], height: 1.58, clip: 'standing_relax', facing: 'x', built: 1.10 },
    { id: 'bea', standin: 'Bea', file: 'skywright.glb', copy: 3, role: 'stand', at: [6.2, 6.4], height: 1.60, clip: 'idle', facing: 'x', built: 1.25 },
    { id: 'trader', standin: 'the trader', file: 'rafi.glb', copy: 3, role: 'stand', at: [4.9, 9.0], height: 1.70, clip: 'clap', facing: 'x', built: 1.10 },
    { id: 'old-woman', standin: 'the old woman', file: 'skywright.glb', copy: 4, role: 'stand', at: [-2.6, 10.0], height: 1.52, clip: 'idle', facing: 'x', built: 1.25 },
    { id: 'teen', standin: 'the teenage boy', file: 'rafi.glb', copy: 4, role: 'stand', at: [2.4, 10.1], height: 1.50, clip: 'greet_01', facing: 'x', built: 1.10 }
];

/** The busiest framing (A, measured) and the three the soak eases between with it. */
export const FRAMINGS = {
    A: { pos: [5.6, 5.4, 16.9], target: [-2.9, 0.8, 3.4], fov: 54 },
    B: { pos: [-6.5, 4.8, 15.0], target: [1.0, 0.8, 4.2], fov: 54 },
    C: { pos: [8.5, 5.0, 14.2], target: [-1.5, 0.8, 4.0], fov: 54 },
    D: { pos: [0, 8.8, 14.6], target: [-0.6, 0.3, 3.4], fov: 54 }
};

const SUN_DIR = [-0.4545, 0.766, 0.4545];          // to the sun (aw-env-sky's day-sky.json)
const SUN_COLOR = [1, 0.929, 0.806];

export function loadContainer(app, url, name) {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, asset) => (err ? reject(new Error(`${url}: ${err}`)) : resolve(asset)));
    });
}

function loadTexture(app, url) {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrl(url, 'texture', (err, asset) => (err ? reject(new Error(`${url}: ${err}`)) : resolve(asset.resource)));
    });
}

const yawFor = (facing, fx, fz) => (facing === 'x' ? Math.atan2(-fz, fx) : Math.atan2(fx, fz)) * 180 / Math.PI;

export class Scene {
    constructor(app, device) {
        this.app = app;
        this.device = device;
        this.chars = [];
        this.world = [];
        this.time = 0;
        this.camFrom = null;
        this.camTo = FRAMINGS.A;
        this.camT = 1;
        this.camEase = 8;
    }

    async load(onStep = () => {}) {
        const app = this.app;
        const t0 = performance.now();
        // the sky: aw-env-sky's HDR as the sky and as the light from it
        const hdr = await loadTexture(app, '/sky/day-sky.hdr');
        hdr.projection = pc.TEXTUREPROJECTION_EQUIRECT;
        hdr.addressU = pc.ADDRESS_REPEAT;
        hdr.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        app.scene.skybox = pc.EnvLighting.generateSkyboxCubemap(hdr, 1024);
        const lighting = pc.EnvLighting.generateLightingSource(hdr);
        app.scene.envAtlas = pc.EnvLighting.generateAtlas(lighting);
        lighting.destroy();
        app.scene.skyboxMip = 0;
        app.scene.skyboxIntensity = 1;
        app.scene.ambientLight = new pc.Color(0, 0, 0);
        onStep('sky');

        // the models: each person's stand-in loaded as its own file (?copy=N), so its textures are its own
        const files = new Map();
        const want = ['haven-ground.glb', 'far-islands.glb', 'islet.glb', 'roost-frame.glb', 'perch.glb', 'chalk-board.glb', 'bakery.glb', 'trellis.glb', 'barrel.glb', 'dock.glb'];
        for (const c of CAST) want.push(c.copy ? `${c.file}?copy=${c.copy}` : c.file);
        await Promise.all([...new Set(want)].map(async (f) => {
            const name = f.split('?')[0];
            files.set(f, await loadContainer(app, M + f, name));
        }));
        this.files = files;
        onStep('models');
        this.groundGlb = await (await import('./glb.js')).readGlb(M + 'haven-ground.glb');
        this.loadSeconds = (performance.now() - t0) / 1000;
    }

    build() {
        const app = this.app;
        const get = (f) => this.files.get(f).resource;
        // the island ground; its collision nodes are for the walkers, never drawn
        const ground = get('haven-ground.glb').instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        app.root.addChild(ground);
        for (const e of ground.find((n) => /collision/.test(n.name))) e.enabled = false;
        this.world.push(ground);
        // the ground's vertex colours carry the grass amount (the kit's grass rule), never colour: glTF would
        // multiply them into the base colour, which drew the paths black
        const dataColours = (root) => {
            for (const r of root.findComponents('render')) for (const mi of r.meshInstances) {
                if (mi.material.diffuseVertexColor) { mi.material.diffuseVertexColor = false; mi.material.update(); }
            }
        };
        dataColours(ground);
        const node = (name) => {
            const n = ground.findByName(name);
            if (!n) throw new Error(`haven-ground.glb has no node ${name}`);
            return n;
        };
        const place = (file, at, opts = {}) => {
            const e = get(file).instantiateRenderEntity({ castShadows: opts.cast ?? true, receiveShadows: true });
            const p = at.getPosition(), r = at.getRotation();
            e.setPosition(p);
            e.setRotation(r);
            app.root.addChild(e);
            for (const c of e.find((n) => /collision/.test(n.name))) c.enabled = false;
            this.world.push(e);
            return e;
        };
        const roost = place('roost-frame.glb', node('place.roost-frame'));
        place('chalk-board.glb', node('place.chalk-board'));
        place('bakery.glb', node('place.bakery'));
        place('trellis.glb', node('place.trellis'));
        place('barrel.glb', node('place.barrel'));
        place('dock.glb', node('place.dock'));
        dataColours(place('islet.glb', node('place.islet')));
        const far = get('far-islands.glb').instantiateRenderEntity({ castShadows: false, receiveShadows: true });
        app.root.addChild(far);
        this.world.push(far);
        this.perchSpots = [];
        for (let i = 1; i <= 10; i++) {
            const spot = roost.findByName(`perch-spot.${String(i).padStart(2, '0')}`);
            if (!spot) throw new Error(`roost-frame.glb has no perch-spot.${i}`);
            place('perch.glb', spot);
            this.perchSpots.push(spot);
        }

        // the walkers' ground: heights from the island's collision
        const collision = primitives(this.groundGlb, 'haven-ground.collision');
        this.height = heightGrid(collision, 0.25);
        const surface = primitives(this.groundGlb, 'haven-ground.surface', 'm1-ground');
        this.grass = new Grass(this.device, surface);
        app.root.addChild(this.grass.entity);

        // the sun, from the sky's own sun (day-sky.json), with cascaded shadows
        const sun = new pc.Entity('sun');
        sun.addComponent('light', {
            type: 'directional', color: new pc.Color(...SUN_COLOR), intensity: 1.7036,
            castShadows: true, shadowResolution: 4096, numCascades: 4, cascadeDistribution: 0.55, shadowDistance: 60,
            shadowBias: 0.25, normalOffsetBias: 0.04, shadowType: pc.SHADOW_PCF5_32F
        });
        const up = new pc.Vec3(0, 1, 0), d = new pc.Vec3(...SUN_DIR).normalize();
        const axis = new pc.Vec3().cross(up, d).normalize();
        const angle = Math.acos(Math.min(1, Math.max(-1, up.dot(d)))) * 180 / Math.PI;
        sun.setRotation(new pc.Quat().setFromAxisAngle(axis, angle));   // the light shines down its -Y, so +Y points at the sun
        app.root.addChild(sun);
        this.sun = sun;
        this.grass.setSun(SUN_DIR, SUN_COLOR.map((c) => c * 1.7036));

        // the camera, with the stand-in look's effects (tone mapping, edge smoothing, bloom)
        const cam = new pc.Entity('camera');
        cam.addComponent('camera', { fov: 50, nearClip: 0.1, farClip: 4000, clearColor: new pc.Color(0.55, 0.66, 0.78) });
        app.root.addChild(cam);
        this.camera = cam;
        this.frame = new pc.CameraFrame(app, cam.camera);
        this.frame.rendering.toneMapping = pc.TONEMAP_NEUTRAL;
        this.frame.rendering.samples = 4;
        this.frame.bloom.intensity = 0.02;
        this.frame.update();
        this.setView(FRAMINGS.A);

        // everyone
        for (const spec of CAST) this.chars.push(this.makeCharacter(spec));
        this.loop = this.makeLoop(0, 6.2, 3.4, 1.9);
        this.loopS = 0;
        this.applyTier('top');
    }

    makeCharacter(spec) {
        const app = this.app;
        const container = this.files.get(spec.copy ? `${spec.file}?copy=${spec.copy}` : spec.file).resource;
        const model = container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        const root = new pc.Entity(`char-${spec.id}`);
        root.addChild(model);
        app.root.addChild(root);
        const tracks = new Map();
        for (const a of container.animations || []) tracks.set(a.resource.name, a.resource);
        const clip = spec.role === 'player' ? 'walk' : spec.role === 'tassel' ? 'idle' : spec.role === 'rafi' ? 'chalk_mark' : spec.clip;
        const track = tracks.get(clip);
        if (!track) throw new Error(`${spec.id}: no clip ${clip} (has ${[...tracks.keys()].join(', ')})`);
        model.addComponent('anim', { activate: true, speed: 1 });
        model.anim.assignAnimation(clip, track, undefined, 1, true);
        // start each one at its own point in its clip, so nobody moves in step
        const phase = (CAST.indexOf(spec) * 0.618) % 1;
        try { model.anim.baseLayer.activeStateCurrentTime = phase * track.duration; } catch { /* the first update sets it */ }
        const scale = spec.height && spec.built ? spec.height / spec.built : 1;
        root.setLocalScale(scale, scale, scale);
        const c = { spec, root, model, clip, scale, mis: model.findComponents('render').flatMap((r) => r.meshInstances) };
        if (spec.role === 'perch') {
            const spot = this.perchSpots[spec.perch - 1];
            root.setPosition(spot.getPosition());
            root.setEulerAngles(0, 0, 0);       // perches face +Z, as the Gearlings do
        } else if (spec.role === 'rafi') {
            // the chalk board's own spot for him (ASSEMBLY.md, known flaws: rafi_chalk_anchor), facing the board
            const x = 3.608, z = 0.587;
            root.setPosition(x, this.groundAt(x, z), z);
            root.setEulerAngles(0, 165 - 90, 0);   // the built Rafi looks along +X: turn the anchor's yaw by a quarter
        } else if (spec.role === 'stand') {
            const [x, z] = spec.at;
            root.setPosition(x, this.groundAt(x, z), z);
            const fx = 0 - x, fz = 4.5 - z;
            root.setEulerAngles(0, yawFor(spec.facing, fx, fz), 0);
        }
        return c;
    }

    groundAt(x, z) {
        const y = this.height.heightAt(x, z);
        return y === null ? 0 : y;
    }

    /** An ellipse on the plaza as a table of points by distance along it. */
    makeLoop(cx, cz, rx, rz) {
        const pts = [];
        let len = 0, px = cx + rx, pz = cz;
        const N = 720;
        for (let i = 0; i <= N; i++) {
            const a = (i / N) * Math.PI * 2;
            const x = cx + rx * Math.cos(a), z = cz + rz * Math.sin(a);
            len += Math.hypot(x - px, z - pz);
            pts.push([len, x, z]);
            px = x; pz = z;
        }
        return { pts, len };
    }

    loopAt(s) {
        const { pts, len } = this.loop;
        s = ((s % len) + len) % len;
        let lo = 0, hi = pts.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] < s) lo = mid; else hi = mid; }
        const a = pts[lo], b = pts[hi];
        const t = (s - a[0]) / Math.max(1e-6, b[0] - a[0]);
        const x = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
        const dx = b[1] - a[1], dz = b[2] - a[2];
        const l = Math.hypot(dx, dz) || 1;
        return { x, z, fx: dx / l, fz: dz / l };
    }

    setView(f) {
        this.camera.camera.fov = f.fov;
        this.camera.setPosition(f.pos[0], f.pos[1], f.pos[2]);
        this.camera.lookAt(f.target[0], f.target[1], f.target[2]);
    }

    /** Ease the camera to a framing over `seconds` (smoothstep in position and in aim). */
    moveCamera(to, seconds) {
        const p = this.camera.getPosition();
        const fwd = this.camera.forward;
        const cur = { pos: [p.x, p.y, p.z], target: [p.x + fwd.x * 10, p.y + fwd.y * 10, p.z + fwd.z * 10], fov: this.camera.camera.fov };
        this.camFrom = cur;
        this.camTo = to;
        this.camT = 0;
        this.camEase = Math.max(0.01, seconds);
    }

    update(dt) {
        this.time += dt;
        // the camera's ease
        if (this.camT < 1 && this.camFrom) {
            this.camT = Math.min(1, this.camT + dt / this.camEase);
            const s = this.camT * this.camT * (3 - 2 * this.camT);
            const lerp = (a, b) => a.map((v, i) => v + (b[i] - v) * s);
            this.setView({ pos: lerp(this.camFrom.pos, this.camTo.pos), target: lerp(this.camFrom.target, this.camTo.target), fov: this.camFrom.fov + (this.camTo.fov - this.camFrom.fov) * s });
        }
        // the walk round the plaza
        const speed = 1.05;
        this.loopS += speed * dt;
        for (const c of this.chars) {
            const r = c.spec.role;
            if (r === 'player') {
                const p = this.loopAt(this.loopS);
                c.root.setPosition(p.x, this.groundAt(p.x, p.z), p.z);
                c.root.setEulerAngles(0, yawFor('x', p.fx, p.fz), 0);
                this.playerAt = p;
            } else if (r === 'follow') {
                const p = this.loopAt(this.loopS - c.spec.behind);
                const side = (c.spec.behind * 7.3) % 1 - 0.5;
                const x = p.x - p.fz * side * 0.35, z = p.z + p.fx * side * 0.35;
                c.root.setPosition(x, this.groundAt(x, z), z);
                c.root.setEulerAngles(0, yawFor('z', p.fx, p.fz), 0);
            }
        }
        const tassel = this.chars.find((c) => c.spec.role === 'tassel');
        if (tassel && this.playerAt) {
            const p = this.playerAt;
            const x = p.x + p.fz * -0.45, z = p.z - p.fx * -0.45;
            const y = this.groundAt(p.x, p.z) + 1.15 + 0.06 * Math.sin(this.time * Math.PI * 2 / 1.6);
            tassel.root.setPosition(x, y, z);
            const cp = this.camera.getPosition();
            tassel.root.setEulerAngles(0, yawFor('z', cp.x - x, cp.z - z), 0);
        }
        this.grass.update(this.camera.getPosition(), this.time);
    }

    applyTier(name) {
        const light = this.sun.light;
        const device = this.device;
        if (name === 'top') {
            this.frame.rendering.renderTargetScale = 1;
            this.frame.rendering.samples = 4;
            this.frame.bloom.intensity = 0.02;
            light.shadowResolution = 4096;
            light.numCascades = 4;
            light.shadowDistance = 60;
            light.shadowType = pc.SHADOW_PCF5_32F;
            this.grass.setTier('top');
        } else {
            // the lowest tier draws exactly 1280 x 720 pixels, upscaled to the window (the kit's quality_tiers)
            this.frame.rendering.renderTargetScale = 1280 / device.width;
            this.frame.rendering.samples = 1;
            this.frame.bloom.intensity = 0;
            light.shadowResolution = 2048;
            light.numCascades = 1;
            light.shadowDistance = 30;
            light.shadowType = pc.SHADOW_PCF3_32F;
            this.grass.setTier('lowest');
        }
        this.frame.update();
        this.tier = name;
    }

    /** What a tier draws, for the report. */
    tierSettings() {
        const l = this.sun.light, f = this.frame.rendering;
        return {
            tier: this.tier,
            canvas_px: [this.device.width, this.device.height],
            render_px: [Math.round(this.device.width * f.renderTargetScale), Math.round(this.device.height * f.renderTargetScale)],
            msaa: f.samples, bloom: this.frame.bloom.intensity, tone_mapping: 'neutral', hdr_format: this.frame.hdrFormat,
            shadow: { resolution: l.shadowResolution, cascades: l.numCascades, distance: l.shadowDistance, type: l.shadowType },
            grass: { ...this.grass.lod, planted: this.grass.bladeCount, drawn_last_frame: this.grass.drawn }
        };
    }

    /** Pricing switches (mode=price): a feature off or on. */
    setFeature(name, on) {
        if (name === 'grass') this.grass.entity.enabled = on;
        else if (name === 'shadows') this.sun.light.castShadows = on;
        else if (name === 'msaa') { this.frame.rendering.samples = on ? 4 : 1; this.frame.update(); }
        else if (name === 'bloom') { this.frame.bloom.intensity = on ? 0.02 : 0; this.frame.update(); }
        else if (name === 'characters') for (const c of this.chars) c.root.enabled = on;
        else if (name === 'world') for (const w of this.world) w.enabled = on;
        else throw new Error(`no feature ${name}`);
    }

    /**
     * Who is in the picture (mark F4): each character's bounding box (its drawn meshes', in the world) must have
     * its middle inside the frame and in front of the camera.
     */
    onScreen() {
        const cam = this.camera.camera;
        const w = this.device.clientRect.width, h = this.device.clientRect.height;
        const out = [];
        const screen = new pc.Vec3();
        for (const c of this.chars) {
            const box = new pc.BoundingBox();
            let first = true;
            for (const mi of c.mis) {
                if (first) { box.copy(mi.aabb); first = false; } else box.add(mi.aabb);
            }
            const mid = box.center;
            cam.worldToScreen(mid, screen);
            const inFront = screen.z > cam.nearClip && screen.z < cam.farClip;
            const inside = inFront && screen.x >= 0 && screen.x <= w && screen.y >= 0 && screen.y <= h;
            // the box's height on the screen, for the report
            const top = new pc.Vec3(mid.x, box.getMax().y, mid.z), bottom = new pc.Vec3(mid.x, box.getMin().y, mid.z);
            const st = new pc.Vec3(), sb = new pc.Vec3();
            cam.worldToScreen(top, st);
            cam.worldToScreen(bottom, sb);
            out.push({ id: c.spec.id, inside, x: Math.round(screen.x), y: Math.round(screen.y), px_tall: Math.round(Math.abs(sb.y - st.y)) });
        }
        return out;
    }

    counts() {
        let tris = 0, mis = 0;
        const walk = (e) => {
            for (const r of e.findComponents('render')) for (const mi of r.meshInstances) {
                mis++;
                tris += mi.mesh.primitive[0].count / 3;
            }
        };
        for (const c of this.chars) walk(c.root);
        const charTris = tris;
        for (const w of this.world) walk(w);
        return { characters: this.chars.length, character_triangles: Math.round(charTris), world_triangles: Math.round(tris - charTris), mesh_instances: mis, grass_blades: this.grass.bladeCount };
    }
}
