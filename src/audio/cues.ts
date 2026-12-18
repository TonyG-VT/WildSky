// The sound cue table (the sound plan's BUILD-LIST 1.7; the voices-and-sounds skill, "Sounds ride on scene
// commands"): one table from a scene's command to { pool, gain, delayMs, loop, bus }, plus NOT_RECORDED. Scenes
// never name files. Each pool is every take of that sound that passed a trusted blind round
// (content/sound/pools.json); the takes this build plays have web copies in audio/game/sfx (index.json).
//
// Levels (BUILD-LIST section 2): one-shots are finished with their loudest 400 ms at -18 LUFS, so a cue's gain sets
// its loudest moment at about -18.9 + 20 log10(gain) LUFS on the effects bus. A right and a wrong result of one task
// share one gain, and no sound means "right" or "wrong" on its own (no ding, buzzer, sting or fanfare).
// Variety (working numbers, checked by ear in the film): never the same take twice in a row; a touch higher or lower
// and louder or softer, from the game's seeded generator; none for bells, strikes and results.
import type { ClipHandle, GameClock } from '../../library/rh-game-clock/index.ts';
import poolsFile from '../../content/sound/pools.json';
import extraFile from '../../content/sound/extra-pools.json';
import loudFile from '../../content/sound/loud-parts.json';
import filesFile from '../../audio/game/sfx/index.json';
import { createRng, type Rng } from '../core/sky/rng.ts';
import type { Bus } from './mixer.ts';
import { canHear, type Sound, type SoundHandle } from './sound.ts';

const URLS = import.meta.glob<string>([
    '../../audio/game/sfx/**/*.ogg', '!../../audio/game/sfx/steps.*/*-t*.ogg'
], { query: '?url', import: 'default', eager: true });

export const KIND_GAIN = {
    /** World payoffs: the mill starting, Orin's clock striking, the island rising, the roots. */
    payoff: 0.7,
    bellOfTen: 0.7,
    countingBell: 0.55,
    /** Right and wrong results: the same within a task. */
    result: 0.5,
    handsOn: 0.5,
    character: 0.35,
    /** Tassel's help offer. */
    help: 0.35,
    /** Screen taps. */
    tap: 0.3,
    /** Footsteps, through the 160 Hz high-pass, each surface levelled. */
    step: 0.095,
    /** Far-off events, made as distant sounds (0.3 to 0.5 by distance). */
    farOff: 0.4,
    /** Place beds: their level comes from src/audio/ambience.ts (each bed's measured loudness). */
    bed: 1
} as const;
export type CueKind = keyof typeof KIND_GAIN;

/**
 * Pools set lower than their kind's gain by ear, from the film listen-back of 13 December (section 2's numbers are
 * working numbers "proved by the film listen-back"), inside its rules: a task's right and wrong results keep one gain,
 * nothing goes over the voices. In dB.
 */
export const TRIM_DB: Readonly<Record<string, number>> = {
    // a brace laid on the rack's rail: 3.6 dB over the rack's other actions in the film, heard as heavy thuds jumping out
    'brace-board-lay': -3,
    // the pans' three results together: just after the catch they measured -21.6 LUFS, 2 to 4 dB over the scale's other
    // actions, and their swing was heard as a loud breath at every level
    'scale-level': -4, 'scale-too-heavy': -4, 'scale-too-light': -4
};

/** Each task's results (BUILD-LIST 1.12): the object's own sound, the right one first. */
export const RESULTS: Readonly<Record<string, readonly string[]>> = {
    pans: ['scale-level', 'scale-too-heavy', 'scale-too-light'],
    braces: ['brace-fit', 'brace-long-jam', 'brace-short-swing'],
    frameBars: ['frame-bar-fit', 'frame-bar-jam', 'frame-bar-drop'],
    gauge: ['gauge-success', 'brake-grab'],
    boards: ['board-fit', 'board-short', 'board-long-jam', 'water-spray-gap', 'water-over-board'],
    beads: ['bead-cup-drop', 'spare-bead-saucer'],
    bridge: ['bridge-final-lock', 'bridge-stop-short', 'beads-tangle-thread'],
    dock: ['ferry-level-settle', 'plank-short-pull', 'ferry-tip']
};
const RESULT_SOUNDS = new Set(Object.values(RESULTS).flat());
const PAYOFFS = new Set(['mill-start-smooth', 'orin-clock-chime', 'island-level-rise', 'roots-grow-deep', 'tree-grow', 'tree-roots-grip',
    'fallen-planks-rise', 'fallen-planks-slide-seat', 'thread-snap-tight', 'water-return', 'thread-light']);
/** Where the pitch is the meaning: the counting bells, the bell of ten, Orin's strikes (and every result). */
const NO_PITCH = new Set(['orin-clock-chime', 'bell-of-ten', 'roost-big-bell-distant']);

export const VARIETY = { world: { cents: 30, db: 1.5 }, steps: { cents: 50, db: 2 } } as const;
/** World sounds off to one side pan at most this far; voices, music, taps and the child's own steps never pan. */
export const MAX_PAN = 0.3;
/** The footsteps' two-stage high-pass, in Hz. */
export const STEP_HIGHPASS = 160;

export interface Cue {
    readonly pool: string;
    readonly kind: CueKind;
    readonly gain: number;
    readonly delayMs: number;
    readonly loop: boolean;
    readonly bus: Bus;
    readonly vary: 'none' | 'world' | 'steps';
    /** It may pan (by where it is); false for taps, steps and beds. */
    readonly pan: boolean;
    readonly highpass?: number;
}

interface PoolDoc { readonly kind: string; readonly takes: readonly unknown[]; readonly ship?: boolean; readonly levelDb?: number }
/** The one-shot level every finished take is set to (the loudest 400 ms, LUFS): the cue gains are written for it. */
export const ONE_SHOT_LUFS = -18;
// the passed takes, and the pools the build made from them (footsteps cut from the walks: content/sound/extra-pools.json)
const POOLS: Readonly<Record<string, PoolDoc>> = { ...(poolsFile as { sounds: Record<string, PoolDoc> }).sounds, ...(extraFile as { sounds: Record<string, PoolDoc> }).sounds };
/** The sounds the script wants that have no passed take yet, each with why (BUILD-LIST 1.7). */
export const NOT_RECORDED: Readonly<Record<string, string>> = (poolsFile as { notRecorded: Record<string, string> }).notRecorded;
/** Every take of every sound the sound job catalogued (place__sound), so a test can see each is covered. */
export const CATALOGUE: readonly string[] = (poolsFile as { catalogue?: string[] }).catalogue ?? [];
// The cuts named single-NN keep just the contact in take NN from extra-pools.
// Some original cuts contain the next foot or a separate scuff. Keep those
// out of both the random draw and the title's preload list.
const singles = Object.keys(URLS).map(path => path.slice('../../audio/game/sfx/'.length))
    .filter(path => /^steps\.[^/]+\/single-\d+\.ogg$/.test(path));
/** Pool -> its shipped files (paths under audio/game/sfx). */
export const FILES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
    Object.entries((filesFile as { pools: Record<string, Array<{ f: string }>> }).pools).map(([k, v]) =>
        [k, k.startsWith('steps.') ? singles.filter(file => file.startsWith(k + '/')) : v.map(f => f.f)]));

export function kindOf(name: string, poolKind: string): CueKind {
    if (poolKind === 'loop' || poolKind === 'bed') return 'bed';
    if (name === 'screen-tap' || /^(name-card|ui-answer|ui-picture)-tap$/.test(name)) return 'tap';
    if (name === 'help-offer') return 'help';
    if (name === 'bell-of-ten') return 'bellOfTen';
    if (/^counting-bell-/.test(name)) return 'countingBell';
    if (RESULT_SOUNDS.has(name)) return 'result';
    if (PAYOFFS.has(name)) return 'payoff';
    if (/distant/.test(name) || name === 'windmill-jerk') return 'farOff';
    if (/^(wood|grass|rock|paving|bridge)-(walk|run|jump|land)$/.test(name) || /^steps\./.test(name) || name === 'flour-sack-land') return 'step';
    if (/^(chirp-|gearling-|tassel-|tangle-|barrel-|rafi-)|^perch-land$|^cover-bump$/.test(name)) return 'character';
    return 'handsOn';
}

function cueFor(pool: string, poolKind: string, levelDb?: number): Cue {
    const kind = kindOf(pool, poolKind);
    // Single contacts measure -32 LUFS after both filters on every surface.
    // 0.15 and the effects bus put them at -49.4, then -53.8 under a voice.
    const gain = pool.startsWith('steps.') ? .15 :
        KIND_GAIN[kind] * (levelDb === undefined ? 1 : 10 ** ((ONE_SHOT_LUFS - levelDb) / 20)) * 10 ** ((TRIM_DB[pool] ?? 0) / 20);
    const still = kind === 'result' || kind === 'bellOfTen' || kind === 'countingBell' || NO_PITCH.has(pool);
    return {
        pool, kind, gain, delayMs: 0, loop: kind === 'bed', bus: kind === 'bed' ? 'outdoors' : 'effects',
        vary: still || kind === 'bed' ? 'none' : kind === 'step' ? 'steps' : 'world',
        pan: kind !== 'tap' && kind !== 'step' && kind !== 'bed',
        ...(kind === 'step' ? { highpass: STEP_HIGHPASS } : {})
    };
}

/** Every command a scene can send: one per pool (content/sound/pools.json and the extra pools the build made). */
export function cueTable(extra: Readonly<Record<string, PoolDoc>> = {}): Readonly<Record<string, Cue>> {
    const out: Record<string, Cue> = {};
    for (const [name, p] of Object.entries({ ...POOLS, ...extra })) out[name] = cueFor(name, p.kind, p.levelDb);
    return out;
}
export const CUES = cueTable();

export interface CuePlayed {
    readonly command: string;
    readonly file: string | null;
    readonly rate: number;
    readonly gain: number;
    readonly pan: number;
    /** Game ms when it was asked for. */
    readonly at: number;
}

export interface CuePlayOptions {
    /** Where it sits, -1 left to 1 right, before the clamp to MAX_PAN (only cues that may pan). */
    readonly pan?: number;
    /** Scales the cue's gain (a distance fade, say). */
    readonly scale?: number;
    /** Plays off the game clock (screen taps: the menu's own sounds go on while the game waits). */
    readonly offClock?: boolean;
}

export interface CuePlayer {
    play(command: string, options?: CuePlayOptions): Promise<SoundHandle | ClipHandle | null>;
    /** Draw once, including the address, for callers that schedule a preloaded buffer themselves. */
    choose(command: string): { readonly file: string; readonly url?: string; readonly rate: number; readonly gain: number } | null;
    /** A pool's web copies, by address, for beds that loop (src/audio/ambience.ts). */
    urls(pool: string): readonly string[];
    cue(command: string): Cue | undefined;
    report(): { readonly played: readonly CuePlayed[]; readonly misses: readonly string[] };
}

export interface CueOptions {
    readonly seed: string | number;
    /** For tests: the table, the files by pool and their addresses. */
    readonly cues?: Readonly<Record<string, Cue>>;
    readonly files?: Readonly<Record<string, readonly string[]>>;
    readonly url?: (file: string) => string | undefined;
}

const LOG_LIMIT = 500;

export function createCues(sound: Pick<Sound, 'play' | 'clip'>, clock: GameClock, options: CueOptions): CuePlayer {
    const table = options.cues ?? CUES;
    const files = options.files ?? FILES;
    const url = options.url ?? ((file: string) => URLS[`../../audio/game/sfx/${file}`]);
    const rng: Rng = createRng(String(options.seed)).fork('sound-cues');
    const last = new Map<string, number>();
    const played: CuePlayed[] = [];
    const misses: string[] = [];
    const miss = (why: string): void => { if (!misses.includes(why)) misses.push(why); };

    function choose(command: string) {
        const cue = table[command];
        const pool = cue ? files[cue.pool] ?? [] : [];
        if (!cue || pool.length === 0) return null;
        const before = last.get(cue.pool);
        let i = Math.floor(rng.float() * (pool.length > 1 && before !== undefined ? pool.length - 1 : pool.length));
        if (pool.length > 1 && before !== undefined && i >= before) i += 1;
        last.set(cue.pool, i);
        const v = cue.vary === 'none' ? null : VARIETY[cue.vary];
        const cents = v ? rng.range(-v.cents, v.cents) : 0;
        const db = v && !cue.pool.startsWith('steps.') ? rng.range(-v.db, v.db) : 0;
        const file = pool[i]!;
        return { file, url: url(file), rate: 2 ** (cents / 1200), gain: cue.gain * 10 ** (db / 20) };
    }

    return {
        choose,
        cue: (command) => table[command],
        urls: (pool) => (files[pool] ?? []).map((f) => url(f)).filter((u): u is string => !!u),
        async play(command, o = {}) {
            const cue = table[command];
            if (!cue) { miss(`${command}: no such cue`); return null; }
            const contact = cue.pool.startsWith('steps.');
            if (contact && (clock.paused || !canHear(clock.speed))) return null;
            const picked = choose(command);
            const address = picked?.url;
            const pan = cue.pan && o.pan !== undefined ? Math.max(-MAX_PAN, Math.min(MAX_PAN, o.pan)) : 0;
            const gain = (picked?.gain ?? cue.gain) * (o.scale ?? 1);
            played.push({ command, file: picked?.file ?? null, rate: picked?.rate ?? 1, gain, pan, at: clock.now });
            if (played.length > LOG_LIMIT) played.splice(0, played.length - LOG_LIMIT);
            if (!picked || !address) { miss(`${command}: no web copy in this build (${NOT_RECORDED[cue.pool] ?? 'its pool ships with its part'})`); return null; }
            const base = {
                bus: cue.bus, gain, rate: picked.rate, what: `${command}:${picked.file}`,
                ...(pan !== 0 ? { pan } : {}), ...(cue.highpass ? { highpass: cue.highpass } : {})
            };
            // The foot is already down. A clip scheduled for the next clock
            // tick can miss the impact or replay its tail after a pause.
            if (contact) return sound.play(address, 'sound', { ...base, rate: base.rate * clock.speed });
            return o.offClock ? sound.play(address, 'sound', base) : sound.clip(address, 'sound', { ...base, loop: cue.loop });
        },
        report: () => ({ played: [...played], misses: [...misses] })
    };
}

// Lines wait for loud sounds (BUILD-LIST 1.13): each loud sound's loud part, measured on every passed take
// (tools/audio/loud_parts.py: the last moment within 20 dB of its peak), never its length or a guess.
const LOUD = (loudFile as { pools: Record<string, { worst: number; takes: Record<string, { loudUntil: number; seconds: number }> }> }).pools;
/** The loud parts by pool, for the checks. */
export const LOUD_PARTS: Readonly<Record<string, { readonly worst: number; readonly takes: Readonly<Record<string, { readonly loudUntil: number; readonly seconds: number }>> }>> = LOUD;

/** How long after a sound starts a line may begin: its loud part at the slowest its variety plays it, in ms (0 if not loud). */
export function lineWaitMs(command: string): number {
    const cue = CUES[command];
    const loud = LOUD[cue?.pool ?? command];
    if (!loud) return 0;
    const slowest = cue && cue.vary !== 'none' ? 2 ** (-VARIETY[cue.vary].cents / 1200) : 1;
    return Math.ceil((loud.worst / slowest) * 1000);
}

/** Whether a line asked for at `lineAtMs` starts after the loud part of a sound that started at `soundAtMs`. */
export function lineMayStart(soundAtMs: number, command: string, lineAtMs: number): boolean {
    return lineAtMs >= soundAtMs + lineWaitMs(command);
}

/**
 * Every web copy this build plays, in play order (BUILD-LIST 1.15): the screen taps first, then the place beds, the
 * footsteps, and every other pool; the page reads them all behind the title.
 */
export function playOrder(): string[] {
    const pools = Object.keys(FILES);
    const rank = (pool: string): number => (pool === 'screen-tap' ? 0 : CUES[pool]?.kind === 'bed' ? 1 : pool.startsWith('steps.') ? 2 : 3);
    return pools.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
        .flatMap((pool) => FILES[pool]!.map((f) => URLS[`../../audio/game/sfx/${f}`]).filter((u): u is string => !!u));
}
