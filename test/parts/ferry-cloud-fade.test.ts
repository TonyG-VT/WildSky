import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem, StandardMaterial, Texture } from 'playcanvas';
import { expect, it, vi } from 'vitest';
import type { Shell } from '../../src/game/shell.ts';
import type { Sky } from '../../src/world/sky/sky.ts';
import { DAWN_AIR } from '../../src/world/sky/look.ts';
import { cloudBreak } from '../../src/parts/ferry/clouds.ts';
import type { Ride } from '../../src/parts/ferry/story.ts';

// The drawn opacity, not the public property. In PlayCanvas 2.24 a changed typed property
// reaches the material's uniform storage only through update(): the first render fills the
// storage, and later renders upload it as it is (Material#_prepareUniformBuffer). A puff that
// sets its opacity without update() keeps fading on paper while the screen draws the old
// value. That was the owner-visible cloud bug fixed in phase2/clouds (dc465de5); this guards it.
type Storage = { storageFloat32: Float32Array; format: { get(name: string): { offset: number } | undefined } };
type Prepared = { _prepareUniformBuffer(device: unknown): void; _uniformBuffer: Storage | null };

function drawnOpacity(material: StandardMaterial, device: NullGraphicsDevice) {
    const m = material as unknown as Prepared;
    m._prepareUniformBuffer(device);        // what each render does before it draws
    const buffer = m._uniformBuffer!;
    const slot = buffer.format.get('material_opacity');
    if (!slot) throw Error('material_opacity is not in the material uniform buffer');
    return buffer.storageFloat32[slot.offset];
}

it('draws every mist puff at the opacity it was given, frame after frame', () => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app.init(options);
    const root = new Entity('sky');
    const far = new Entity('aw-sky-far-islands');
    const ship = new Entity('ship');
    app.root.addChild(ship);
    app.root.addChild(root);
    root.addChild(far);
    for (let i = 1; i <= 4; i++) far.addChild(new Entity('far.' + i));
    const sky = { root, looks: () => ({ dawn: DAWN_AIR }), air: () => ({ toSun: [1, 0, 0] }), setIslandSurface: vi.fn() };
    const canvas = { getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
        save() {}, restore() {}, translate() {}, scale() {}, fillRect() {},
    }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    vi.stubGlobal('window', { innerWidth: 1920, innerHeight: 1080 });
    vi.spyOn(Texture.prototype, 'setSource').mockImplementation(() => {});
    try {
        const bank = cloudBreak({ stage: { device, app } } as unknown as Shell, sky as unknown as Sky, ship);
        const group = app.root.findByName('Ferry cloud bank')!;
        const mists = group.children.filter(c => c.name === 'Mist') as Entity[];
        const materials = mists.map(m => m.render!.meshInstances[0].material as StandardMaterial);
        expect(materials.length).toBeGreaterThan(0);
        // The first render: every puff's storage is made and filled once.
        for (const material of materials) drawnOpacity(material, device);
        const ride = { time: 0, gust: -1, ripple: -1, reveal: -1, fourth: -1, haven: -1 } as Ride;
        let changed = 0;
        let checked = 0;
        const before = materials.map(m => m.opacity);
        for (const t of [0.35, 5, 12, 20, 30, 38, 42, 50, 85, 120]) {
            ride.time = t;
            if (t >= 42) ride.gust = t - 42;
            bank.update(ride, false);
            materials.forEach((material, i) => {
                if (material.opacity !== before[i]) changed++;
                before[i] = material.opacity;
                if (!mists[i].enabled) return;
                checked++;
                expect(drawnOpacity(material, device), `puff ${i} at ${t} s`).toBeCloseTo(material.opacity, 5);
            });
        }
        // Not vacuous: the puffs really fade, and drawn ones were compared.
        expect(changed).toBeGreaterThan(10);
        expect(checked).toBeGreaterThan(10);
        // Fix 3 keeps the models in the sky. The fourth landmark in the
        // spoken count is the lookout (far.3), behind the sliding bank.
        const visible = () => [1, 4, 2, 3].map(i => far.findByName('far.' + i)!.enabled);
        bank.update(ride, false, true);
        expect(visible()).toEqual([true, true, true, false]);
        expect(ride.reveal).toBe(-1);
        bank.update(ride);
        expect(visible()).toEqual([false, false, false, false]);
        ride.reveal = 4;
        bank.update(ride);
        expect(visible()).toEqual([true, true, true, false]);
        ride.fourth = 1.3;
        bank.update(ride);
        expect(visible()).toEqual([true, true, true, true]);
        const curtain = mists.filter(m => m.getLocalScale().x === 260);
        expect(curtain).toHaveLength(2);
        ride.fourth = 9;
        bank.update(ride, true);
        expect(curtain.map(m => m.getLocalPosition().z)).toEqual([-160, 160]);
        expect(visible()).toEqual([true, true, true, true]);
        for (let i = 1; i <= 4; i++) expect(far.findByName('far.' + i)!.parent).toBe(far);
        bank.destroy();
    } finally {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        app.destroy();
    }
});
