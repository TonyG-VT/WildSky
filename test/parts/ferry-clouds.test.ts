import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem, Texture } from 'playcanvas';
import { expect, it, vi } from 'vitest';
import type { Shell } from '../../src/game/shell.ts';
import type { Sky } from '../../src/world/sky/sky.ts';
import { DAWN_AIR } from '../../src/world/sky/look.ts';
import { cloudBreak } from '../../src/parts/ferry/clouds.ts';
import type { Ride } from '../../src/parts/ferry/story.ts';

it.each([true, false])('hides all islands until the count and restores the original sky (%s)', enabled => {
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
    root.enabled = false;
    root.addChild(far);
    far.enabled = enabled;
    for (let i = 1; i <= 4; i++) far.addChild(new Entity('far.' + i));
    const setIslandSurface = vi.fn();
    const sky = { root, looks: () => ({ dawn: DAWN_AIR }), air: () => ({ toSun: [1, 0, 0] }), setIslandSurface };
    const canvas = { getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
        save() {}, restore() {}, translate() {}, scale() {}, fillRect() {},
    }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    vi.stubGlobal('window', { innerWidth: 1920, innerHeight: 1080 });
    vi.spyOn(Texture.prototype, 'setSource').mockImplementation(() => {});
    try {
        const bank = cloudBreak({ stage: { device, app } } as unknown as Shell, sky as unknown as Sky, ship);
        root.enabled = true;
        const group = app.root.findByName('Ferry cloud bank')!;
        const ride = { time: 0, gust: -1, ripple: -1, reveal: -1, fourth: -1, haven: -1 } as Ride;
        function count(hold = false) {
            bank.update(ride, hold);
            // The approved islands remain in the sky. No copy follows the bank.
            expect(group.children.filter(c => c.name.startsWith('far.'))).toHaveLength(0);
            return far.children.filter(c => c.name.startsWith('far.') && c.enabled).length;
        }
        for (const t of [0, 0.35, 20, 38, 42, 85, 120]) {
            ride.time = t;
            if (t >= 42) ride.gust = t - 42;
            expect(count()).toBe(0);
            expect(far.enabled).toBe(false);
            const passing = group.children.filter(c => c.name === 'Mist' && c.enabled);
            expect(passing.length).toBeGreaterThan(0);
            expect(passing.every(c => c.getLocalPosition().x >= 11)).toBe(true);
        }
        ride.reveal = 2;
        expect(count()).toBe(3);
        ride.fourth = 1.5;
        expect(count()).toBe(4);
        expect(far.enabled).toBe(true);
        // The last render from the counting camera still sees the four
        // islands after 1.36 starts. Only the next view sees Haven.
        ship.setPosition(2, 1, 0);
        ride.haven = 1 / 24;
        expect(count(true)).toBe(4);
        expect(group.getPosition().toArray()).toEqual([2, 1, 0]);
        expect(far.enabled).toBe(true);
        for (const node of far.children) expect(node.getPosition().toArray()).toEqual([0, 0, 0]);
        expect(count()).toBe(enabled ? 4 : 0);
        expect(far.enabled).toBe(enabled);
        ride.haven = -1;
        count();
        bank.destroy();
        expect(far.enabled).toBe(enabled);
        // Leave the approved surface untouched, even on an early quit.
        expect(setIslandSurface).not.toHaveBeenCalled();
        expect(app.root.findByName('Ferry cloud bank')).toBeNull();
    } finally {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        app.destroy();
    }
});
