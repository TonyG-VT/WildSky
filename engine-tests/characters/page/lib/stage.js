// The test stage: a camera, one sun and a soft sky light (neutral, no look of its own: the user hasn't
// approved an Aetherwild look), a ground with a 10 cm grid so sliding feet show, and simple grey shapes
// for the slopes, ledges, wall and roof the clips touch. Labels say what each film shows.
import * as pc from 'playcanvas';

export class Stage {
    constructor(app, device, containers, glbs) {
        this.app = app;
        this.device = device;
        this.containers = containers;
        this.glbs = glbs;
        this.props = [];
        const cam = new pc.Entity('camera');
        cam.addComponent('camera', { clearColor: new pc.Color(0.64, 0.74, 0.84), fov: 40, nearClip: 0.05, farClip: 200 });
        cam.camera.toneMapping = pc.TONEMAP_NEUTRAL;
        cam.camera.gammaCorrection = pc.GAMMA_SRGB;
        // the environment lights the scene but isn't drawn as the sky (the plain clear colour stays behind)
        cam.camera.layers = cam.camera.layers.filter((id) => id !== pc.LAYERID_SKYBOX);
        app.root.addChild(cam);
        this.camera = cam;
        const sun = new pc.Entity('sun');
        sun.addComponent('light', {
            type: 'directional', color: new pc.Color(1.0, 0.967299, 0.906463), intensity: 1.7036,
            castShadows: true, shadowResolution: 4096, shadowDistance: 14, numCascades: 1,
            shadowBias: 0.2, normalOffsetBias: 0.03, shadowType: pc.SHADOW_PCF3_32F
        });
        sun.setEulerAngles(-50, 215, 0);   // from the camera's side (+Z), so faces and hands are lit in the films
        app.root.addChild(sun);
        this.sun = sun;
        app.scene.ambientLight = new pc.Color(0.40, 0.43, 0.50);
        // a plain sky-over-ground environment, so metals (the trellis's brass, the barrel's hoops) have something to
        // reflect: with none they draw black. Neutral, no look of its own.
        this.environment();
        this.gridTex = this.makeGrid();
        this.groundMat = this.material([0.86, 0.82, 0.72], this.gridTex);
        this.greyMat = this.material([0.62, 0.62, 0.60]);
        this.stoneMat = this.material([0.66, 0.63, 0.58]);
        this.flat = new pc.StandardMaterial();
        this.flat.useLighting = false;
        this.flat.diffuse = new pc.Color(0, 0, 0);
        this.flat.emissive = new pc.Color(1, 1, 1);
        this.flat.cull = pc.CULLFACE_NONE;
        this.flat.update();
    }

    environment() {
        const w = 512, h = 256;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d');
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0.0, '#7f9fc4');
        grad.addColorStop(0.47, '#c9d6e3');
        grad.addColorStop(0.5, '#b9ad96');
        grad.addColorStop(1.0, '#8a7f6c');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        const src = new pc.Texture(this.device, { width: w, height: h, format: pc.PIXELFORMAT_SRGBA8, mipmaps: false, projection: pc.TEXTUREPROJECTION_EQUIRECT, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
        src.setSource(c);
        const lighting = pc.EnvLighting.generateLightingSource(src);
        this.app.scene.envAtlas = pc.EnvLighting.generateAtlas(lighting);
        lighting.destroy();
        src.destroy();
        this.app.scene.ambientLight = new pc.Color(0, 0, 0);
        this.app.scene.skyboxIntensity = 1;
    }

    material(rgb, tex = null) {
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(rgb[0], rgb[1], rgb[2]);
        m.gloss = 0.25;
        m.metalness = 0;
        m.useMetalness = true;
        if (tex) { m.diffuseMap = tex; m.diffuseMapTiling = new pc.Vec2(1, 1); }
        m.update();
        return m;
    }

    /** A 2 m square texture: 1 m squares, 10 cm lines; tiled by UVs set per ground. */
    makeGrid() {
        const size = 1024;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const g = c.getContext('2d');
        g.fillStyle = '#e6dfcf'; g.fillRect(0, 0, size, size);
        g.strokeStyle = 'rgba(90,80,60,0.35)'; g.lineWidth = 2;
        for (let i = 0; i <= 20; i++) { const x = i * size / 20; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, size); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(size, x); g.stroke(); }
        g.strokeStyle = 'rgba(60,50,35,0.85)'; g.lineWidth = 6;
        for (let i = 0; i <= 2; i++) { const x = i * size / 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, size); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(size, x); g.stroke(); }
        const tex = new pc.Texture(this.device, { width: size, height: size, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, anisotropy: 8 });
        tex.setSource(c);
        tex.srgb = true;
        return tex;
    }

    label(text = '', note = '') {
        document.getElementById('label').textContent = text;
        document.getElementById('note').textContent = note;
    }

    view(pos, target, fov = 40) {
        this.camera.camera.fov = fov;
        this.camera.setPosition(pos[0], pos[1], pos[2]);
        this.camera.lookAt(target[0], target[1], target[2]);
    }

    clear() {
        for (const e of this.props) e.destroy();
        this.props = [];
    }

    /** A flat or tilted ground (a Ground from shapes.js) drawn as a square `size` metres across, centred at `at`. */
    ground(ground, size = 24, at = [0, 0, 0]) {
        const e = new pc.Entity('ground');
        e.addComponent('render', { type: 'plane', material: this.groundMat, castShadows: false, receiveShadows: true });
        const y = ground.heightAt(at[0], at[2]);
        e.setPosition(at[0], y, at[2]);
        const n = ground.n;
        const q = new pc.Quat();
        // turn the plane's up (0, 1, 0) onto the ground's normal
        const axis = new pc.Vec3(n[2], 0, -n[0]);
        const ang = Math.acos(Math.max(-1, Math.min(1, n[1]))) * 180 / Math.PI;
        if (axis.length() > 1e-9) q.setFromAxisAngle(axis.normalize(), ang);
        e.setRotation(q);
        e.setLocalScale(size, 1, size);
        // the plane's UVs run 0-1 across it: tile the 2 m texture
        const mat = this.groundMat.clone();
        mat.diffuseMapTiling = new pc.Vec2(size / 2, size / 2);
        mat.update();
        e.render.material = mat;
        this.app.root.addChild(e);
        this.props.push(e);
        return e;
    }

    box(b, mat = this.greyMat) {
        const e = new pc.Entity(b.name || 'box');
        e.addComponent('render', { type: 'box', material: mat, castShadows: true, receiveShadows: true });
        e.setPosition(b.c[0], b.c[1], b.c[2]);
        const m = new pc.Mat4();
        const [x, y, z] = b.ax;
        m.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1]);
        const q = new pc.Quat().setFromMat4(m);
        e.setRotation(q);
        e.setLocalScale(b.h[0] * 2, b.h[1] * 2, b.h[2] * 2);
        this.app.root.addChild(e);
        this.props.push(e);
        return e;
    }

    /** A copy of a prop file (trellis, barrel) with its collision nodes hidden. */
    prop(id) {
        const e = this.containers[id].resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        const hide = (n) => { if (n.name.endsWith('.collision') && n.render) n.render.enabled = false; n.children.forEach(hide); };
        hide(e);
        this.app.root.addChild(e);
        this.props.push(e);
        return e;
    }
}
