// Bundle the page’s real save entry with and without the optional lesson, just as Vite does for the game.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { beforeAll, expect, it } from 'vitest';
import type { Json } from '../../src/core/json.ts';
import { newSave, SAVE_VERSION } from '../../src/core/save.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import type { openPlayerSave, openPlayerStore } from '../../src/game/save.ts';
import { openSaveStore, PLAYER_DATABASE_VERSION, PLAYER_SLOT } from '../../src/page/save-store.ts';
import { saveDatabase } from '../setup/save-database.ts';

type PageSave = {
    openPlayerSave: typeof openPlayerSave;
    openPlayerStore: typeof openPlayerStore;
    checkpoint?: () => { v: number } & Record<string, Json>;
};

async function buildPageSave(withLesson: boolean): Promise<PageSave> {
    const dir = mkdtempSync(join(tmpdir(), 'aw-joined-save-'));
    try {
        for (const path of ['game/save.ts', 'page/save-store.ts', 'core']) {
            cpSync(new URL('../../src/' + path, import.meta.url), join(dir, 'src', path), { recursive: true });
        }
        let entryCode = "export {openPlayerSave, openPlayerStore} from './src/game/save.ts';";
        if (withLesson) {
            const lesson = join(dir, 'packages/roost-lesson/src');
            const installed = process.env['AW_TEST_ROOST_SOURCE'] ?? fileURLToPath(new URL('../../packages/roost-lesson/src', import.meta.url));
            mkdirSync(lesson, { recursive: true });
            if (existsSync(installed) || process.env['AW_TEST_ROOST_SOURCE']) {
                cpSync(resolve(installed), lesson, { recursive: true });
            } else {
                // A standalone checkout uses a fixture reader for the joined-page test.
                writeFileSync(join(lesson, 'index.ts'), `
                    export function createRoostLesson() { return { save: () => ({ v: 3, found: [] }) }; }
                    export function migrate(s) {
                        if (s.v !== 3 || !Array.isArray(s.found)) throw new Error('unreadable');
                        return s;
                    }
                `);
            }
            entryCode += "import {createRoostLesson} from './packages/roost-lesson/src/index.ts'; export const checkpoint = () => createRoostLesson().save();";
        }
        const entry = join(dir, 'probe.ts');
        writeFileSync(entry, entryCode);
        const built = await build({
            root: dir, configFile: false, publicDir: false, logLevel: 'silent',
            build: { write: false, lib: { entry, formats: ['es'] } }
        });
        const file = (Array.isArray(built) ? built : [built])
            .flatMap((result) => 'output' in result ? result.output : []).find((f) => f.type === 'chunk' && f.isEntry);
        if (file?.type !== 'chunk') throw new Error('missing save entry');
        return await import(`data:text/javascript;base64,${Buffer.from(file.code).toString('base64')}`) as PageSave;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

let joined: PageSave;
beforeAll(async () => { joined = await buildPageSave(true); });

it('opens the same release database with or without the installed lesson', async () => {
    const standalone = await buildPageSave(false);
    const db = saveDatabase();
    await joined.openPlayerStore(true, db.factory);
    expect(db.opened).toEqual([]);
    await standalone.openPlayerStore(false, db.factory);
    await joined.openPlayerStore(false, db.factory);
    expect(db.opened).toEqual([PLAYER_DATABASE_VERSION, PLAYER_DATABASE_VERSION]);
    expect(PLAYER_DATABASE_VERSION).toBeGreaterThan(5); // The previous joined build opened version 5.
    // Append a row for the next release. Bumping only the shell or lesson must fail this test.
    const formatsByDatabase: Record<number, { shell: number; roost: number }> = {
        6: { shell: 2, roost: 3 }
    };
    expect(formatsByDatabase[PLAYER_DATABASE_VERSION]).toEqual({ shell: SAVE_VERSION, roost: joined.checkpoint!().v });
});

it.each(['readable', 'damaged'] as const)('reopens a %s current roost and archives exactly the rejected data', async (kind) => {
    const good = joined.checkpoint!();
    const roost = kind === 'readable' ? good : { ...good, found: null };
    const original = { ...newSave('child'), name: 'Fern', look: 'look-2', sections: { roost, ferry: true } };
    const db = saveDatabase();
    db.records.set(PLAYER_SLOT, original);
    const open = async () => joined.openPlayerSave(await joined.openPlayerStore(false, db.factory), () => {});
    const player = await open();
    expect(player.section('roost')).toEqual(kind === 'readable' ? good : undefined);
    expect(player.current().recovered).toBe(kind === 'readable' ? undefined : true);
    const backups = [...db.records].filter(([key]) => key.startsWith('backup/roost/'));
    expect(backups.map(([, value]) => value)).toEqual(kind === 'readable' ? [] : [roost]);
    await player.write((s) => ({ ...s, place: 'roost' }));
    const reopened = await open();
    expect(reopened.current()).toMatchObject({ player: 'child', name: 'Fern', look: 'look-2', place: 'roost' });
    expect(reopened.section('roost')).toEqual(kind === 'readable' ? good : undefined);
    expect(reopened.section('ferry')).toBe(true);
    expect(reopened.health().state).toBe('ok');
    expect([...db.records].filter(([key]) => key !== PLAYER_SLOT)).toEqual(backups);
});

it('refuses the next release’s database before reading or archiving its newer roost', async () => {
    const db = saveDatabase();
    const good = joined.checkpoint!();
    const newerSection = { ...good, v: good.v + 1 };
    const next = await openKeeper(await openSaveStore(db.factory, PLAYER_DATABASE_VERSION + 1));
    await next.setSection('roost', newerSection);
    const records = structuredClone(db.records);
    const older = await joined.openPlayerSave(await joined.openPlayerStore(false, db.factory), () => {});
    expect(older.health()).toMatchObject({ state: 'newer-copy', retry: true });
    await expect(older.write((s) => ({ ...s, place: 'town' }))).rejects.toThrow(/reload/i);
    expect(db.opened).toEqual([PLAYER_DATABASE_VERSION + 1, PLAYER_DATABASE_VERSION]);
    expect(db.records).toEqual(records);
});
