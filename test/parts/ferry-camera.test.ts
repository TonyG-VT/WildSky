import { GraphNode, type Entity } from 'playcanvas';
import { afterEach, expect, it, vi } from 'vitest';
import { rideCamera } from '../../src/parts/ferry/camera.ts';
import type { Shell } from '../../src/game/shell.ts';
import type { Ride } from '../../src/parts/ferry/story.ts';
import type { FerryFrame } from '../../src/parts/ferry/walk.ts';

afterEach(() => vi.unstubAllGlobals());

function setup() {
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
    tick('1.21');
    return { camera, view, tick, render, layer, drawImage, stop };
}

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
