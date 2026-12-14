// Versioned save record and hunt state types for Part 5 (bakery-1).
// Engine-free and page-free so all save migrations and checkpoints are unit-tested in Node.
import { isRecord, type Json } from '../../core/json.ts';
import type { BakeryLineId } from './lines.ts';

export const BAKERY_SAVE_SECTION = 'bakery-1';
export const BAKERY_SAVE_FORMAT = 'aetherwild/part-bakery-1';
export const BAKERY_SAVE_VERSION = 1;

export type BakeryStage = 'approach' | 'plum-greeted' | 'uphill' | 'mara-called' | 'done';

export interface BakeryHuntState {
    /** Number of Gearlings currently following the child during the hunt. */
    readonly followers: number;
    /** True once the two Gearlings from Plum's roof (crawler and flyer) are down. */
    readonly roofCleared: boolean;
    /** True once all ten Gearlings are home and Rafi's big bell has rung. */
    readonly allHome: boolean;
}

export interface SavedSpot {
    readonly position: readonly [number, number, number];
    readonly facing: number;
}

export interface BakerySave {
    readonly format: typeof BAKERY_SAVE_FORMAT;
    readonly v: number;
    /** Stage of Part 5's post-bell route from the bakery approach uphill to Mara's windmill. */
    readonly stage: BakeryStage;
    /** Spoken line ids already heard by this player (prevents replaying on reload or re-entry). */
    readonly heard: readonly BakeryLineId[];
    /** True once the child has looked in on Plum's cold oven and waiting buns. */
    readonly ovenSeen: boolean;
    /** True once Mara has pinned the sail on the windmill scaffold after calling 3.13. */
    readonly sailPinned: boolean;
    /** Last grounded safe position saved mid-part for exact reload resume. */
    readonly lastSafe?: SavedSpot;
}

const VALID_STAGES: ReadonlySet<string> = new Set<BakeryStage>([
    'approach',
    'plum-greeted',
    'uphill',
    'mara-called',
    'done'
]);

const VALID_LINES: ReadonlySet<string> = new Set<BakeryLineId>([
    'plum.alone.01',
    'plum.followers.01',
    'plum.roof.01',
    'plum.after.01',
    'mara.after.01'
]);

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isVec3(v: unknown): v is readonly [number, number, number] {
    return Array.isArray(v) && v.length === 3 && isFiniteNumber(v[0]) && isFiniteNumber(v[1]) && isFiniteNumber(v[2]);
}

function uniqueLines(list: readonly BakeryLineId[]): BakeryLineId[] {
    const out: BakeryLineId[] = [];
    const seen = new Set<BakeryLineId>();
    for (const id of list) {
        if (!seen.has(id)) {
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

export function freshBakerySave(): BakerySave {
    return {
        format: BAKERY_SAVE_FORMAT,
        v: BAKERY_SAVE_VERSION,
        stage: 'approach',
        heard: [],
        ovenSeen: false,
        sailPinned: false
    };
}

export function normalizeHuntState(raw: Partial<BakeryHuntState> | undefined, base: BakeryHuntState): BakeryHuntState {
    if (!raw) return base;
    const followers = typeof raw.followers === 'number' && Number.isFinite(raw.followers)
        ? Math.max(0, Math.floor(raw.followers))
        : base.followers;
    const roofCleared = typeof raw.roofCleared === 'boolean' ? raw.roofCleared : base.roofCleared;
    const allHome = typeof raw.allHome === 'boolean' ? raw.allHome : base.allHome;
    return { followers, roofCleared, allHome };
}

/** Reads and normalizes a stored sections['bakery-1'] value. Returns a fresh save if absent or malformed. */
export function migrateBakerySave(raw: unknown): BakerySave {
    if (!isRecord(raw)) return freshBakerySave();
    if (raw['format'] !== BAKERY_SAVE_FORMAT) return freshBakerySave();
    const v = raw['v'];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1 || v > BAKERY_SAVE_VERSION) {
        return freshBakerySave();
    }
    const rawStage = raw['stage'];
    const stage: BakeryStage = typeof rawStage === 'string' && VALID_STAGES.has(rawStage)
        ? (rawStage as BakeryStage)
        : 'approach';
    const rawHeard = raw['heard'];
    const heard: BakeryLineId[] = Array.isArray(rawHeard)
        ? uniqueLines(rawHeard.filter((id): id is BakeryLineId => typeof id === 'string' && VALID_LINES.has(id)))
        : [];
    const ovenSeen = raw['ovenSeen'] === true;
    const sailPinned = raw['sailPinned'] === true;
    const rawSpot = raw['lastSafe'];
    let lastSafe: SavedSpot | undefined;
    if (isRecord(rawSpot) && isVec3(rawSpot['position']) && isFiniteNumber(rawSpot['facing'])) {
        lastSafe = {
            position: [rawSpot['position'][0], rawSpot['position'][1], rawSpot['position'][2]],
            facing: rawSpot['facing']
        };
    }
    return {
        format: BAKERY_SAVE_FORMAT,
        v: BAKERY_SAVE_VERSION,
        stage,
        heard,
        ovenSeen,
        sailPinned,
        ...(lastSafe ? { lastSafe } : {})
    };
}

export function serializeBakerySave(save: BakerySave): Json {
    return {
        format: save.format,
        v: save.v,
        stage: save.stage,
        heard: [...save.heard],
        ovenSeen: save.ovenSeen,
        sailPinned: save.sailPinned,
        ...(save.lastSafe ? {
            lastSafe: {
                position: [save.lastSafe.position[0], save.lastSafe.position[1], save.lastSafe.position[2]],
                facing: save.lastSafe.facing
            }
        } : {})
    };
}
