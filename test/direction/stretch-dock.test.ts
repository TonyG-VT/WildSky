import { AppBase, AppOptions, NullGraphicsDevice, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { group } from '../../src/game/morning/props.ts';
import { dockStep, stretchDock } from '../../src/game/stretch-dock.ts';

it('meets the posts at the end of the approach and levels after three shrinking swings', () => {
    expect(dockStep('Near', 8, 9.39, false).reached).toBe(false);
    expect(dockStep('Near', 8, 9.4, false).reached).toBe(true);
    let last = Infinity;
    for (let i = 0; i < 6; i++) {
        const { roll, reached, gate } = dockStep(i ? 'Rock' : 'Touch', i ? (i - .5) * .6 : .3, 11, false);
        expect(roll * (-1) ** i).toBeGreaterThan(0);
        expect(Math.abs(roll)).toBeLessThan(last);
        if (!i) expect(roll).toBeCloseTo(2.5);
        last = Math.abs(roll);
        expect(reached).toBe(false);
        expect(gate).toBe(0);
    }
    expect(dockStep('Touch', .6, 11, false).reached).toBe(true);
    expect(dockStep('Rock', 3, 11, false)).toMatchObject({ reached: true, roll: 0, gate: 0 });
});

it('ties before opening and restores the open berth ashore', () => {
    expect(dockStep('Ropes', .55, 15, false)).toEqual({ roll: 0, tight: .5, gate: 0, reached: false });
    expect(dockStep('Ropes', 1.1, 15, false)).toEqual({ roll: 0, tight: 1, gate: 0, reached: true });
    expect(dockStep('Gate', .55, 15, false)).toEqual({ roll: 0, tight: 1, gate: .5, reached: false });
    expect(dockStep('Gate', 1.1, 15, false)).toEqual({ roll: 0, tight: 1, gate: 1, reached: true });
    expect(dockStep('', 0, 11, true)).toMatchObject({ roll: 0, tight: 1, gate: 1 });
});

it('keeps both feet on deck while balancing and straightens both ties', () => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    app.init(options);
    try {
        const ship = group(app.root, 'Ferry', 32.5, 1.027, 8.85);
        ship.setEulerAngles(0, -180, 0);
        const boy = group(ship, 'Child', 2.3, 0, -1.7);
        boy.setLocalEulerAngles(0, 96, 0);
        const hip = group(boy, 'Hip', 0, .58, 0);
        const waist = group(hip, 'Waist', 0, .06, 0);
        group(waist, 'R_Upperarm');
        const feet = ['L','R'].map((side, i) => {
            const leg = group(hip, side + '_Thigh', i ? -.08 : .08);
            const knee = group(leg, side + '_Shin', 0, -.27);
            return group(knee, side + '_Foot', 0, -.27);
        });
        const coat = group(ship, 'Jacket'), tassel = group(ship, 'Tassel');
        const berth = stretchDock(ship, boy, coat, tassel, (parent, name) => group(parent, name));
        const { roll } = berth.draw('Touch', .3, 11, false);
        const planted = feet.map(foot => foot.getPosition().clone());
        berth.balance(roll, true);
        expect(hip.getLocalPosition().y).toBeLessThan(.58);
        expect(tassel.getLocalPosition().y).toBeLessThan(0);
        feet.forEach((foot, i) => expect(foot.getPosition().distance(planted[i])).toBeLessThan(.00001));
        const links = ship.findByName('Mooring ropes')!.children;
        const length = links.length / 2;
        expect(length).toBeGreaterThan(1);
        function straight(i: number) {
            const a = links[i].getPosition(), b = links[i + length - 1].getPosition();
            const mid = links[i + length / 2].getPosition();
            return new Vec3().cross(b.clone().sub(a), mid.clone().sub(a)).length();
        }
        for (const i of [0, length]) expect(straight(i)).toBeGreaterThan(.1);
        ship.setPosition(32.5, 1.027, 8.85);
        ship.setEulerAngles(0, -180, 0);
        berth.draw('Ropes', 1.1, 11, false);
        for (const i of [0, length]) expect(straight(i)).toBeLessThan(.00001);
    } finally { app.destroy(); }
});
