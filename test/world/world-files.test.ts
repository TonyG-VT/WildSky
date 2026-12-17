import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { checkWorldFiles } from '../../tools/game/check-world-files.mjs';
import files from '../../tools/game/world-files.json';
import { morningAssets } from '../../tools/morning/world-assets.mjs';

// Plant faults in this test's file reads only. The real models stay untouched.
const faults = vi.hoisted(() => ({
    missing: 'art/3d/greybox/ground/aw-haven-island-v25/island-v40.glb',
    wrong: 'art/3d/greybox/water-v13/water-game-v13.glb',
    grass: 'engine-tests/greybox/library/aw-haven-island-v25/grass-colours.json',
    wrongCast: 'node_modules/.cache/morning/library/aw-tassel/tassel.glb',
    missingCast: 'node_modules/.cache/morning/library/aw-skywright/skywright.glb',
}));
vi.mock('node:fs', async importOriginal => {
    const fs = await importOriginal<typeof import('node:fs')>();
    return {
        ...fs,
        existsSync(path: string) {
            if (path.endsWith(faults.missing) || path.endsWith(faults.missingCast)
                || /greybox\/library\/aw-(skywright|tassel)\//.test(path)) return false;
            if ([faults.wrong, faults.grass, faults.wrongCast].some(name => path.endsWith(name))) return true;
            return fs.existsSync(path);
        },
        readFileSync(...args: Parameters<typeof fs.readFileSync>) {
            const path = String(args[0]);
            if (path.endsWith(faults.missing) || path.endsWith(faults.missingCast)) {
                throw Object.assign(new Error('missing'), { code: 'ENOENT' });
            }
            if ([faults.wrong, faults.grass, faults.wrongCast].some(name => path.endsWith(name))) return Buffer.from('wrong version');
            if (path.endsWith('/characters/skywright.glb')) return Buffer.from('studio original');
            return fs.readFileSync(...args);
        },
    };
});

describe('ignored world files', () => {
    it('lists the greybox lock inputs and replacement ground models with their separate hashes', () => {
        const grey = 'engine-tests/greybox/';
        type Pin = { path: string, sha256: string };
        const lock = JSON.parse(readFileSync(grey + 'library.lock.json', 'utf8')) as { entries: Record<string, { files: Pin[] }> };
        const ground = JSON.parse(readFileSync(grey + 'data/ground-models.json', 'utf8')) as Record<string, Pin>;
        const pins = Object.values(lock.entries).flatMap(entry => entry.files)
            .filter(file => !file.path.endsWith('.mjs')) // the three helper modules are tracked
            .map(file => ({ path: grey + file.path, sha256: file.sha256 }));
        const byPath = new Map(files.map(file => [file.path, file]));
        expect(byPath.size).toBe(files.length);
        for (const { path, sha256 } of [...pins, ...Object.values(ground)]) {
            expect(byPath.get(path)?.sha256, path).toBe(sha256);
        }
    });

    it('reports every fault in one pass, with a restore source for each', () => {
        const planted = files.filter(file => [faults.missing, faults.grass, faults.wrong, faults.wrongCast].includes(file.path));
        const failures = checkWorldFiles(planted);
        expect(failures).toHaveLength(4);
        for (const { path, source, sha256 } of planted) {
            const message = failures.find((failure: string) => failure.includes(path));
            expect(message).toContain(path === faults.missing ? 'Missing' : 'Wrong version');
            expect(message).toContain(sha256);
            expect(message).toContain(source);
        }
    });

    it('accepts a missing cast cache only when the studio source matches the pin', () => {
        const original = files.find(row => row.path === faults.missingCast)!;
        const sha256 = createHash('sha256').update('studio original').digest('hex');
        expect(checkWorldFiles([{ ...original, sha256 }])).toEqual([]);
        expect(checkWorldFiles([original])).toEqual([expect.stringContaining('characters/skywright.glb')]);
    });

    it.each([
        ['/island.glb', faults.missing],
        ['/water-game-v13.glb', faults.wrong],
        ['/grass.json', faults.grass],
        ['/tassel.glb', faults.wrongCast],
    ])('returns and logs the same error as the checker for %s', async (url, path) => {
        const use = vi.fn(), error = vi.fn(), next = vi.fn();
        morningAssets().configureServer({ middlewares: { use }, config: { logger: { error } } });
        const response = { statusCode: 200, setHeader: vi.fn(), end: vi.fn() };
        await use.mock.calls[0][1]({ url }, response, next);
        const [message] = checkWorldFiles(files.filter(file => file.path === path));
        expect(message).toContain(path);
        expect(next).not.toHaveBeenCalled();
        expect(response.statusCode).toBe(500);
        expect(error).toHaveBeenCalledWith(message);
        expect(response.end).toHaveBeenCalledWith(message);
    });
});
