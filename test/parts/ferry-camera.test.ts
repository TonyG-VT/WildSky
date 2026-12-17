import { GraphNode, Vec3, type Entity } from 'playcanvas';
import { afterEach, expect, it, vi } from 'vitest';
import { rideCamera } from '../../src/parts/ferry/camera.ts';
import type { Shell } from '../../src/game/shell.ts';
import type { Ride } from '../../src/parts/ferry/story.ts';
import type { FerryFrame } from '../../src/parts/ferry/walk.ts';

afterEach(() => vi.unstubAllGlobals());

function setup(follow = true) {
    const drawImage = vi.fn();
    const layer = {
        style: { opacity: '' }, isConnected: false, setAttribute() {},
        getContext: () => ({ drawImage }),
        remove() { this.isConnected = false; },
    };
    vi.stubGlobal('document', {
        createElement: () => layer,
        body: { append() { layer.isConnected = true; } }
    });
    const stop = vi.fn();
    let render = () => {};
    const camera = Object.assign(new GraphNode(), { camera: { fov: 65, nearClip: 0.1 } });
    const stage = {
        camera, device: { canvas: { width: 1280, height: 720 } },
        frames: { onFrame(cb: () => void) { render = cb; return stop; } }
    };
    const view = rideCamera({ stage } as unknown as Shell, new GraphNode() as Entity);
    const tick = (line: string, dt = 0.04, skip = false) => view.update(dt, {
        time: 23, stagingCue: line, reveal: -1, haven: -1, dock: -1,
    } as Ride, {
        eye: [1, 1, 1], aim: [2, 1, 1], frame: { camera: { fov: 58 } },
    } as FerryFrame, skip);
    if (follow) tick('1.21');
    return { camera, view, tick, render, layer, drawImage, stop };
}

it.each([0, 1, 3.6, 6.98])('hands the glide back after input at %s seconds without losing the boy', at => {
    const { camera, view, layer } = setup(false);
    const frame = {
        eye: [1.7, 2.04, -0.4], aim: [5.2, 0.852, -0.4], frame: { camera: { fov: 55 } },
    } as FerryFrame;
    const ride = { time: at, reveal: -1, haven: -1, dock: -1 } as Ride;
    expect(view.update(0, ride, frame, false)).toBe('glide');
    for (let i = 1; i <= 25; i++) {
        // Move the live camera and player every step. Hold the stick past landing.
        ride.time += 1 / 60;
        frame.skip = true;
        frame.eye = [1.7 + i * 0.015, 2.04, -0.4];
        frame.aim = [5.2 + i * 0.015, 0.852, -0.4];
        const shot = view.update(1 / 60, ride, frame, false);
        for (const y of [0, 1.27]) {
            const p = new Vec3(frame.aim[0], y, -0.4).sub(camera.getPosition());
            const top = p.dot(camera.forward) * Math.tan(camera.camera.fov * Math.PI / 360);
            expect(Math.abs(p.dot(camera.up))).toBeLessThan(top);
            expect(Math.abs(p.dot(camera.right))).toBeLessThan(top * 16 / 9);
        }
        expect(layer.isConnected).toBe(false);
        if (i === 1) expect(shot).toBe('return');
        if (i >= 19) {
            expect(shot).toBe('follow');
            expect(camera.getPosition().distance(new Vec3(...frame.eye))).toBeLessThan(0.0001);
            expect(camera.camera.fov).toBe(55);
        }
    }
    view.restore();
});

it.each([
    ['point', { stagingCue: '1.23' }],
    ['loom', { stagingCue: '1.24' }],
    ['count', { reveal: 1 }],
    ['haven', { haven: 5, mill: -1 }],
    ['mill', { haven: 11, mill: 1, stagingCue: '1.37' }],
    ['bakery', { stagingCue: '1.40' }],
    ['dock', { dock: 4 }],
] as const)('steering interrupts %s, cancels a pending fade and keeps following on release', (name, fields) => {
    const { camera, view, render, layer } = setup();
    const ride = { time: 66, reveal: -1, haven: -1, dock: -1, ...fields } as Ride;
    const frame = { eye: [1, 2, 3], aim: [3, 1, 3], frame: { camera: { fov: 55 } } } as FerryFrame;
    expect(view.update(0.02, ride, frame, false)).toBe(name);
    render();
    expect(layer.isConnected).toBe(true);
    for (const held of [true, false]) {
        frame.skip = held;
        expect(view.update(0.02, ride, frame, false)).toBe('follow');
        render();
        expect(layer.isConnected).toBe(false);
        expect(camera.getPosition().toArray()).toEqual([1, 2, 3]);
    }
    view.restore();
});

it('holds only the outgoing pose for one render and fades it on game time', () => {
    const { camera, view, tick, render, layer, drawImage, stop } = setup();
    tick('1.23');
    expect(camera.camera.fov).toBe(58);
    expect(drawImage).not.toHaveBeenCalled();
    render();
    expect(layer.isConnected).toBe(true);
    expect(layer.style.opacity).toBe('1');
    tick('1.23', 0.16);
    expect(camera.camera.fov).toBe(46);
    render();
    render();
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(layer.style.opacity).toBe('0.5');
    tick('1.23', 0.16);
    expect(layer.isConnected).toBe(false);
    tick('1.24');
    render();
    expect(layer.isConnected).toBe(true);
    expect(tick('1.24', 0.04, true)).toBe('follow');
    expect(camera.camera.fov).toBe(58);
    expect(layer.isConnected).toBe(false);
    view.restore();
    expect(stop).toHaveBeenCalledOnce();
    expect(camera.camera).toEqual({ fov: 65, nearClip: 0.1 });
});

it('shows the current shot after a long step and cancels any pending capture on exit', () => {
    const { camera, view, tick, render, layer, drawImage, stop } = setup();
    tick('1.23', 1);
    render();
    expect(camera.camera.fov).toBe(46);
    expect(drawImage).not.toHaveBeenCalled();
    tick('1.24');
    view.restore();
    expect(stop).toHaveBeenCalledOnce();
    expect(layer.isConnected).toBe(false);
});
