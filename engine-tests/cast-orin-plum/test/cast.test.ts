import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { evaluateRhubarbAt, type RhubarbFile, type RigMap } from '../page/face-driver';

const ROOT = path.resolve(__dirname, '../../..');
const CAST_DIR = path.join(ROOT, 'art/3d/cast');
const LINES_DIR = path.join(__dirname, '../lines');

describe('cast-orin-plum assets and rig-map contract', () => {
    const specs = [
        { id: 'orin', expectedH: 1.70 },
        { id: 'plum', expectedH: 1.56 },
    ];

    for (const { id, expectedH } of specs) {
        it(`${id}: exports game-ready GLB, rig-map 1, size.json, and README`, () => {
            const dir = path.join(CAST_DIR, id);
            expect(fs.existsSync(path.join(dir, `${id}.glb`))).toBe(true);
            expect(fs.existsSync(path.join(dir, 'rig-map.json'))).toBe(true);
            expect(fs.existsSync(path.join(dir, `${id}.size.json`))).toBe(true);
            expect(fs.existsSync(path.join(dir, 'README.md'))).toBe(true);

            const rm = JSON.parse(fs.readFileSync(path.join(dir, 'rig-map.json'), 'utf8')) as RigMap & Record<string, unknown>;
            expect(rm.format).toBe('rig-map 1');
            expect(rm['forward']).toBe('+Z');
            expect(rm['up']).toBe('+Y');
            expect(rm['left']).toBe('+X');
            expect(rm.height_m).toBeCloseTo(expectedH, 2);

            // All 5 required moves present with positive durations and walk travel_speed_mps
            for (const clip of ['idle', 'talk', 'gesture', 'point', 'walk']) {
                expect(rm.clips[clip]).toBeDefined();
                expect(rm.clips[clip].fps).toBe(30);
                expect(rm.clips[clip].duration_s).toBeGreaterThan(0.5);
            }
            expect(rm.clips['walk'].travel_speed_mps).toBeGreaterThan(0.4);

            // Real 3D eyes, blinking lids (with half_way), jaw, tongue, 34 body morph targets, Rhubarb A-H & X
            expect(rm.face.eyes.joints).toEqual({ l: 'L_Eye', r: 'R_Eye' });
            expect(rm.face.lids.blink).toEqual(['blink.L', 'blink.R']);
            expect(rm.face.lids.half_way).toEqual(['blink_mid.L', 'blink_mid.R']);
            expect(rm.face.jaw.joint).toBe('Jaw');
            expect(rm.face.meshes[`${id}_body`].morph_targets.length).toBe(34);
            expect(rm.face.meshes[`${id}_mouth`].morph_targets).toEqual(['tongueUp', 'tongueOut']);
            for (const k of ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
                expect(rm.face.mouth_shapes[rm.face.rhubarb[k]]).toBeDefined();
            }

            const sz = JSON.parse(fs.readFileSync(path.join(dir, `${id}.size.json`), 'utf8')) as { height_m: number; min_gltf: number[] };
            expect(sz.height_m).toBeCloseTo(expectedH, 2);
            expect(Math.abs(sz.min_gltf[1])).toBeLessThan(0.005);
        });
    }

    it('voice-1 Rhubarb cues exist and follow drop-in-spec rule 46 (pre-close A, ease open)', () => {
        for (const lid of ['orin-a', 'orin-b', 'orin-c', 'plum-a', 'plum-b', 'plum-c']) {
            const p = path.join(LINES_DIR, `${lid}.cues.json`);
            expect(fs.existsSync(p)).toBe(true);
            const data = JSON.parse(fs.readFileSync(p, 'utf8')) as RhubarbFile;
            expect(data.metadata.duration).toBeGreaterThan(1.0);
            expect(data.mouthCues.length).toBeGreaterThan(5);
        }

        // Verify rule 46: A cue claims the frame before its own, and open shapes ease in over 1 frame
        const synth = [
            { start: 0.0, end: 0.2, value: 'X' },
            { start: 0.2, end: 0.4, value: 'D' },
            { start: 0.4, end: 0.5, value: 'A' },
        ];
        // Frame 6 (0.2s) is first frame of open D -> eased blend of X & D
        const atD0 = evaluateRhubarbAt(synth, 6 / 30, 30);
        expect(atD0.length).toBe(2);
        expect(atD0[1].shape).toBe('shape_D');
        // Frame 11 (1 frame BEFORE A at frame 12!) -> claimed by A fully shut!
        const beforeA = evaluateRhubarbAt(synth, 11 / 30, 30);
        expect(beforeA).toEqual([{ shape: 'shape_A', weight: 1.0 }]);
    });
});
