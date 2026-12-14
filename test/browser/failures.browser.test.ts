/**
 * What goes wrong around saves and places, in Chromium from the built page (the outside review of
 * 2026-12-06): two windows sharing one save, a stored save whose first read fails, a newer copy of the
 * game writing the save while this one plays (and changing the database's layout), a write that fails,
 * and a place that fails to open once. A save is never written over by a stale or failed copy, the
 * family is told, and the child is always left on a screen that works. Each check has its own browser
 * context, so its own IndexedDB.
 */
import type { Page } from 'playwright';
import { PLAYER_DATABASE_VERSION } from '../../src/game/save.ts';
import { SAVE_VERSION } from '../../src/core/save.ts';
import { afterEach, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage | null = null;
afterEach(async () => {
    await site?.close();
    site = null;
});

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });
const at = (page: Page, place: string): Promise<unknown> => page.waitForFunction((p) => (window as unknown as { __game: { place(): string } }).__game.place() === p, place, { timeout: 10_000 });

/** The stored record itself, read straight from IndexedDB. */
const stored = (page: Page): Promise<Record<string, unknown> | null> => page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('aetherwild');
    req.onsuccess = () => {
        const get = req.result.transaction('saves', 'readonly').objectStore('saves').get('player');
        get.onsuccess = () => { resolve(get.result ?? null); req.result.close(); };
        get.onerror = () => reject(get.error);
    };
    req.onerror = () => reject(req.error);
}));
/** Puts a record straight into IndexedDB, as another copy of the game would. */
const put = (page: Page, value: unknown): Promise<void> => page.evaluate((v) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('aetherwild');
    req.onupgradeneeded = () => { req.result.createObjectStore('saves'); };
    req.onsuccess = () => {
        const tx = req.result.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(v, 'player');
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
}), value);

/** An opaque practice checkpoint at five. The real roost owns a separate, validated format. */
const FIVE = { v: SAVE_VERSION, rev: 3, player: 'child-1', look: 'look-2', name: 'name-1', docked: true, place: 'shell-view', safeSpot: null, ended: false, sections: { practice: { perched: 5 } } };

/** Open the standalone visit chooser on a stored save, independently of story checkpoints. */
async function openOn(record: unknown, init?: string): Promise<Page> {
    site = await builtPage({ browser: 'chromium' });
    const seed = await site.open('', { waitReady: true });
    await put(seed, record);
    await seed.close();
    const page = await site.open('?visits=1', init ? { init } : {});
    await ready(page);
    return page;
}

describe('saves that must not be written over', () => {
    it('two windows: the one that saved last wins, the other stops, says why, and Try again carries on from that save', async () => {
        const a = await openOn(FIVE);
        const b = await site!.open('?visits=1');
        await ready(b);
        expect(await game(a, '(g) => g.save.read().sections')).toEqual({ practice: { perched: 5 } });
        expect(await game(b, '(g) => g.save.read().sections')).toEqual({ practice: { perched: 5 } });
        await game(a, '(g) => g.save.write({ sections: { practice: { perched: 7 } } })');
        await b.click('.aw-start-go');
        await at(b, 'shell-view');
        // the second window still has five: its place change would have written all of it back
        const refused = await game<string>(b, "(g) => g.save.write({ place: 'somewhere-else' }).then(() => 'stored', (e) => e.message)");
        expect(refused).toMatch(/another window/);
        expect(await stored(a)).toMatchObject({ player: 'child-1', place: 'shell-view', sections: { practice: { perched: 7 } } });
        await b.waitForSelector('.aw-problem[data-kind="elsewhere"]', { state: 'visible', timeout: 10_000 });
        expect(await b.textContent('.aw-problem-words')).toMatch(/open in another window/);
        expect(await game(b, '(g) => g.paused()')).toBe(true);
        expect(await game(b, '(g) => g.save.health().state')).toBe('other-window');
        for (const key of ['Escape', 'Tab', 'Shift+Tab', 'Control+Alt+KeyN', 'Control+Alt+KeyG']) {
            await b.keyboard.press(key);
            expect(await b.evaluate(() => document.activeElement?.className)).toBe('aw-problem-again');
            expect(await game(b, '(g) => g.menu.state().open')).toBe(false);
        }
        // Recovery strips fresh but keeps the requested game mode and seed.
        await b.evaluate(() => history.replaceState(null, '', '?fresh=1&visits=1&seed=7#retry'));
        // Try again: the page opens again on the newest save, and from then on this window saves
        await Promise.all([b.waitForEvent('load'), b.click('.aw-problem-again')]);
        await ready(b);
        expect(await game(b, '(g) => g.save.read().sections')).toEqual({ practice: { perched: 7 } });
        expect(await game(b, '(g) => g.problem()')).toBeNull();
        expect(new URL(b.url()).search).toBe('?visits=1&seed=7');
        await b.click('.aw-start-go');
        await at(b, 'shell-view');
        await game(b, '(g) => g.save.settled()');
        expect(await stored(b)).toMatchObject({ player: 'child-1', sections: { practice: { perched: 7 } } });
        await game(b, '(g) => g.save.write({ sections: { practice: { perched: 8 } } })');
        expect(await stored(b)).toMatchObject({ sections: { practice: { perched: 8 } } });
        // and now the first window is the stale one
        expect(await game<string>(a, "(g) => g.save.write({ place: 'shell-view' }).then(() => 'stored', (e) => e.message)")).toMatch(/another window/);
        await a.waitForSelector('.aw-problem[data-kind="elsewhere"]', { state: 'visible', timeout: 10_000 });
        expect(await stored(b)).toMatchObject({ sections: { practice: { perched: 8 } } });
        expect(site!.outside).toEqual([]);
    });

    it('a first read that fails leaves the stored save as it is, says so, and Try again reads it', async () => {
        // the first read of the save fails once in this tab (a browser refusing it for a moment)
        const init = `(() => {
            const get = IDBObjectStore.prototype.get;
            IDBObjectStore.prototype.get = function (...a) {
                if (!sessionStorage.getItem('aw-read-failed-once')) { sessionStorage.setItem('aw-read-failed-once', '1'); throw new DOMException('refused for a moment', 'UnknownError'); }
                return get.apply(this, a);
            };
        })();`;
        const page = await openOn(FIVE, init);
        expect(await game(page, '(g) => g.save.health()')).toMatchObject({ state: 'read-failed', retry: true });
        expect(await game(page, '(g) => g.save.read().player')).not.toBe('child-1');
        await page.waitForSelector('.aw-save-notice', { state: 'visible', timeout: 10_000 });
        expect(await page.textContent('.aw-save-notice-words')).toMatch(/couldn’t open the saved game/);
        expect(await page.isVisible('.aw-save-notice-again')).toBe(true);
        // play goes on, but nothing reaches the stored save
        await page.click('.aw-start-go');
        await at(page, 'shell-view');
        await game(page, '(g) => g.save.write({ look: "look-4" })');
        await game(page, '(g) => g.save.startOver()');
        await game(page, '(g) => g.save.settled()');
        expect(await stored(page)).toEqual(FIVE);
        await page.evaluate(() => history.replaceState(null, '', '?fresh=1&visits=1#retry'));
        await Promise.all([page.waitForEvent('load'), page.click('.aw-save-notice-again')]);
        await ready(page);
        expect(await game(page, '(g) => g.save.health().state')).toBe('ok');
        expect(await game(page, '(g) => g.save.read()')).toMatchObject({ player: 'child-1', sections: { practice: { perched: 5 } } });
        expect(await page.isVisible('.aw-save-notice')).toBe(false);
        expect(new URL(page.url()).searchParams.has('fresh')).toBe(false);
        await page.click('.aw-start-go');
        await at(page, 'shell-view');
        await game(page, '(g) => g.save.settled()');
        expect(await stored(page)).toEqual(FIVE);
    });

    it('a fresh visit never opens the stored save, even through Start and New Player', async () => {
        const child = await openOn(FIVE);
        const trial = await site!.open('?fresh=1&visits=1', {
            init: "IDBFactory.prototype.open = function () { throw new Error('a fresh visit opened IndexedDB'); };"
        });
        await ready(trial);
        expect(await game(trial, '(g) => g.save.kind')).toBe('memory');
        expect(await game(trial, '(g) => g.save.health().state')).toBe('ok');
        await trial.click('.aw-start-go');
        await at(trial, 'shell-view');
        await game(trial, '(g) => g.save.startOver()');
        expect(await stored(child)).toEqual(FIVE);
    });

    it('a newer copy writing the save while this one plays: this one leaves it as it is and says so', async () => {
        const page = await openOn(FIVE);
        const newer = { ...FIVE, v: 99, rev: 9, wings: { pairs: 2 } };
        await put(page, newer);
        const refused = await game<string>(page, "(g) => g.save.write({ place: 'town' }).then(() => 'stored', (e) => e.message)");
        expect(refused).toMatch(/newer copy of the game/);
        expect(await stored(page)).toEqual(newer);
        await page.waitForSelector('.aw-save-notice', { state: 'visible', timeout: 10_000 });
        expect(await page.textContent('.aw-save-notice-words')).toMatch(/newer copy of the game/);
        await game(page, '(g) => g.save.write({ place: "bakery" })');
        await game(page, '(g) => g.save.startOver()');
        expect(await stored(page)).toEqual(newer);
    });

    it('a newer copy changing the database\'s layout: this window lets go of it and writes nothing more', async () => {
        const page = await openOn(FIVE);
        // another window opens the saves at a newer database version
        await page.evaluate((version) => new Promise<void>((resolve, reject) => {
            const req = indexedDB.open('aetherwild', version);
            req.onupgradeneeded = () => { req.result.createObjectStore('later'); };
            req.onsuccess = () => { req.result.close(); resolve(); };
            req.onerror = () => reject(req.error);
            req.onblocked = () => reject(new Error('blocked: the game did not let go of the saves'));
        }), PLAYER_DATABASE_VERSION + 1);
        await page.waitForSelector('.aw-problem[data-kind="upgraded"]', { state: 'visible', timeout: 10_000 });
        expect(await page.textContent('.aw-problem-words')).toMatch(/reload/i);
        const refused = await game<string>(page, "(g) => g.save.write({ place: 'town' }).then(() => 'stored', (e) => e.message)");
        expect(refused).toMatch(/newer copy/i);
        expect(await stored(page)).toEqual(FIVE);
    });

    it('a write that fails rejects, tells the family, and the next write stores everything', async () => {
        const init = `(() => {
            window.__failPuts = 0;
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (...a) {
                if (window.__failPuts > 0) { window.__failPuts--; this.transaction.abort(); return undefined; }
                return put.apply(this, a);
            };
        })();`;
        const page = await openOn(FIVE, init);
        expect(await game(page, '(g) => g.save.health().state')).toBe('ok');
        await page.click('.aw-start-go');
        await at(page, 'shell-view');
        await page.click('.aw-menu-button');
        await page.evaluate('window.__failPuts = 1');
        await page.keyboard.press('Control+Alt+KeyN');
        await page.getByRole('dialog').getByRole('button', { name: 'Start over' }).waitFor();
        expect(await stored(page)).toEqual(FIVE);
        await page.locator('.aw-restart').getByRole('button', { name: 'Start over' }).click();
        await page.waitForSelector('.aw-save-notice', { state: 'visible' });
        expect(await game(page, '(g) => g.menu.state().open')).toBe(true);
        expect(await game(page, '(g) => g.place()')).toBe('shell-view');
        expect(await game(page, '(g) => g.save.read()')).toEqual(FIVE);
        expect(await stored(page)).toEqual(FIVE);
        await page.evaluate('window.__failPuts = 1');
        const failed = await game<string>(page, '(g) => g.save.write({ sections: { practice: { perched: 6 } } }).then(() => "stored", (e) => e.message)');
        expect(failed).not.toBe('stored');
        expect(await game(page, '(g) => g.save.health()')).toMatchObject({ state: 'write-failed', kept: true });
        await page.waitForSelector('.aw-save-notice', { state: 'visible', timeout: 10_000 });
        expect(await page.textContent('.aw-save-notice-words')).toMatch(/couldn’t save just now/);
        expect(await stored(page)).toMatchObject({ sections: { practice: { perched: 5 } } });
        await game(page, '(g) => g.save.write({ sections: { practice: { perched: 7 } } })');
        expect(await stored(page)).toMatchObject({ sections: { practice: { perched: 7 } } });
        expect(await game(page, '(g) => g.save.health().state')).toBe('ok');
        expect(await page.isVisible('.aw-save-notice')).toBe(false);
    });
});

describe('a place that fails to open', () => {
    it('leaves the child at the title with the plain message, and Try again loads it again and goes in', async () => {
        // reach the app through PlayCanvas's own inspector hook, and make the stand-in place fail to open once
        const init = `globalThis[Symbol.for('playcanvas.inspector')] = { register(app) { window.__app = app; } };`;
        site = await builtPage({ browser: 'chromium' });
        const page = await site.open('?save=memory&visits=1', { init });
        await ready(page);
        await page.evaluate(() => {
            const app = (window as unknown as { __app: { root: { findByName(n: string): object | null } } }).__app;
            const view = app.root.findByName('aw-shell-view');
            if (!view) throw new Error('no stand-in place in the scene');
            Object.defineProperty(view, 'enabled', {
                configurable: true,
                get() { return false; },
                set() { delete (view as { enabled?: unknown }).enabled; throw new Error('a planted failure: the place did not load'); }
            });
        });
        await page.click('.aw-start-go');
        await page.waitForSelector('.aw-problem[data-kind="load"]', { state: 'visible', timeout: 10_000 });
        expect(await game(page, '(g) => g.place()')).toBe('start');
        expect(await game(page, '(g) => g.start.state()')).toMatchObject({ shown: true, pressed: false });
        expect(await game(page, '(g) => g.menu.state().available')).toBe(false);
        expect((await game<string[]>(page, '(g) => g.errors')).join()).toMatch(/shell-view didn't open: a planted failure/);
        // Try again runs the place's loading again (it isn't "already there"), and play goes in
        await page.click('.aw-problem-again');
        await at(page, 'shell-view');
        expect(await game(page, '(g) => g.problem()')).toBeNull();
        expect(await game(page, '(g) => g.menu.state().available')).toBe(true);
        await page.waitForSelector('.aw-start', { state: 'hidden', timeout: 10_000 });
    });
});
