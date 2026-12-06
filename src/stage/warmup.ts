// Builds every shader before the player sees the scene. Riverheart's engine check found the first time a
// look is drawn with empty caches the picture stalls 0.4 to 1.7 s while the browser builds its shaders; so
// whatever the game will show is drawn once behind the loading cover, and the cover lifts only when
// frames come quickly again. Made from Riverheart's src/render/warmup.ts (build/b9-10), with Aetherwild's
// own entity name and a time limit (the playcanvas-web skill, To try: "a warm-up with a time limit").
import { Entity, type AppBase, type Material } from 'playcanvas';

export interface WarmupReport {
    readonly frames: number;
    readonly ms: number;
    /** The slowest frame while warming up, in ms (about what a player would have felt as a stall). */
    readonly slowestFrameMs: number;
    readonly proxies: number;
    /** True if frames were coming quickly again when it ended (false: it ran out of frames or time). */
    readonly settled: boolean;
}

export interface WarmupOptions {
    readonly minFrames?: number;
    /** A frame under this many ms counts as quick. */
    readonly quickMs?: number;
    /** This many quick frames in a row end the warm-up. */
    readonly quickFrames?: number;
    readonly maxFrames?: number;
    /** Give up after this many ms, so a slow chip never keeps the cover up for minutes. */
    readonly maxMs?: number;
}

export class ShaderWarmup {
    private readonly app: AppBase;
    private readonly rack = new Entity('aw-warmup');
    private readonly hidden: Entity[] = [];
    private proxies = 0;

    /** `camera` is the entity the scene is drawn from: the proxies ride in front of it. */
    constructor(app: AppBase, camera: Entity) {
        this.app = app;
        this.rack.setLocalPosition(0, 0, -6);
        camera.addChild(this.rack);
    }

    /** One small shape in this material, so its shaders (and its shadow shaders) are built. */
    addMaterial(material: Material): void {
        if ((material as { diffuseVertexColor?: boolean }).diffuseVertexColor) return;
        const e = new Entity('warm');
        e.addComponent('render', { type: 'sphere', material, castShadows: true, receiveShadows: true });
        const i = this.proxies++;
        e.setLocalPosition(((i % 10) - 4.5) * 0.3, (Math.floor(i / 10) - 2) * 0.3, 0);
        e.setLocalScale(0.2, 0.2, 0.2);
        this.rack.addChild(e);
    }

    addMaterials(materials: Iterable<Material>): void {
        for (const m of materials) this.addMaterial(m);
    }

    /** Something in the scene but hidden for now: shown for the warm-up and hidden again after. */
    addHidden(entity: Entity): void {
        if (!entity.enabled) this.hidden.push(entity);
    }

    async run(options: WarmupOptions = {}): Promise<WarmupReport> {
        const minFrames = options.minFrames ?? 6;
        const quickMs = options.quickMs ?? 34;
        const quickFrames = options.quickFrames ?? 3;
        const maxFrames = options.maxFrames ?? 900;
        const maxMs = options.maxMs ?? 20_000;
        for (const e of this.hidden) e.enabled = true;
        const start = performance.now();
        let last = start, frames = 0, quick = 0, slowest = 0, settled = false;
        await new Promise<void>((resolve) => {
            const onFrame = (): void => {
                const now = performance.now();
                const took = now - last;
                last = now;
                frames++;
                if (frames > 1) slowest = Math.max(slowest, took);
                quick = took < quickMs ? quick + 1 : 0;
                settled = frames >= minFrames && quick >= quickFrames;
                if (settled || frames >= maxFrames || now - start >= maxMs) {
                    this.app.off('frameend', onFrame);
                    resolve();
                }
            };
            this.app.on('frameend', onFrame);
        });
        for (const e of this.hidden) e.enabled = false;
        this.hidden.length = 0;
        const proxies = this.proxies;
        this.rack.destroy();
        this.proxies = 0;
        return { frames, ms: Math.round(performance.now() - start), slowestFrameMs: Math.round(slowest), proxies, settled };
    }
}
