import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Gearling, type Rig } from '../../../src/actors/gearlings/gearling.js';
import { animate, motion } from '../../../src/actors/gearlings/motion.ts';
import { FOLLOWERS } from '../../../src/companions/footprints.mjs';
import { morningCompanionSettings } from '../../../src/game/morning/companion-settings.ts';

const still = { clip: 'idle', yaw: 179, wheelSpeed: 0, carried: false, teleported: false };
const dt = 1 / 60;

it('keeps the count switch and takes a prefix of the passed list before using stand-ins', () => {
    expect(FOLLOWERS.map(f => f.slug)).toEqual(['digger', 'grabber', 'tractor', 'paddleboat', 'flyer', 'rover']);
    for (const n of [1, 3, 4, 10]) expect(morningCompanionSettings('?gearlings=' + n).gearlingCount).toBe(n);
    expect(morningCompanionSettings('').gearlingCount).toBe(1);
    expect(morningCompanionSettings('?gearlings=6').gearlingCount).toBe(1);
});

describe.each(FOLLOWERS)('$slug clips', ({ slug }) => {
    const rig: Rig = JSON.parse(readFileSync(resolve('library', 'aw-gearling-' + slug, 'rig-map.json'), 'utf8'));

    it('uses local travel and signed turns across the yaw wrap, including the rover’s negative right rate', () => {
        const drive = { ...still, wheelSpeed: rig.clips.drive.ground_speed_mps! * 2 };
        const turn = { ...drive, yaw: -179 };
        expect(motion(rig, still, still, dt)).toEqual({ name: 'idle', speed: 1 });
        expect(motion(rig, drive, still, dt)).toEqual({ name: 'drive', speed: 2 });
        expect(motion(rig, turn, drive, dt).name).toBe('turn.left');
        expect(motion(rig, drive, turn, dt).name).toBe('turn.right');
        expect(motion(rig, drive, turn, dt).speed).toBeGreaterThan(0);
        expect(motion(rig, { ...turn, teleported: true }, still, dt).name).toBe('idle');
        expect(motion(rig, { ...drive, carried: true }, still, dt).name).toBe('fold');
        const release = motion(rig, { ...still, clip: 'unfold' }, still, dt);
        expect(release.name).toBe('unfold');
        expect(release.speed * 0.3).toBeCloseTo(rig.clips.unfold.length);
    });

    it('changes speed without restarting a clip, holds on pause and clears the layers on reset', () => {
        // Use the kit's real layer clock. No graphics device is needed for clip timing.
        const player = Object.assign(Object.create(Gearling.prototype), {
            rig, tracks: new Map(Object.entries(rig.clips).map(([name, clip]) => [name, { duration: clip.length }])),
        });
        const tick = animate(player);
        const drive = { ...still, wheelSpeed: rig.clips.drive.ground_speed_mps! };
        tick(still, undefined, 0, 0);
        tick(drive, still, dt, dt);
        tick({ ...drive, wheelSpeed: 2 * drive.wheelSpeed }, drive, 2 * dt, dt);
        const layers = player.layersAt(2 * dt);
        expect(layers.map((l: { name: string }) => l.name)).toEqual(['idle', 'drive']);
        expect(layers[1].t).toBeCloseTo(3 * dt);
        tick(still, drive, 2 * dt, 0);
        expect(player.layersAt(2 * dt)).toEqual(layers);
        tick(still, undefined, 0, 0);
        expect(player.layersAt(0)).toMatchObject([{ name: 'idle', t: 0, weight: 1 }]);
    });
});
