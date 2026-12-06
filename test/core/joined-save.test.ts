// Build the actual page's save entry with a lesson package present, just as it will be after the join.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';
import type { openPlayerSave, openPlayerStore } from '../../src/game/save.ts';
import type { Json } from '../../src/core/json.ts';
import { saveDatabase } from '../setup/save-database.ts';
import { memoryStore, newSave, SAVE_VERSION } from '../../src/core/save.ts';

it('uses the installed lesson reader on page open, keeping a valid newer checkpoint and restarting only a rejected one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw-joined-save-'));
    try {
        mkdirSync(join(dir, 'src/game'), { recursive: true });
        cpSync(new URL('../../src/game/save.ts', import.meta.url), join(dir, 'src/game/save.ts'));
        mkdirSync(join(dir, 'src/page'), { recursive: true });
        cpSync(new URL('../../src/page/save-store.ts', import.meta.url), join(dir, 'src/page/save-store.ts'));
        cpSync(new URL('../../src/core', import.meta.url), join(dir, 'src/core'), { recursive: true });
        const lesson = join(dir, 'packages/roost-lesson/src');
        const installed = process.env['AW_TEST_ROOST_SOURCE'] ?? fileURLToPath(new URL('../../packages/roost-lesson/src', import.meta.url));
        mkdirSync(lesson, { recursive: true });
        if (existsSync(installed) || process.env['AW_TEST_ROOST_SOURCE']) {
            cpSync(resolve(installed), lesson, { recursive: true });
        } else {
            // The shell lane has no package. Its fixture deliberately writes a later lesson format.
            writeFileSync(join(lesson, 'index.ts'), `
                export const SAVE_VERSION = 3;
                export function createRoostLesson() { return { save: () => ({ v: 3, perched: 7, found: [] }) }; }
                export function migrate(s) {
                    if (s.v !== 3 || !Array.isArray(s.found)) throw new Error('unreadable');
                    return s;
                }
            `);
        }
        const entry = join(dir, 'probe.ts');
        writeFileSync(entry, "export {openPlayerSave, openPlayerStore} from './src/game/save.ts'; export {createRoostLesson} from './packages/roost-lesson/src/index.ts';");
        const built = await build({
            root: dir, configFile: false, publicDir: false, logLevel: 'silent',
            build: { write: false, lib: { entry, formats: ['es'] } }
        });
        const [file] = (Array.isArray(built) ? built : [built])
            .flatMap((result) => 'output' in result ? result.output : []).filter((f) => f.type === 'chunk' && f.isEntry);
        if (!file || file.type !== 'chunk') throw new Error('missing save entry');
        const moduleUrl = `data:text/javascript;base64,${Buffer.from(file.code).toString('base64')}`;
        const api = await import(moduleUrl) as {
            openPlayerSave: typeof openPlayerSave;
            openPlayerStore: typeof openPlayerStore;
            createRoostLesson(): { save(): { v: number } & Record<string, Json> };
        };
        const good = api.createRoostLesson().save();
        const db = saveDatabase();
        await api.openPlayerStore(true, db.factory);
        expect(db.opened).toEqual([]);
        await api.openPlayerStore(false, db.factory);
        expect(db.opened).toEqual([SAVE_VERSION + good.v]);
        for (const section of [good, { ...good, found: null }, { ...good, v: good.v + 1 }]) {
            const raw = { ...newSave('child'), name: 'Fern', sections: { roost: section, ferry: true } };
            const store = memoryStore(undefined, raw);
            const keeper = await api.openPlayerSave(store, () => {});
            const readable = section === good;
            expect(keeper.section('roost')).toEqual(readable ? good : undefined);
            expect(keeper.health().state).toBe(readable ? 'ok' : 'unreadable');
            expect(keeper.current().name).toBe('Fern');
            expect(keeper.section('ferry')).toBe(true);
            await keeper.write((s) => ({ ...s, place: 'roost' }));
            const reopened = await api.openPlayerSave(store, () => {});
            expect(reopened.section('roost')).toEqual(readable ? good : undefined);
            expect(reopened.health().state).toBe('ok');
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
