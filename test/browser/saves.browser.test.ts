/**
 * Saves in the browser's own storage (IndexedDB "aetherwild"), in Chromium: the game carries on after the
 * page is opened again, with the place, a part's own state, the safe spot and the settings kept; a save
 * in an unreadable format is backed up before it restarts; and starting over as a new player (behind the
 * grown-up step, with real clicks) leaves a fresh save while the settings stay.
 */
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newSave, SAVE_VERSION } from '../../src/core/save.ts';
import { numberWord } from '../../src/core/words.ts';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage;
let page: Page;
const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
const ready = (): Promise<unknown> => page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });
const at = (place: string): Promise<unknown> => page.waitForFunction((p) => (window as unknown as { __game: { place(): string } }).__game.place() === p, place, { timeout: 10_000 });

/** The stored record itself, read straight from IndexedDB. */
const stored = (): Promise<unknown> => page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('aetherwild');
    req.onsuccess = () => {
        const get = req.result.transaction('saves', 'readonly').objectStore('saves').get('player');
        get.onsuccess = () => { resolve(get.result ?? null); req.result.close(); };
        get.onerror = () => reject(get.error);
    };
    req.onerror = () => reject(req.error);
}));
const store = (value: unknown): Promise<void> => page.evaluate((v) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('aetherwild');
    req.onsuccess = () => {
        const tx = req.result.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(v, 'player');
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
}), value);

beforeAll(async () => {
    site = await builtPage({ browser: 'chromium' });
    page = await site.open('');
}, 150_000);

afterAll(async () => {
    await site?.close();
});

describe('saves in Chromium', () => {
    it('keeps the save in IndexedDB and the settings on this computer, and carries on after the page opens again', async () => {
        expect(await g('(g) => g.save.kind')).toBe('indexeddb');
        await page.click('.aw-start-go');
        await at('shell-view');
        await page.evaluate(`(async () => {
            window.__game.safeSpot.mark({ place: 'shell-view', x: 2, y: 0, z: 3, yaw: 90 });
            await window.__game.save.write({ sections: { practice: { perched: [1, 2, 3, 4] } } });
            window.__game.settings.set({ music: 0.3, bigCaptions: true });
        })()`);
        const player = await g<string>('(g) => g.save.read().player');
        expect(await stored()).toMatchObject({ v: SAVE_VERSION, player, place: 'shell-view', sections: { practice: { perched: [1, 2, 3, 4] } }, safeSpot: { x: 2, z: 3 } });
        await page.reload({ waitUntil: 'load' });
        await ready();
        expect(await g('(g) => g.place()')).toBe('start');
        const save = await g<{ player: string; place: string; sections: unknown; safeSpot: unknown }>('(g) => g.save.read()');
        expect(save.player).toBe(player);
        expect(save.place).toBe('shell-view');
        expect(save.sections).toEqual({ practice: { perched: [1, 2, 3, 4] } });
        expect(save.safeSpot).toEqual({ place: 'shell-view', x: 2, y: 0, z: 3, yaw: 90 });
        expect(await g('(g) => g.settings.read()')).toMatchObject({ music: 0.3, bigCaptions: true });
        await page.click('.aw-start-go');
        await at('shell-view');
    });

    it('keeps the original unreadable envelope under a backup key and restarts with the child’s name and look', async () => {
        const original = { v: 99, player: 'child', name: 'name-3', look: 'look-2', place: 'somewhere', future: { wings: 2 } };
        await store(original);
        await page.reload({ waitUntil: 'load' });
        await ready();
        expect(await g('(g) => g.save.health()')).toMatchObject({ state: 'unreadable', kept: true });
        expect(await g('(g) => g.save.read()')).toMatchObject({ player: 'child', name: 'name-3', look: 'look-2', place: null, sections: {} });
        await page.click('.aw-start-go');
        await at('shell-view');
        await g('(g) => g.save.settled()');
        expect(await stored()).toMatchObject({ player: 'child', place: 'shell-view' });
        const backups = await page.evaluate(() => new Promise((resolve, reject) => {
            const open = indexedDB.open('aetherwild');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
                const tx = open.result.transaction('saves');
                const all = tx.objectStore('saves').getAll(IDBKeyRange.bound('backup/player/', 'backup/player/\uffff'));
                tx.oncomplete = () => { open.result.close(); resolve(all.result); };
                tx.onabort = () => reject(tx.error);
            };
        }));
        expect(backups).toEqual([original]);
    });

    it('starts over as a new player behind the grown-up step: a fresh save, the settings kept', async () => {
        await store({ ...newSave('someone'), look: 'look-2', name: 'name-1', docked: true, place: 'shell-view', safeSpot: null, ended: false, sections: { practice: { n: 7 } } });
        await page.reload({ waitUntil: 'load' });
        await ready();
        await page.click('.aw-start-go');
        await at('shell-view');
        await page.click('.aw-menu-button');
        await page.click('.aw-menu-grownups');
        await page.click('.aw-menu-grownups');
        const q = await g<{ question: { words: string } }>('(g) => g.grownUp.state()');
        let answer = 0;
        for (let n = 11; n <= 99; n++) if (numberWord(n) === q.question.words) answer = n;
        await page.click(`.aw-grownup-option[data-value="${answer}"]`);
        await page.click('.aw-grownup-new-player');
        expect(await g('(g) => g.grownUp.state().newPlayerArmed')).toBe(true);
        expect(await g('(g) => g.save.read().player')).toBe('someone');
        await page.click('.aw-grownup-new-player');
        await at('start');
        await g('(g) => g.save.settled()');
        const fresh = (await stored()) as { player: string; look: unknown; docked: boolean; place: unknown; sections: unknown };
        expect(fresh.player).not.toBe('someone');
        expect(fresh).toMatchObject({ look: null, docked: false, place: null, sections: {} });
        expect(await g('(g) => g.settings.read().music')).toBe(0.3);
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.outside).toEqual([]);
    });
});
