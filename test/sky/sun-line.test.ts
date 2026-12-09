// The sunset line (src/world/sky/sun-line.ts): put into the engine's own sun (PlayCanvas 2.24.0's chunk text) once,
// with or without the cloud shadows and in either order, and the same step on the CPU as in the shader, measured from
// the world's level or from the ground under each point.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHADERLANGUAGE_WGSL, ShaderChunks, type GraphicsDevice } from 'playcanvas';
import { installCloudShade } from '../../src/world/sky/cloud-shade.ts';
import { airAt, checkAir, DAWN_AIR, DAY_AIR, mixAir, NO_SUN_LINE, sunLineShare } from '../../src/world/sky/look.ts';
import { groundHalfFloats, installSunLine, SunLine, SUN_LINE_WGSL } from '../../src/world/sky/sun-line.ts';

const CHUNKS = path.resolve('node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/wgsl/chunks/lit/frag/lighting');
const engineChunk = async (file: string): Promise<string> => ((await import(pathToFileURL(path.join(CHUNKS, file)).href)) as { default: string }).default;

/** A device with only what the installs touch: a scope, and the registry's cache hook (no graphics chip here). */
function stubDevice(): GraphicsDevice {
    const store = new Map<string, { value: unknown; setValue(v: unknown): void }>();
    const scope = {
        resolve(name: string) {
            let v = store.get(name);
            if (!v) {
                v = { value: undefined, setValue(x: unknown) { this.value = x; } };
                store.set(name, v);
            }
            return v;
        }
    };
    // stand in for the cloud shadows' and the sunset line's blank map textures, which need a graphics chip to make
    scope.resolve('aw_cshadeMap').setValue({});
    scope.resolve('aw_sunGroundMap').setValue({});
    return { on() { /* the registry's cache hooks */ }, scope } as unknown as GraphicsDevice;
}

async function deviceWithEngineChunks(): Promise<GraphicsDevice> {
    const device = stubDevice();
    const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
    wgsl.set('lightingPS', await engineChunk('lighting.js'));
    wgsl.set('lightFunctionLightPS', await engineChunk('lightFunctionLight.js'));
    return device;
}

const sunLines = (device: GraphicsDevice): string[] =>
    (ShaderChunks.get(device, SHADERLANGUAGE_WGSL).get('lightFunctionLightPS') ?? '').split('\n').filter((l: string) => /^\s*dAtten = /.test(l) && /aw(SunLine|CloudShade)/.test(l)).map((l: string) => l.trim());

describe('the sunset line in the engine\'s sun', () => {
    it('starts the sun\'s attenuation at the line, once, before anything else dims it', async () => {
        const device = await deviceWithEngineChunks();
        installSunLine(device);
        installSunLine(device);
        expect(sunLines(device)).toEqual(['dAtten = awSunLine(vPositionW);']);
        const lighting = ShaderChunks.get(device, SHADERLANGUAGE_WGSL).get('lightingPS') ?? '';
        expect(lighting.match(/#include "awSunLinePS"/g)?.length).toBe(1);
        expect(lighting.indexOf('#include "awSunLinePS"')).toBeLessThan(lighting.indexOf('#ifdef LIGHT_COUNT > 0'));
        expect(device.scope.resolve('aw_sunLine').value).toEqual(new Float32Array([NO_SUN_LINE[0], NO_SUN_LINE[1], 0, 0]));
        // no ground until the world gives one: a blank map over a 1 m square at the origin
        expect(device.scope.resolve('aw_sunGround').value).toEqual(new Float32Array([0, 0, 1, 1]));
    });

    it('writes how much the line follows the ground, between none and all of it', async () => {
        const device = await deviceWithEngineChunks();
        const line = new SunLine(device);
        line.write(6, 1.5, 1);
        expect(device.scope.resolve('aw_sunLine').value).toEqual(new Float32Array([6, 1.5, 1, 0]));
        line.write(6, 1.5, 3);
        expect((device.scope.resolve('aw_sunLine').value as Float32Array)[2]).toBe(1);
        line.write(6, 1.5, -1);
        expect((device.scope.resolve('aw_sunLine').value as Float32Array)[2]).toBe(0);
        line.write(6, 1.5);
        expect((device.scope.resolve('aw_sunLine').value as Float32Array)[2]).toBe(0);
        line.clear();
        expect(device.scope.resolve('aw_sunLine').value).toEqual(new Float32Array([NO_SUN_LINE[0], NO_SUN_LINE[1], 0, 0]));
    });

    it('multiplies with the cloud shadows, whichever goes in first', async () => {
        const a = await deviceWithEngineChunks();
        installCloudShade(a);
        installSunLine(a);
        installCloudShade(a);
        expect(sunLines(a)).toEqual(['dAtten = awSunLine(vPositionW) * awCloudShade(vPositionW);']);
        const b = await deviceWithEngineChunks();
        installSunLine(b);
        installCloudShade(b);
        installSunLine(b);
        expect(sunLines(b)).toEqual(['dAtten = awSunLine(vPositionW) * awCloudShade(vPositionW);']);
        for (const d of [a, b]) {
            const lighting = ShaderChunks.get(d, SHADERLANGUAGE_WGSL).get('lightingPS') ?? '';
            expect(lighting.match(/#include "awSunLinePS"/g)?.length).toBe(1);
            expect(lighting.match(/#include "awCloudShadePS"/g)?.length).toBe(1);
        }
    });

    it('stops with a plain message if the engine\'s sun has changed', async () => {
        const device = stubDevice();
        const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
        wgsl.set('lightingPS', '#ifdef LIGHT_COUNT > 0\n#endif');
        wgsl.set('lightFunctionLightPS', 'dAtten = 0.5;');
        expect(() => installSunLine(device)).toThrow(/sunset line: the engine's lightFunctionLightPS has changed/);
    });
});

describe('the line\'s step', () => {
    it('is the shader\'s smoothstep, the same on the CPU', () => {
        expect(SUN_LINE_WGSL).toContain('let h = p.y - uniform.aw_sunLine.z * awSunGround(p);');
        expect(SUN_LINE_WGSL).toContain('smoothstep(uniform.aw_sunLine.x - uniform.aw_sunLine.y, uniform.aw_sunLine.x + uniform.aw_sunLine.y, h)');
        // a level line by default, as before the ground came in
        expect(sunLineShare(5, 2, 4, 12)).toBeCloseTo(0.15625, 12);
        expect(sunLineShare(5, 2, 2.9)).toBe(0);
        expect(sunLineShare(5, 2, 7.1)).toBe(1);
        expect(sunLineShare(5, 2, 5)).toBeCloseTo(0.5, 12);
        expect(sunLineShare(5, 2, 4)).toBeCloseTo(0.15625, 12);
        // it only grows with height
        let last = 0;
        for (let y = 0; y <= 10; y += 0.01) {
            const s = sunLineShare(5, 2, y);
            expect(s).toBeGreaterThanOrEqual(last);
            last = s;
        }
    });

    it('measures from the ground under the point as much as the time says', () => {
        // all of the ground: 4 m above ground 12 m up the hill is lit as 4 m above the town
        expect(sunLineShare(5, 2, 16, 12, 1)).toBeCloseTo(sunLineShare(5, 2, 4), 12);
        // none of it: the world's level
        expect(sunLineShare(5, 2, 16, 12, 0)).toBe(1);
        // half of it
        expect(sunLineShare(5, 2, 10, 12, 0.5)).toBeCloseTo(sunLineShare(5, 2, 4), 12);
        // the hill's own grass in shade, the windmill's sails above it in the light, as the roofs in the town
        expect(sunLineShare(6, 1.5, 12, 12, 1)).toBe(0);
        expect(sunLineShare(6, 1.5, 12 + 14, 12, 1)).toBe(1);
        expect(sunLineShare(6, 1.5, 9, 0, 1)).toBe(1);
        // over one ground, it only grows with height
        let last = 0;
        for (let y = 0; y <= 30; y += 0.01) {
            const s = sunLineShare(6, 1.5, y, 12, 1);
            expect(s).toBeGreaterThanOrEqual(last);
            last = s;
        }
    });

    it('takes the ground as half floats, off the island as 0, and refuses a map of the wrong size', () => {
        // 12 m is 0x4A00 and -3 m 0xC200 as half floats
        expect([...groundHalfFloats([0, Number.NaN, 12, -3], 2, 2)]).toEqual([0, 0, 0x4a00, 0xc200]);
        expect([...groundHalfFloats(new Float32Array([Number.POSITIVE_INFINITY]), 1, 1)]).toEqual([0]);
        expect(() => groundHalfFloats([0, 1, 2], 2, 2)).toThrow(/a ground map of 2 by 2 needs 4 heights, not 3/);
        expect(() => groundHalfFloats([], 0, 0)).toThrow(/sunset line/);
    });

    it('leaves everything in full sun when no time sets a line (the lowest sunlit surface is far island 4\'s foot, 155 m down)', () => {
        for (let y = -400; y <= 400; y += 1) expect(sunLineShare(NO_SUN_LINE[0], NO_SUN_LINE[1], y)).toBe(1);
    });
});

describe('how much the line follows the ground, on the day line', () => {
    it('is none (a level line) where a look sets none, as at the passed dawn and midday', () => {
        expect(DAWN_AIR.sunLineGround).toBeUndefined();
        expect(DAY_AIR.sunLineGround).toBeUndefined();
        for (let i = 0; i <= 40; i++) expect(airAt(i / 40).sunLineGround).toBe(0);
    });

    it('glides from one look\'s share to the next', () => {
        const ground = { ...DAY_AIR, sunLineGround: 1 };
        expect(mixAir(DAY_AIR, ground, 0).sunLineGround).toBe(0);
        expect(mixAir(DAY_AIR, ground, 1).sunLineGround).toBe(1);
        expect(mixAir(DAY_AIR, ground, 0.25).sunLineGround).toBeCloseTo(0.25, 12);
        expect(mixAir(ground, DAY_AIR, 0.25).sunLineGround).toBeCloseTo(0.75, 12);
    });

    it('is a fault outside none to all of the ground', () => {
        const day = airAt(1);
        for (const g of [-0.01, 1.01, 2, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(checkAir({ ...day, sunLineGround: g }).some((f) => f.includes('follow between none and all of the ground')), String(g)).toBe(true);
        }
        for (const g of [0, 0.5, 1]) expect(checkAir({ ...day, sunLineGround: g }), String(g)).toEqual([]);
    });
});
