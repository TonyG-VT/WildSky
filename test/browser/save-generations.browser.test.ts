import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { newSave, SAVE_VERSION } from '../../src/core/save.ts';
import { builtPage, game } from './built-page.ts';

it('shows which window to reload while an upgrade is blocked, then opens the stored child when that window closes', async () => {
    const site = await builtPage({ browser: 'chromium' });
    try {
        const blocker = await site.open('?save=memory');
        const saved = { ...newSave('child'), name: 'Fern', sections: { ferry: { crossings: 4 } } };
        await blocker.evaluate((child) => new Promise<void>((resolve, reject) => {
            const req = indexedDB.open('aetherwild', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('saves');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
                const db = req.result;
                window.addEventListener('pagehide', () => db.close(), { once: true });
                const tx = db.transaction('saves', 'readwrite');
                tx.objectStore('saves').put(child, 'player');
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error);
            };
        }), saved);
        const next = await site.open('', { waitReady: false });
        await next.locator('#aw-loading-words').filter({ hasText: /reload.*other game window/i }).waitFor();
        expect(await game(next, '(g) => g.ready')).toBe(false);
        await blocker.close();
        await next.waitForFunction(() => (window as unknown as { __game: { ready: boolean } }).__game.ready);
        expect(await game(next, '(g) => g.save.read()')).toEqual(saved);
        expect(await game(next, '(g) => g.save.kind')).toBe('indexeddb');
    } finally {
        await site.close();
    }
});

it('the next copy upgrades native IndexedDB, saves seven, and immediately asks the idle older window to reload', async () => {
    const generated = await build({
        configFile: false, logLevel: 'silent', publicDir: false,
        build: {
            lib: { entry: fileURLToPath(new URL('./next-save-copy.ts', import.meta.url)), formats: ['iife'], name: 'nextSaveCopy' },
            write: false
        }
    });
    const script = (Array.isArray(generated) ? generated : [generated])
        .flatMap((part) => 'output' in part ? part.output : [])
        .find((item) => item.type === 'chunk');
    if (script?.type !== 'chunk') throw new Error('Missing next-copy test bundle');
    const site = await builtPage({ browser: 'chromium' });
    try {
        const old = await site.open('');
        await game(old, '(g) => g.save.write({ sections: { practice: { perched: 5 } } })');
        const next = await site.open('?save=memory');
        const upgraded = await next.evaluate<{ saved: unknown }>(script.code + '\nnextSaveCopy.upgradeAndPlay()');
        expect(upgraded).toMatchObject({ before: { perched: 5 }, saved: { v: SAVE_VERSION + 1, upgraded: true, sections: { practice: { perched: 7 } } } });
        await old.waitForSelector('.aw-problem[data-kind="upgraded"]', { state: 'visible' });
        expect(await old.textContent('.aw-problem-words')).toMatch(/reload/i);
        await expect(game(old, '(g) => g.save.write({ place: "town" })')).rejects.toThrow(/newer copy/i);
        // Reopening the old binary still cannot acquire a writable connection.
        await old.reload({ waitUntil: 'load' });
        await old.waitForSelector('.aw-problem[data-kind="upgraded"]', { state: 'visible' });
        const final = await next.evaluate(() => new Promise((resolve, reject) => {
            const req = indexedDB.open('aetherwild');
            req.onsuccess = () => {
                const tx = req.result.transaction('saves');
                const record = tx.objectStore('saves').get('player');
                tx.oncomplete = () => { req.result.close(); resolve(record.result); };
                tx.onabort = () => reject(tx.error);
            };
            req.onerror = () => reject(req.error);
        }));
        expect(final).toEqual(upgraded.saved);
    } finally {
        await site.close();
    }
});
