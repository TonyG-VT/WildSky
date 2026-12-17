/**
 * The sky in the built game (?place=sky-view): it draws with WebGPU, each of its controls changes what is on
 * screen (the time of day, each thread's slack, the far islands' veil, the docking), it comes back after a lost
 * graphics device with the sky still drawn, it goes away when play leaves the place, it asks nothing of any other
 * site, and WebKit (Safari's engine) draws it too. Pictures are measured in Node (test/browser/png.ts).
 */
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { displayToScene, sceneToDisplay } from '../../src/world/sky/look.ts';
import { builtPage, game, type BuiltPage } from './built-page.ts';
import { changedShare, meanGray, readPng, type Picture } from './png.ts';

let site: BuiltPage;
let page: Page;
const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
const W = 960, H = 540;

// Approved threads set 3 (1a7ad1a1). sky.ts replaces the model's palette.ts
// light with its own dawn and look.ts DAY_AIR. Pin all three gradient stops,
// in the same order air.ts sends them to the graphics device.
const stops = ['aw_airHorizon', 'aw_airUpper', 'aw_airZenith'];
const dawnSky = ['#a6b7db', '#729fd9', '#6490cc'];
const daySky = ['#97c8f8', '#81befd', '#5799ec'];
const sceneColours = (colours: string[]) => colours.map(hex => displayToScene(hex).map(Math.fround));
const drawnColours = () => page.evaluate(names => {
    const { graphicsDevice } = (window as unknown as { __app: import('playcanvas').AppBase }).__app;
    return names.map(name => Array.from((graphicsDevice.scope.resolve(name).getValue() as Float32Array).slice(0, 3)));
}, stops);

function upperBlue(colours: string[]): number {
    // look.ts limits bright channels before conversion to scene light.
    const [red, , blue] = sceneToDisplay(displayToScene(colours[1]!));
    return (blue - red) * 255;
}

/** A picture of this moment: the clock stepped a little so it has drawn, then the screen. */
async function picture(p: Page = page): Promise<Picture> {
    await game(p, '(g) => { g.advance(100); return g.waitFrames(3); }');
    return readPng(await p.screenshot({ type: 'png' }));
}

/** How much bluer than red a box is, on average (0 to 255 levels). */
function blueness(p: Picture, box: { x: number; y: number; w: number; h: number }): number {
    let sum = 0, n = 0;
    for (let y = box.y; y < box.y + box.h; y++) {
        for (let x = box.x; x < box.x + box.w; x++) {
            const i = (y * p.width + x) * 4;
            sum += p.rgba[i + 2]! - p.rgba[i]!;
            n++;
        }
    }
    return sum / Math.max(1, n);
}

/** A picture halfway between two others, channel by channel (the picture-level negative control). */
function halfway(a: Picture, b: Picture): Picture {
    return { ...a, rgba: a.rgba.map((v, i) => Math.round((v + b.rgba[i]!) / 2)) };
}

const settle = (p: Page): Promise<unknown> => p.waitForFunction(() => !document.getElementById('aw-loading') && !document.querySelector('.aw-cover'), undefined, { timeout: 30_000 });

beforeAll(async () => {
    site = await builtPage({ browser: 'chromium', viewport: { width: W, height: H } });
    const init = "globalThis[Symbol.for('playcanvas.inspector')] = { register(app) { window.__app = app; } };";
    page = await site.open('?place=sky-view&still=1&save=memory', { init });
    await settle(page);
}, 150_000);

afterAll(async () => {
    await site?.close();
});

describe('the sky in Chromium', () => {
    it('draws with WebGPU, shows in its place, with no errors and nothing asked of another site', async () => {
        const device = await g<{ type: string; isWebGPU: boolean }>('(g) => g.device()');
        expect(device.isWebGPU, `drew with ${device.type}, not WebGPU`).toBe(true);
        expect(await g('(g) => g.place()')).toBe('sky-view');
        const state = await g<{ shown: boolean; builtIslands: boolean; threads: number; islands: number }>('(g) => g.sky.state()');
        expect(state.shown).toBe(true);
        expect(state.builtIslands).toBe(true);
        expect(state.threads).toBeGreaterThan(0);
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
    });

    it('the time of day: dawn and day look different, and day is a deeper blue overhead', async () => {
        await g(`(g) => { g.sky.view.shot('roost'); g.sky.setTimeOfDay(0); }`);
        const dawn = await picture();
        expect(await drawnColours()).toEqual(sceneColours(dawnSky));
        // Negative control. Keep the game at day but replace its sky colours
        // after the game's prerender handler, before the GPU draws each frame.
        const plant = process.env['WILDSKY_PLANT_DAWN'] === '1' && await page.evaluateHandle(names => {
            const app = (window as unknown as { __app: import('playcanvas').AppBase }).__app;
            const ids = names.map(name => app.graphicsDevice.scope.resolve(name));
            const saved = ids.map(id => new Float32Array(id.getValue()));
            return app.on('prerender', () => ids.forEach((id, i) => id.setValue(saved[i]!)));
        }, stops);
        try {
            await g('(g) => g.sky.setTimeOfDay(1)');
            const day = await picture();
            expect(await drawnColours(), 'day sky gradient').toEqual(sceneColours(daySky));
            // The roost shot faces the horizon (view.ts, 50° field of view).
            // Its top quarter crosses the upper stop, well below the zenith.
            const top = { x: 0, y: 0, w: W, h: Math.round(H / 4) };
            // The bar comes from the passed colours' own source, never from a measurement of the build (the Game
            // Director, 17 Dec 2026, about 4:33 AM). The upper stop is #729fd9 at dawn (sky.ts:177) and #81befd at
            // day (look.ts:275, DAY_AIR), both at 1a7ad1a1, the owner-passed threads set 3. look.ts limits bright
            // channels before conversion to scene light: displayToScene (look.ts:63) holds every channel under
            // DISPLAY_MOST = 0.94 (look.ts:92), so day's blue of 253 shows as about 240. Blue less red overhead is
            // then 110.70 levels at day and 103.00 at dawn, so the drawn day must be more than 7.70 levels bluer.
            const contrast = upperBlue(daySky) - upperBlue(dawnSky);
            // Picture-level negative control (the Director): the gradient stays exactly right, but the drawn
            // overhead difference is halved toward dawn (about 6.7 levels against the 7.70 bar). It must fail here.
            const drawn = process.env['WILDSKY_PLANT_HALF'] === '1' ? halfway(day, dawn) : day;
            expect(blueness(drawn, top) - blueness(dawn, top), 'day bluer overhead than dawn').toBeGreaterThan(contrast);
            expect(changedShare(dawn, day)).toBeGreaterThan(0.3);
        } finally {
            if (plant) {
                await plant.evaluate(handle => { handle.off(); });
                await plant.dispose();
            }
        }
    });

    it('the story\'s time of day: dawn and midday by name, the light gliding on the game clock, the story selecting blue hour', async () => {
        await g(`(g) => { g.sky.view.shot('roost'); g.sky.setTime('dawn'); }`);
        const dawn = await picture();
        expect(await g('(g) => g.sky.time().name')).toBe('dawn');
        await g(`(g) => g.sky.glideTime('midday', 4)`);
        await g('(g) => { g.advance(2000); return g.waitFrames(2); }');
        const half = await g<{ position: number; gliding: boolean }>('(g) => g.sky.time()');
        expect(half.gliding).toBe(true);
        expect(half.position).toBeGreaterThan(0.2);
        expect(half.position).toBeLessThan(0.8);
        await g('(g) => { g.advance(3000); return g.waitFrames(2); }');
        expect(await g('(g) => g.sky.time()')).toMatchObject({ position: 1, name: 'midday', gliding: false });
        expect(await g('(g) => g.sky.state().timeOfDay')).toBe(1);
        const midday = await picture();
        expect(changedShare(dawn, midday)).toBeGreaterThan(0.3);
        for (const name of ['afternoon', 'golden-hour', 'dusk']) {
            await g(`(g) => g.sky.setTime('${name}')`);
            expect(await g('(g) => g.sky.time().name')).toBe(name);
        }
        expect(changedShare(midday, await picture())).toBeGreaterThan(0.3);
        expect(await g('(g) => g.errors')).toEqual([]);
    });

    it('the drifting cloud shadows: in every lit shader, by day only, off when asked, held still for a check', async () => {
        await g(`(g) => { g.sky.view.shot('roost'); g.sky.setTime('midday'); g.advance(100); return g.waitFrames(2); }`);
        const day = await g<{ installed: boolean; strength: number; map: { size: number; cover: number } }>('(g) => g.sky.cloudShadows()');
        expect(day.installed).toBe(true);
        expect(day.strength).toBeGreaterThan(0.3);
        expect(day.map.cover).toBeGreaterThan(0.2);
        await g(`(g) => { g.sky.setTime('dawn'); g.advance(100); return g.waitFrames(2); }`);
        expect(await g('(g) => g.sky.cloudShadows().strength')).toBe(0);
        await g(`(g) => { g.sky.setTime('midday'); g.sky.setCloudShadows(false); g.advance(100); return g.waitFrames(2); }`);
        expect(await g('(g) => g.sky.cloudShadows().strength')).toBe(0);
        await g(`(g) => { g.sky.setCloudShadows(true); g.sky.holdCloudShadows(100, 200); g.advance(100); return g.waitFrames(2); }`);
        expect(await g('(g) => g.sky.cloudShadows()')).toMatchObject({ on: true, held: true, drift: [100, 200] });
        await g(`(g) => { g.sky.holdCloudShadows(null); g.advance(100); return g.waitFrames(2); }`);
        expect(await g('(g) => g.sky.cloudShadows().held')).toBe(false);
        expect(await g('(g) => g.errors')).toEqual([]);
    });

    it('dawn turns to day as the ferry docks: setting off at dawn, tied up at day, between on the way', async () => {
        await g('(g) => g.sky.view.at(0)');
        expect(await g('(g) => g.sky.state().timeOfDay')).toBe(0);
        await g('(g) => g.sky.view.at(0.6)');
        const mid = await g<number>('(g) => g.sky.state().timeOfDay');
        expect(mid).toBeGreaterThan(0);
        expect(mid).toBeLessThan(1);
        await g('(g) => g.sky.view.at(1)');
        expect(await g('(g) => g.sky.state().timeOfDay')).toBe(1);
    });

    it('each thread\'s slack changes the threads on screen (taut and lit, or slack and dark)', async () => {
        await g(`(g) => { g.sky.view.shot('threads'); g.sky.setTimeOfDay(1); for (const id of g.sky.threads()) g.sky.setSlack(id, 0); }`);
        const taut = await picture();
        await g('(g) => { for (const id of g.sky.threads()) g.sky.setSlack(id, 1); }');
        const slack = await picture();
        expect(changedShare(taut, slack)).toBeGreaterThan(0.002);
        expect(await g('(g) => Object.values(g.sky.state().slack).every((v) => v === 1)')).toBe(true);
    });

    it('the far islands\' veil hides them in cloud', async () => {
        await g(`(g) => { g.sky.view.shot('far-islands'); g.sky.setTimeOfDay(1); g.sky.setVeil(0); }`);
        const clear = await picture();
        await g('(g) => g.sky.setVeil(1)');
        const veiled = await picture();
        expect(changedShare(clear, veiled)).toBeGreaterThan(0.001);
    });

    it('comes back after a lost graphics device, the sky drawn again as it was', async () => {
        await g(`(g) => { g.sky.view.shot('roost'); g.sky.setTimeOfDay(1); g.sky.setVeil(0.5); }`);
        const before = await picture();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
        await page.waitForFunction(() => {
            const d = (window as unknown as { __game: { device(): { restored: number; down: boolean } } }).__game.device();
            return d.restored >= 1 && !d.down;
        }, undefined, { timeout: 30_000, polling: 100 });
        // the game's recovery builds the shaders again behind a cover, then lifts it (engine proof 4): the picture is back then
        await settle(page);
        const after = await picture();
        const top = { x: 0, y: 0, w: W, h: Math.round(H / 2) };
        expect(meanGray(after, top)).toBeGreaterThan(60);
        expect(Math.abs(meanGray(after) - meanGray(before))).toBeLessThan(4);
        expect(await g('(g) => g.errors')).toEqual([]);
    });

    it('takes a lesson\'s cloud sea in place of its own (the drop-in), with no errors', async () => {
        await g(`(g) => { g.sky.view.at(0.2); }`);
        const own = await picture();
        await g('(g) => g.sky.dropInTile(120)');
        const tiled = await picture();
        expect(changedShare(own, tiled)).toBeGreaterThan(0.05);
        expect(await g('(g) => g.errors')).toEqual([]);
    });

    it('hides at the title and lights Haven in the chooser', async () => {
        await g(`(g) => g.go('start')`);
        expect(await g('(g) => g.sky.state().shown')).toBe(false);
        await g(`(g) => g.go('shell-view')`);
        expect(await g('(g) => g.sky.state().shown')).toBe(true);
        expect(await g('(g) => g.sky.time().name')).toBe('midday');
        expect(await g('(g) => g.morning.read()')).toBeNull();
        const ground = await page.evaluate(() => {
            const { root } = (window as unknown as { __app: import('playcanvas').AppBase }).__app;
            const ground = root.findByName('island.ground') as import('playcanvas').Entity;
            const m = ground.render!.meshInstances[0]!.material as import('playcanvas').StandardMaterial;
            return { paint: !!m.diffuseMap, vertexTint: m.diffuseVertexColor, grass: !!root.findByName('aw-grass') };
        });
        expect(ground).toEqual({ paint: true, vertexTint: false, grass: true });
        expect(await page.locator('.aw-visits button:visible').count()).toBe(2);
        await g(`(g) => g.go('sky-view')`);
        expect(await g('(g) => g.sky.state().shown')).toBe(true);
    });
});

describe('the sky in WebKit', () => {
    it('draws with WebGPU, the sky on screen, with no errors', async () => {
        const wk = await builtPage({ browser: 'webkit', viewport: { width: W, height: H } });
        try {
            const p = await wk.open('?place=sky-view&still=1&save=memory');
            await settle(p);
            const device = await game<{ type: string; isWebGPU: boolean }>(p, '(g) => g.device()');
            expect(device.isWebGPU, `WebKit drew with ${device.type}, not WebGPU`).toBe(true);
            await game(p, `(g) => { g.sky.view.shot('roost'); g.sky.setTimeOfDay(1); }`);
            const pic = await picture(p);
            expect(meanGray(pic, { x: 0, y: 0, w: W, h: Math.round(H / 2) })).toBeGreaterThan(60);
            // the cloud shadows are in WebKit's shaders too (its WGSL compiler is the stricter one)
            expect(await game(p, '(g) => g.sky.cloudShadows().installed')).toBe(true);
            expect(await game(p, '(g) => g.errors')).toEqual([]);
            expect(wk.outside).toEqual([]);
        } finally {
            await wk.close();
        }
    });
});
