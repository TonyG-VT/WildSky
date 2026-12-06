// The save: everything kept between visits, on this device only, in the browser's own storage (the
// page's IndexedDB store, src/page/save-store.ts). Nothing is sent anywhere. The player is a random
// id: no name of the child, no voice, no picture. Engine-free and page-free.
//
// Made from Riverheart's src/core/save.ts and src/core/shapes/save.ts (build/b9-10): a version on
// every save, a migration from each version to the next, a refusal to read a save made by a newer
// copy of the game, and unknown fields kept as they are.
//
// When the save's shape changes: raise SAVE_VERSION by one and add MIGRATIONS[old] that turns an old
// save into the new shape. Old saves then open in the new shape ("a newer copy of the demo still opens
// an older save", the direction, section 6).
//
// Only one copy of the save is ever written over: the one this window last read or wrote. Each stored
// record carries a revision (`rev`), raised by one with every write, and a store writes only after
// checking, in the same transaction, that the stored record still has the revision and player this
// window expects and isn't from a newer copy of the game (refusalOf). So a second window with an older
// copy of the save, or an older copy of the game after a newer one upgraded the save, is refused instead
// of rolling the save back (the outside review, 2026-12-06).
//
// The save points (the direction, section 6: "the look picked, the name picked, docked, each Gearling
// perched, all ten home, and the end card") write the save at once. The shell keeps the fields every
// part shares; each part of the game keeps its own state in `sections`, under its own name (the roost
// lesson's is "roost"), as plain JSON it reads and checks itself.
import { isJson, isRecord, type Json } from './json.ts';

/** The save format's version. Raise it by one with every change of shape, and add a migration. */
export const SAVE_VERSION = 2;

/** Where the child last stood on safe ground: the place, the spot and which way they faced. */
export interface SafeSpot {
    readonly place: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    /** Which way the child faced, in degrees about the up axis. */
    readonly yaw: number;
}

export interface SaveData {
    /** The save format's version (SAVE_VERSION when written). */
    readonly v: number;
    /**
     * The stored record's revision: raised by one with every write, and checked before each write (a write
     * goes through only while the stored record still has the revision this window last read or wrote).
     * 0 for a save never stored.
     */
    readonly rev: number;
    /** A random id for this player on this device. */
    readonly player: string;
    /** The look the child picked, by its id, or null before the pick. */
    readonly look: string | null;
    /** The name the child picked, by its id, or null before the pick. */
    readonly name: string | null;
    /** True once the ferry has docked: from then on the arrival never plays again. */
    readonly docked: boolean;
    /** The place to open at, by its id, or null for the start. */
    readonly place: string | null;
    /** Where the child last stood on safe ground, or null before they have. */
    readonly safeSpot: SafeSpot | null;
    /** Lets the grown-up page explain a repair on later visits by this player. */
    readonly recovered?: true;
    /** True once the end card has shown. */
    readonly ended: boolean;
    /** Each part's own state, by the part's name ("roost"): plain JSON that part reads and checks. */
    readonly sections: Readonly<Record<string, Json>>;
}

/** A save made by a newer copy of the game: it is left as it is, never written over. */
export class SaveTooNewError extends Error {
    readonly found: number;
    readonly known: number;
    constructor(found: number, known: number) {
        super(`This save was made by a newer copy of the game (save version ${found}; this copy reads up to ${known}).`);
        this.name = 'SaveTooNewError';
        this.found = found;
        this.known = known;
    }
}

/** Another window, or another copy of the game, saved since this window last read or wrote the save: this write is refused. */
export class StaleSaveError extends Error {
    constructor(why: string) {
        super(`The save was not written: ${why}.`);
        this.name = 'StaleSaveError';
    }
}

/** Something that isn't one of this game's saves. */
export class NotASaveError extends Error {
    constructor(why: string) {
        super(`not an Aetherwild save: ${why}`);
        this.name = 'NotASaveError';
    }
}

/** A random id for a player: no name, nothing about them. */
export function randomId(): string {
    const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
    if (typeof c?.randomUUID === 'function') return c.randomUUID();
    if (typeof c?.getRandomValues !== 'function') throw new Error('no crypto: a player id cannot be made');
    const bytes = c.getRandomValues(new Uint8Array(16));
    return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A fresh save for a new player. */
export function newSave(player: string = randomId()): SaveData {
    return { v: SAVE_VERSION, rev: 0, player, look: null, name: null, docked: false, place: null, safeSpot: null, ended: false, sections: {} };
}

type Raw = Record<string, unknown>;
export type Migration = (old: Raw) => Raw;

/** MIGRATIONS[n] turns a version n save into version n + 1. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
    /** Version 2 added `rev`, the stored record's revision, so a stale window's write is refused. */
    1: (old) => ({ ...old, rev: 0 })
};

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128;
const isFields = (v: unknown): v is Raw => isRecord(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const revOf = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);

/** A safe spot, when the value is a well-formed one. */
export function safeSpotOf(v: unknown): SafeSpot | null {
    if (!isRecord(v) || !isId(v['place']) || !isNumber(v['x']) || !isNumber(v['y']) || !isNumber(v['z'])) return null;
    return { place: v['place'], x: v['x'], y: v['y'], z: v['z'], yaw: isNumber(v['yaw']) ? v['yaw'] : 0 };
}

/** The sections that are plain JSON objects keyed by name; anything else is dropped. */
function sectionsOf(v: unknown): Record<string, Json> {
    if (!isRecord(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((entry): entry is [string, Json] => isId(entry[0]) && isJson(entry[1])));
}

/** Apply the version migrations before any normalisation can hide a damaged field. */
function upgradeFields(raw: unknown, migrations: Readonly<Record<number, Migration>>, version: number): Raw {
    if (!isRecord(raw)) throw new NotASaveError('not an object');
    const v = raw['v'];
    // the version first: a newer copy's save may have changed anything else (renamed the player, say)
    if (typeof v === 'number' && Number.isInteger(v) && v > version) throw new SaveTooNewError(v, version);
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new NotASaveError('no save version');
    if (!isId(raw['player'])) throw new NotASaveError('no player id');
    let data: Raw = raw;
    for (let at = v; at < version; at++) {
        const step = migrations[at];
        if (!step) throw new NotASaveError(`no migration from save version ${at} to ${at + 1}`);
        data = { ...step(data), v: at + 1 };
    }
    return isId(data['player']) ? data : { ...data, player: raw['player'] };
}

function normalizedSave(data: Raw, version: number): SaveData {
    return {
        ...data,
        v: version,
        rev: revOf(data['rev']),
        player: data['player'] as string,
        look: isId(data['look']) ? data['look'] : null,
        name: isId(data['name']) ? data['name'] : null,
        docked: data['docked'] === true,
        place: isId(data['place']) ? data['place'] : null,
        safeSpot: safeSpotOf(data['safeSpot']),
        ended: data['ended'] === true,
        sections: sectionsOf(data['sections'])
    } as SaveData;
}

/**
 * Brings a stored save up to today's shape. A field that is missing or malformed gets a fresh save's
 * value; unknown extra fields are kept, so a part added later finds its own. Throws SaveTooNewError for
 * a save from a newer copy, and NotASaveError for something that isn't a save.
 */
export function migrate(raw: unknown, migrations: Readonly<Record<number, Migration>> = MIGRATIONS, version: number = SAVE_VERSION): SaveData {
    return normalizedSave(upgradeFields(raw, migrations, version), version);
}

/** Which stored record a write may replace: its revision and its player. */
export interface SaveMark {
    readonly rev: number;
    readonly player: string;
}

/** The mark of a stored record (its revision, 0 when it has none, and its player), or null when it has no player id. */
export function markOf(raw: unknown): SaveMark | null {
    if (!isRecord(raw) || !isId(raw['player'])) return null;
    return { rev: revOf(raw['rev']), player: raw['player'] };
}

/** What a write expects to find stored: the record this window last read or wrote (null: none), and the newest save version this copy reads. */
export interface WriteExpect {
    readonly mark: SaveMark | null;
    readonly version: number;
}

/**
 * Why a write must leave the stored record `stored` as it is, or null when it may replace it: the stored
 * record was made by a newer copy of the game (SaveTooNewError), or it isn't the record this window last
 * read or wrote, so another window saved since (StaleSaveError). A store calls this in the same
 * transaction as its write, so nothing can land between the check and the write.
 */
export function refusalOf(stored: unknown, expect: WriteExpect): Error | null {
    if (isRecord(stored)) {
        const v = stored['v'];
        if (typeof v === 'number' && Number.isInteger(v) && v > expect.version) return new SaveTooNewError(v, expect.version);
    }
    if (stored === undefined) return expect.mark === null ? null : new StaleSaveError('the saved game was removed in another window');
    if (expect.mark === null) return new StaleSaveError('another window saved a game here first');
    const mark = markOf(stored);
    if (!mark || mark.player !== expect.mark.player || mark.rev !== expect.mark.rev) return new StaleSaveError('another window saved this game since this one last did');
    return null;
}

/** A database version change closes this writer even while the player is idle. */
export class ReloadSaveError extends Error {
    constructor() {
        super('A newer copy of the game opened the saves. Reload this page.');
        this.name = 'ReloadSaveError';
    }
}

/** Apply in one transaction with the read that produced it. Each backup is a distinct record. */
export interface SaveRepair {
    readonly data: SaveData;
    readonly backups: readonly { readonly key: string; readonly value: unknown }[];
}
export type InspectSave = (raw: unknown) => SaveRepair | undefined;
export type SectionReaders = Readonly<Record<string, (raw: unknown) => unknown>>;

// The browser and Node both implement the same clone used by IndexedDB. The engine-free TS project
// deliberately has no DOM library, so give the platform operation its narrow signature here.
const copyValue = (globalThis as typeof globalThis & { structuredClone<T>(value: T): T }).structuredClone;

/** The lesson adapter saves its original and its restarted lesson in the same shell checkpoint.
 * Also archive each new backup outside the replaceable player slot so it survives New Player. */
export function newSectionBackups(previous: unknown, data: SaveData): SaveRepair['backups'] {
    const before = isRecord(previous) && isRecord(previous['sections']) ? previous['sections'] : {};
    const added = [];
    for (const [name, value] of Object.entries(data.sections)) {
        const match = /^(.+)\.unreadable(?:\.\d+)?$/.exec(name);
        if (match && !Object.hasOwn(before, name)) added.push({ key: `backup/${match[1]!}/${randomId()}`, value });
    }
    return added;
}

/** Read the envelope and each independently owned section. Preserve unreadable values exactly as stored. */
export function repairOnOpen(raw: unknown, migrations: Readonly<Record<number, Migration>>, version: number, readers: SectionReaders): SaveRepair | undefined {
    if (raw === undefined) return;
    const backups: { key: string; value: unknown }[] = [];
    const backup = (owner: string, value: unknown): void => {
        backups.push({ key: `backup/${owner}/${randomId()}`, value });
    };
    let data: SaveData;
    const fields = isRecord(raw) ? raw : {};
    const current = fields['v'] === version;
    const rawSections = isFields(fields['sections']) ? fields['sections'] : {};
    // A broken envelope with a known format can still contain independently readable sections.
    let originals = current ? rawSections : {};
    try {
        const upgraded = upgradeFields(current ? raw : copyValue(raw), migrations, version);
        data = normalizedSave(upgraded, version);
        originals = isFields(upgraded['sections']) ? upgraded['sections'] : {};
        // Check fields spread through migrate() as well. A structured-clone value there would
        // otherwise make every subsequent JSON checkpoint fail. Sections are checked individually.
        const { sections: _sections, ...envelope } = upgraded;
        if (!isJson(envelope)) throw new NotASaveError('bad envelope');
        if (current) {
            for (const key of ['rev', 'look', 'name', 'docked', 'place', 'ended'] as const) {
                if (fields[key] !== data[key]) throw new NotASaveError(key);
            }
            if ((fields['safeSpot'] !== null && !safeSpotOf(fields['safeSpot'])) || !isFields(fields['sections'])) throw new NotASaveError('bad place or sections');
        }
    } catch {
        data = {
            ...newSave(isId(fields['player']) ? fields['player'] : undefined),
            v: version, rev: revOf(fields['rev']),
            look: isId(fields['look']) ? fields['look'] : null,
            name: isId(fields['name']) ? fields['name'] : null
        };
        backup('player', raw);
    }
    let migrated = fields['v'] !== version;
    const sections: Record<string, Json> = Object.create(null) as Record<string, Json>;
    for (const [owner, value] of Object.entries(originals)) {
        try {
            if (!isId(owner) || !isJson(value)) throw new NotASaveError('bad section');
            if (Object.hasOwn(readers, owner)) {
                const result = readers[owner]!(copyValue(value));
                if (result !== undefined) {
                    if (!isJson(result)) throw new NotASaveError('section migration returned invalid data');
                    sections[owner] = result;
                    if (JSON.stringify(result) !== JSON.stringify(value)) migrated = true;
                    continue;
                }
            } else if (owner === 'roost' && isRecord(value) && 'v' in value) {
                // The standalone shell has no lesson package yet. Protect its known format boundary;
                // joined builds supply the lesson's full reader, including its migrations.
                if (!Number.isSafeInteger(value['v']) || (value['v'] as number) < 1 || (value['v'] as number) > 2) throw new NotASaveError('roost version');
            }
            sections[owner] = value;
        } catch {
            backup(owner, Object.hasOwn(rawSections, owner) ? rawSections[owner] : value);
        }
    }
    if (backups.length || migrated) {
        return { data: { ...data, rev: data.rev + 1, ...(backups.length ? { recovered: true } : {}), sections }, backups };
    }
    return undefined;
}

/** Where saves are kept. The page's store is IndexedDB; tests and private windows use memory. */
export interface SaveStore {
    readonly kind: 'indexeddb' | 'memory';
    readonly problem?: string;
    /** Inspect, back up and repair under one lock. Return the committed record. */
    read(inspect?: InspectSave): Promise<unknown>;
    write(data: SaveData, expect: WriteExpect): Promise<void>;
    /** Also calls back if the connection already closed for an upgrade. */
    onUpgrade?(listener: () => void): void;
}

/** A store that lasts until the page closes: for tests, bots, and browsers whose storage is off. */
export function memoryStore(problem?: string, start?: unknown): SaveStore {
    let value = copyValue(start);
    const backups = new Map<string, unknown>();
    return {
        kind: 'memory',
        ...(problem === undefined ? {} : { problem }),
        async read(inspect) {
            const repair = inspect?.(value);
            if (repair) {
                for (const entry of repair.backups) backups.set(entry.key, entry.value);
                value = repair.data;
            }
            return copyValue(value);
        },
        async write(data, expect) {
            const refused = refusalOf(value, expect);
            if (refused) throw refused;
            for (const entry of newSectionBackups(value, data)) backups.set(entry.key, entry.value);
            value = copyValue(data);
        }
    };
}
