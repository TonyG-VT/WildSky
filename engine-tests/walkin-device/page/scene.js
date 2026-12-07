// The proof page's scene: the demo's own pieces as built (stand-ins until their look is approved), placed on
// the island ground by its own place.* nodes (M1's assembly, art/3d/m1/world/world.json), lit with a stand-in
// set of the features a lit 3D game turns on (PASS-MARKS.md, "The picture"): an HDR camera frame with 4x
// multisampling, bloom and tone mapping; a sun with two shadow cascades; image light from aw-env-sky, turned
// into a sky and a light atlas on the graphics chip (so it is lost with the device and must be made again);
// clustered lamps with a shadow inside the bakery.
import * as pc from 'playcanvas';

export const LIB = '/library';

export function loadContainer(app, url) {
    return new Promise((resolve, reject) => {
        const asset = new pc.Asset(url, 'container', { url });
        asset.once('load', () => resolve(asset));
        asset.once('error', (err) => reject(new Error(`${url}: ${err}`)));
        app.assets.add(asset);
        app.assets.load(asset);
    });
}

export function loadTexture(app, url, data = {}) {
    return new Promise((resolve, reject) => {
        const asset = new pc.Asset(url, 'texture', { url }, data);
        asset.once('load', () => resolve(asset.resource));
        asset.once('error', (err) => reject(new Error(`${url}: ${err}`)));
        app.assets.add(asset);
        app.assets.load(asset);
    });
}

/** Every entity under `root` (itself included). */
export function walk(root, fn) {
    fn(root);
    for (const c of root.children) walk(c, fn);
}

export function findNode(root, name) {
    let found = null;
    walk(root, (e) => { if (!found && e.name === name) found = e; });
    if (!found) throw new Error(`no node named ${name}`);
    return found;
}

/** Hides the .collision nodes, as a game hides them (the library's pitfall: they draw plain white otherwise). */
export function hideCollision(root) {
    walk(root, (e) => { if (e.name.endsWith('.collision')) e.enabled = false; });
}

/** Puts `entity` where `node` is, in world space. */
export function placeAt(entity, node) {
    entity.setPosition(node.getPosition());
    entity.setRotation(node.getRotation());
}

/** The sky and the light it gives, made on the graphics chip from the HDR picture. */
export class Sky {
    constructor(app, hdr) {
        this.app = app;
        this.hdr = hdr;
        this.hdr.projection = pc.TEXTUREPROJECTION_EQUIRECT;
        this.made = 0;
        this.make();
    }

    /** Draws the sky cubemap and the light atlas from the HDR; called again after a lost device. */
    make() {
        const old = [this.skybox, this.atlas];
        const lighting = pc.EnvLighting.generateLightingSource(this.hdr, { size: 256 });
        this.atlas = pc.EnvLighting.generateAtlas(lighting, { size: 512 });
        lighting.destroy();
        this.skybox = pc.EnvLighting.generateSkyboxCubemap(this.hdr, 512);
        this.app.scene.envAtlas = this.atlas;
        this.app.scene.skybox = this.skybox;
        this.app.scene.skyboxIntensity = 1.0;
        for (const t of old) t?.destroy();
        this.made++;
    }
}

export function setUpLight(app, ground) {
    const scene = app.scene;
    scene.ambientLight = new pc.Color(0, 0, 0);
    scene.exposure = 1.0;
    scene.clusteredLightingEnabled = true;
    scene.lighting.shadowsEnabled = true;
    scene.lighting.cookiesEnabled = false;
    scene.lighting.shadowAtlasResolution = 2048;
    scene.lighting.maxLightsPerCell = 8;
    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional', color: new pc.Color(1.0, 0.96, 0.90), intensity: 2.2,
        castShadows: true, shadowResolution: 2048, shadowDistance: 40, numCascades: 2, cascadeDistribution: 0.5,
        shadowBias: 0.2, normalOffsetBias: 0.04, shadowType: pc.SHADOW_PCF3_32F
    });
    // from the island's own sun anchor toward the roost
    const at = findNode(ground, 'anchor.sun').getPosition();
    sun.setPosition(at);
    sun.lookAt(pc.Vec3.ZERO);
    sun.rotateLocal(90, 0, 0); // a directional light shines down its -Y: turn -Y to where -Z looked
    app.root.addChild(sun);
    return sun;
}

export function cameraFrame(app, camera) {
    const frame = new pc.CameraFrame(app, camera.camera);
    frame.rendering.samples = 4;
    frame.rendering.toneMapping = pc.TONEMAP_NEUTRAL;
    frame.bloom.intensity = 0.015;
    frame.bloom.blurLevel = 12;
    frame.update();
    return frame;
}

/** glTF's emissive strength extension isn't read by PlayCanvas 2.24 (the library's pitfall for aw-bakery). */
export function emissiveStrength(root, byName) {
    walk(root, (e) => {
        for (const mi of e.render?.meshInstances ?? []) {
            const m = mi.material;
            const s = byName[m.name];
            if (s && m.emissiveIntensity !== s) { m.emissiveIntensity = s; m.update(); }
        }
    });
}

/** Every material drawn under `root`. */
export function materialsUnder(root) {
    const set = new Set();
    walk(root, (e) => { for (const mi of e.render?.meshInstances ?? []) set.add(mi.material); });
    return [...set];
}

/** The world box round everything drawn under `root`. */
export function boundsOf(root) {
    let box = null;
    walk(root, (e) => {
        for (const mi of e.render?.meshInstances ?? []) {
            if (!box) { box = new pc.BoundingBox(); box.copy(mi.aabb); } else box.add(mi.aabb);
        }
    });
    return box;
}
