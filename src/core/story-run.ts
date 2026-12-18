// The story run: plays the demo's parts one after another in the order given by content/story/run.json,
// remembers where the child is in the shell's save (under sections.run, versioned and migrated), handles
// New game, Keep playing, Quit, jumps, and moving an old save whose part was removed to the nearest part
// still there. Engine-free and page-free, so every rule is proven in Node.
import { isRecord, type Json } from './json.ts';
import type { SaveKeeper } from './keeper.ts';
import type { NextPlace } from './next-place.ts';

export type { NextPlace };

/** Key under SaveData.sections where the run stores its progress. */
export const RUN_SAVE_SECTION = 'run';

// Keep the shared keeper's revision and conflict detection. Different
// previews can use the same address without claiming each other's runs.
export function buildSaveKey(section: string, build: { copy:string; commit:string; version:string }) {
    return [section,build.version,build.copy,build.commit].map(encodeURIComponent).join('/');
}

/** Format tag inside sections.run. */
export const RUN_SAVE_FORMAT = 'aetherwild/story-run-save';
/** Current schema version of sections.run. Raise by one and add a migration when its shape changes. */
export const RUN_SAVE_VERSION = 1;
/** Format tag of content/story/run.json. */
export const RUN_MANIFEST_FORMAT = 'aetherwild/story-run/1';

const PART_ID = /^[a-z][a-z0-9.-]{0,63}$/;

/** Starting spot on Highwind Haven, matching an entry in art/3d/greybox/layout.json. */
export interface PartSpot {
    readonly name: string;
    readonly pos: readonly [number, number, number];
    readonly yaw: number;
    readonly radius: number;
}

/** Words for a screen card part ("The next day", "A week later"), kept in run.json. */
export interface CardSpec {
    readonly lineId: string;
    readonly text: string;
}

/** One part entry in content/story/run.json. */
export interface RunPartSpec {
    readonly id: string;
    readonly heading: string;
    readonly ready: boolean;
    readonly spot: PartSpot | null;
    readonly card?: CardSpec;
}

/** Parsed content/story/run.json. */
export interface RunManifest {
    readonly format: typeof RUN_MANIFEST_FORMAT;
    readonly parts: readonly RunPartSpec[];
}

/** The run's own section stored inside SaveData.sections.run. */
export interface RunSave {
    readonly format: typeof RUN_SAVE_FORMAT;
    readonly v: number;
    /** The part the child is currently in, or null when no run is active (before starting or after the end). */
    readonly current: string | null;
    /** Unique part ids finished so far in this run, in finish order. */
    readonly done: readonly string[];
    /** Part order when this save was written, used to place a removed part at its nearest surviving neighbor. */
    readonly order?: readonly string[];
}

/** Thrown when sections.run is malformed or came from a newer copy of the game. */
export class RunSaveError extends Error {
    override readonly name = 'RunSaveError';
}

export type RunSaveMigration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * Builds a RUN_SAVE_MIGRATIONS step that rewrites renamed part ids in `current`, `done`, and `order`.
 * When a part id is renamed in content/story/run.json, bump RUN_SAVE_VERSION by 1 and register
 * `renamePartIds({ 'old-id': 'new-id' })` at the previous version in RUN_SAVE_MIGRATIONS so
 * existing saves migrate onto the new id before nearestPart runs.
 */
export function renamePartIds(renames: Readonly<Record<string, string>>): RunSaveMigration {
    const mapId = (id: unknown): unknown =>
        typeof id === 'string' && Object.prototype.hasOwnProperty.call(renames, id) ? renames[id] : id;
    return (old) => {
        const next: Record<string, unknown> = { ...old };
        if (typeof old['current'] === 'string') {
            next['current'] = mapId(old['current']);
        }
        if (Array.isArray(old['done'])) {
            next['done'] = old['done'].map(mapId);
        }
        if (Array.isArray(old['order'])) {
            next['order'] = old['order'].map(mapId);
        }
        return next;
    };
}

/** RUN_SAVE_MIGRATIONS[n] upgrades a version n run save to version n + 1. */
export const RUN_SAVE_MIGRATIONS: Readonly<Record<number, RunSaveMigration>> = {};

/** What the run hands to a part when it starts (mirrors src/parts/part.ts PartRun). */
export interface RunPartHandle {
    /** Marks the active part finished. Resolves to false when advancing did not happen (failed save or missing next part) so the part can try again. */
    finished(): void | Promise<boolean>;
    readonly resumed: boolean;
    /** True only on a natural handoff, never on a jump or reload. */
    readonly continued?: boolean;
}

/**
 * Small adapter between the pure run engine and the parts/places layer.
 * Today each part opens its own shell place; once parts share one live island, only this adapter
 * and each part's start() change.
 */
export interface PartDriver {
    hasPart(id: string): boolean;
    startPart(id: string, run: RunPartHandle): Promise<void>;
    stopPart(id: string): Promise<void>;
    toTitle(): Promise<void>;
    onNextPlace?(next: NextPlace | null): void;
    onError?(message: string): void;
}

/** Snapshot of the story run's state, exposed via window.__game.run.state(). */
export interface RunState {
    /** True when this copy has at least one playable part (ready parts, or all parts with ?standins=1). */
    readonly active: boolean;
    readonly standins: boolean;
    /** Currently running part id, or null while at the title screen. */
    readonly current: string | null;
    /** Resolved saved part id that Keep playing will open, or null when nothing is saved in progress. */
    readonly saved: string | null;
    /** Part ids finished so far in this run. */
    readonly done: readonly string[];
    /** Playable part ids in order for this copy. */
    readonly playable: readonly string[];
    /** All part ids from content/story/run.json in order. */
    readonly all: readonly string[];
    /** Part ids with code available to open (not stand-ins, when supplied). */
    readonly real: readonly string[];
    /** True when the currently running part was opened from a save (Keep playing). */
    readonly resumed: boolean;
    /** Next part's starting spot on the island for the small map, or null if none. */
    readonly nextPlace: NextPlace | null;
    /** True while a transition is in flight. */
    readonly busy: boolean;
}

export interface StoryRunOptions {
    readonly manifest: RunManifest;
    readonly includeUnready: boolean;
    readonly save: SaveKeeper;
    readonly section?: string;
    readonly driver: PartDriver;
    /** Optional stopping point for a short demo. Its completed save reopens the same ending. */
    readonly ending?: { after: string; show(): Promise<void> };
    /** Optional list of part ids backed by real code (for diagnostics in state().real). */
    readonly realParts?: readonly string[];
    /** For tests: the run-save version and migrations this copy reads and writes. */
    readonly saveVersion?: number;
    readonly saveMigrations?: Readonly<Record<number, RunSaveMigration>>;
}

export interface StoryRun {
    /** Playable part ids in order for this copy. */
    playable(): readonly string[];
    /** True when Keep playing has a saved part it can resume. */
    canContinue(): boolean;
    /** Current run state snapshot. */
    state(): RunState;
    /** Starts a fresh run from the first playable part. */
    startNew(): Promise<void>;
    /** Resumes the saved part with resumed=true (or starts from the first playable part if none is saved). */
    keepPlaying(): Promise<void>;
    /** Finishes the active part (test hook): stops it, marks it done, saves, and starts the next part or returns to title. */
    finish(): Promise<void>;
    /** Jumps straight to any available part id (leaves done intact, saves current=id, opens with resumed=false). */
    jump(id: string, options?: { replayFromHere?: boolean }): Promise<void>;
    /** Stops the active part and returns to the title while keeping the saved part intact. */
    quit(options?: { readonly goTitle?: boolean }): Promise<void>;
    /** Stops the active part without writing to the save (used after save.startOver() / new-player). */
    reset(): Promise<void>;
    /** Resolves when all queued transitions have finished. */
    settled(): Promise<void>;
    /** Subscribes to state changes. Returns an unsubscribe function. */
    onChange(listener: (state: RunState) => void): () => void;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPartId = (v: unknown): v is string => typeof v === 'string' && PART_ID.test(v);
const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function isVec3(v: unknown): v is readonly [number, number, number] {
    return Array.isArray(v) && v.length === 3 && isFiniteNumber(v[0]) && isFiniteNumber(v[1]) && isFiniteNumber(v[2]);
}

function uniquePartIds(list: readonly string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const id of list) {
        if (!seen.has(id)) {
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

/** Validates raw JSON for content/story/run.json and returns every issue in plain words. */
export function validateRunManifest(raw: unknown): { readonly manifest: RunManifest | null; readonly issues: readonly string[] } {
    const issues: string[] = [];
    if (!isRecord(raw)) return { manifest: null, issues: ['run.json must be an object'] };
    if (raw['format'] !== RUN_MANIFEST_FORMAT) {
        issues.push(`format must be "${RUN_MANIFEST_FORMAT}"`);
    }
    const rawParts = raw['parts'];
    if (!Array.isArray(rawParts) || rawParts.length === 0) {
        issues.push('parts must be a non-empty array');
        return { manifest: null, issues };
    }
    const parts: RunPartSpec[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < rawParts.length; i++) {
        const entry = rawParts[i];
        const where = `parts[${i}]`;
        if (!isRecord(entry)) {
            issues.push(`${where} must be an object`);
            continue;
        }
        const id = entry['id'];
        if (!isPartId(id)) {
            issues.push(`${where}.id must be a valid part id`);
            continue;
        }
        if (seen.has(id)) {
            issues.push(`${where}.id "${id}" is listed twice`);
            continue;
        }
        seen.add(id);
        const heading = entry['heading'];
        if (typeof heading !== 'string' || heading.trim() === '') {
            issues.push(`${where}.heading must be a non-empty string`);
            continue;
        }
        const ready = entry['ready'];
        if (typeof ready !== 'boolean') {
            issues.push(`${where}.ready must be true or false`);
            continue;
        }
        let spot: PartSpot | null = null;
        const rawSpot = entry['spot'];
        if (rawSpot !== null && rawSpot !== undefined) {
            if (!isRecord(rawSpot)) {
                issues.push(`${where}.spot must be an object or null`);
                continue;
            }
            const name = rawSpot['name'];
            const pos = rawSpot['pos'];
            const yaw = rawSpot['yaw'];
            const radius = rawSpot['radius'];
            if (typeof name !== 'string' || name.trim() === '') {
                issues.push(`${where}.spot.name must be a non-empty string`);
                continue;
            }
            if (!isVec3(pos)) {
                issues.push(`${where}.spot.pos must be [x, y, z] finite numbers`);
                continue;
            }
            if (!isFiniteNumber(yaw)) {
                issues.push(`${where}.spot.yaw must be a finite number`);
                continue;
            }
            if (!isFiniteNumber(radius) || radius <= 0) {
                issues.push(`${where}.spot.radius must be a positive number`);
                continue;
            }
            spot = { name, pos: [pos[0], pos[1], pos[2]], yaw, radius };
        }
        let card: CardSpec | undefined;
        const rawCard = entry['card'];
        if (rawCard !== undefined) {
            if (!isRecord(rawCard)) {
                issues.push(`${where}.card must be an object`);
                continue;
            }
            const lineId = rawCard['lineId'];
            const text = rawCard['text'];
            if (typeof lineId !== 'string' || lineId.trim() === '') {
                issues.push(`${where}.card.lineId must be a non-empty string`);
                continue;
            }
            if (typeof text !== 'string' || text.trim() === '') {
                issues.push(`${where}.card.text must be a non-empty string`);
                continue;
            }
            card = { lineId, text };
        }
        parts.push({
            id,
            heading,
            ready,
            spot,
            ...(card !== undefined ? { card } : {})
        });
    }
    if (issues.length > 0) return { manifest: null, issues };
    return { manifest: { format: RUN_MANIFEST_FORMAT, parts }, issues };
}

/** Parses content/story/run.json, throwing with every problem if invalid. */
export function parseRunManifest(raw: unknown): RunManifest {
    const { manifest, issues } = validateRunManifest(raw);
    if (!manifest) throw new Error(`story-run manifest invalid: ${issues.join('; ')}`);
    return manifest;
}

/** Converts a part's island spot into a NextPlace for the small map, or null if the part has no island spot. */
export function nextPlaceOf(spec: RunPartSpec | undefined): NextPlace | null {
    if (!spec?.spot) return null;
    return {
        id: spec.id,
        label: spec.heading,
        pos: [spec.spot.pos[0], spec.spot.pos[1], spec.spot.pos[2]],
        radius: spec.spot.radius,
        yaw: spec.spot.yaw
    };
}

/** Creates a well-formed RunSave value suitable for sections.run. */
export function makeRunSave(
    current: string | null,
    done: readonly string[],
    order?: readonly string[],
    version: number = RUN_SAVE_VERSION
): RunSave {
    return {
        format: RUN_SAVE_FORMAT,
        v: version,
        current,
        done: uniquePartIds(done),
        ...(order !== undefined ? { order: uniquePartIds(order) } : {})
    };
}

/**
 * Validates and migrates a stored sections.run value to the current version.
 * Throws RunSaveError for malformed data or saves written by a newer copy, so the shell's
 * repairOnOpen archives unreadable data and starts the run section cleanly.
 */
export function migrateRunSave(
    raw: unknown,
    migrations: Readonly<Record<number, RunSaveMigration>> = RUN_SAVE_MIGRATIONS,
    version: number = RUN_SAVE_VERSION
): RunSave {
    if (!isRecord(raw)) throw new RunSaveError('the run save is not an object');
    if (raw['format'] !== RUN_SAVE_FORMAT) throw new RunSaveError('the run save has an unknown format');
    const v = raw['v'];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) {
        throw new RunSaveError('the run save has no valid version');
    }
    if (v > version) {
        throw new RunSaveError(`the run save is version ${v}, made by a newer copy of the game (this copy reads up to ${version})`);
    }
    let data: Record<string, unknown> = { ...raw };
    for (let at = v; at < version; at++) {
        const step = migrations[at];
        if (!step) throw new RunSaveError(`no migration for run save version ${at} to ${at + 1}`);
        data = { ...step(data), v: at + 1 };
    }
    const current = data['current'];
    if (current !== null && !isPartId(current)) {
        throw new RunSaveError('the run save has an invalid current part');
    }
    const rawDone = data['done'];
    if (!Array.isArray(rawDone) || !rawDone.every(isPartId)) {
        throw new RunSaveError('the run save has an invalid done list');
    }
    const rawOrder = data['order'];
    let order: string[] | undefined;
    if (rawOrder !== undefined) {
        if (!Array.isArray(rawOrder) || !rawOrder.every(isPartId)) {
            throw new RunSaveError('the run save has an invalid order list');
        }
        order = uniquePartIds(rawOrder);
    }
    return {
        format: RUN_SAVE_FORMAT,
        v: version,
        current,
        done: uniquePartIds(rawDone),
        ...(order !== undefined ? { order } : {})
    };
}

/**
 * Resolves a saved part against the current list of available parts.
 * - If saved.current is null, returns null (no run in progress).
 * - If saved.current is still in availableIds, returns it unchanged.
 * - Otherwise moves to the nearest surviving part: preferring the nearest unfinished part
 *   from the saved order (forward tie-break so play moves onward), or the first unfinished part
 *   after the furthest finished part when no saved order is available, falling back to the nearest
 *   surviving part if all remaining parts are already finished.
 */
export function nearestPart(saved: RunSave, availableIds: readonly string[]): string | null {
    if (availableIds.length === 0 || saved.current === null) return null;
    if (availableIds.includes(saved.current)) return saved.current;

    const available = new Set(availableIds);
    const done = new Set(saved.done);

    if (saved.order && saved.order.length > 0) {
        const oldIdx = saved.order.indexOf(saved.current);
        if (oldIdx >= 0) {
            const maxDist = Math.max(oldIdx, saved.order.length - 1 - oldIdx);
            // First pass: nearest unfinished surviving neighbor (forward tie-break).
            for (let d = 1; d <= maxDist; d++) {
                const fwd = saved.order[oldIdx + d];
                if (fwd !== undefined && available.has(fwd) && !done.has(fwd)) return fwd;
                const bwd = saved.order[oldIdx - d];
                if (bwd !== undefined && available.has(bwd) && !done.has(bwd)) return bwd;
            }
            // Second pass: nearest surviving neighbor even if already finished.
            for (let d = 1; d <= maxDist; d++) {
                const fwd = saved.order[oldIdx + d];
                if (fwd !== undefined && available.has(fwd)) return fwd;
                const bwd = saved.order[oldIdx - d];
                if (bwd !== undefined && available.has(bwd)) return bwd;
            }
        }
    }

    // Fallback when no saved order is present (or none of its parts survived):
    // find the furthest finished part in the current order, then pick the first unfinished part after it.
    let lastDoneIdx = -1;
    for (let i = 0; i < availableIds.length; i++) {
        if (done.has(availableIds[i]!)) lastDoneIdx = i;
    }
    for (let i = lastDoneIdx + 1; i < availableIds.length; i++) {
        const id = availableIds[i]!;
        if (!done.has(id)) return id;
    }
    for (let i = 0; i < availableIds.length; i++) {
        const id = availableIds[i]!;
        if (!done.has(id)) return id;
    }
    return availableIds[availableIds.length - 1] ?? null;
}

/** Creates the pure, engine-free story run controller. */
export function createStoryRun(options: StoryRunOptions): StoryRun {
    const { manifest, includeUnready, save, driver } = options;
    const section = options.section ?? RUN_SAVE_SECTION;
    const saveVersion = options.saveVersion ?? RUN_SAVE_VERSION;
    const saveMigrations = options.saveMigrations ?? RUN_SAVE_MIGRATIONS;
    const byId = new Map<string, RunPartSpec>(manifest.parts.map((p) => [p.id, p]));
    const allIds = manifest.parts.map((p) => p.id);
    const realIds = options.realParts ? [...options.realParts] : allIds.filter((id) => driver.hasPart(id));

    const playableList = (): string[] =>
        manifest.parts
            .filter((p) => includeUnready || p.ready)
            .map((p) => p.id);

    const missingPlayable = (): string[] =>
        playableList().filter((id) => !driver.hasPart(id));

    for (const id of missingPlayable()) {
        driver.onError?.(`story-run: ready part "${id}" has no code in this copy`);
    }

    function assertPlayableReady(action: string): void {
        const missing = missingPlayable();
        if (missing.length === 0) return;
        const message = `story-run: cannot ${action} while playable part(s) have no code: ${missing.join(', ')}`;
        driver.onError?.(message);
        throw new Error(message);
    }

    let active: string | null = null;
    let activeResumed = false;
    let busy = false;
    let generation = 0;
    let queue: Promise<void> = Promise.resolve();
    const listeners = new Set<(state: RunState) => void>();

    function readSaved(): RunSave | null {
        const raw = save.section(section);
        if (raw === undefined) return null;
        try {
            return migrateRunSave(raw, saveMigrations, saveVersion);
        } catch (err) {
            driver.onError?.(`story-run: ignoring unreadable saved run (${errorText(err)})`);
            return null;
        }
    }

    function resolvedSavedPart(): { readonly target: string | null; readonly saved: RunSave | null } {
        const saved = readSaved();
        if (!saved) return { target: null, saved: null };
        const playable = playableList();
        // An older demo stopped here. Once the immediate successor ships,
        // resume there without another round, celebration or shipment.
        const next = atEnding(saved) ? afterEnding() : null;
        return { target: next ?? nearestPart(saved, playable), saved };
    }

    // A completed run already has an unambiguous checkpoint. Keep the final part in done,
    // with no next part, so a reload cannot restart the last lesson or open the one after it.
    function atEnding(saved: RunSave | null): boolean {
        return !!options.ending && saved?.current === null && saved.done.at(-1) === options.ending.after;
    }

    function afterEnding(): string | null {
        if (!options.ending) return null;
        const at = allIds.indexOf(options.ending.after);
        const next = at >= 0 ? manifest.parts[at + 1] : undefined;
        return next && (next.ready || includeUnready) && driver.hasPart(next.id) ? next.id : null;
    }

    function nextAfter(finishedId: string, doneSet: ReadonlySet<string>): string | null {
        if (finishedId === options.ending?.after) return afterEnding();
        const playable = new Set(playableList());
        const fromIdx = allIds.indexOf(finishedId);
        if (fromIdx < 0) return null;
        for (let i = fromIdx + 1; i < allIds.length; i++) {
            const candidate = allIds[i]!;
            if (playable.has(candidate) && !doneSet.has(candidate)) return candidate;
        }
        return null;
    }

    function currentNextPlace(): NextPlace | null {
        if (active === null) return null;
        const saved = readSaved();
        const done = new Set([...(saved?.done ?? []), active]);
        const nextId = nextAfter(active, done);
        return nextId === null ? null : nextPlaceOf(byId.get(nextId));
    }

    function snapshot(): RunState {
        const playable = playableList();
        const { target, saved } = resolvedSavedPart();
        return {
            active: playable.length > 0,
            standins: includeUnready,
            current: active,
            saved: target,
            done: saved ? [...saved.done] : [],
            playable,
            all: [...allIds],
            real: [...realIds],
            resumed: active !== null && activeResumed,
            nextPlace: currentNextPlace(),
            busy
        };
    }

    function emitChange(): void {
        const next = snapshot();
        driver.onNextPlace?.(next.nextPlace);
        for (const listener of [...listeners]) {
            try { listener(next); } catch (err) { driver.onError?.(`story-run: ${errorText(err)}`); }
        }
    }

    async function persist(record: RunSave, onRetry?: () => Promise<void>): Promise<boolean> {
        try {
            await save.setSection(section, record as unknown as Json, {
                commitOnly: true,
                ...(onRetry ? { onRetry } : {})
            });
            return true;
        } catch (err) {
            driver.onError?.(`story-run: could not save progress: ${errorText(err)}`);
            return false;
        }
    }

    function clearFailedSave(): void {
        save.clearSectionFailure(section);
    }

    function enqueue<T>(task: () => Promise<T>): Promise<T> {
        const run = queue.then(async () => {
            busy = true;
            try {
                return await task();
            } finally {
                busy = false;
                emitChange();
            }
        });
        queue = run.then(() => undefined, () => undefined);
        return run;
    }

    async function stopActive(): Promise<void> {
        if (active === null) return;
        const outgoing = active;
        active = null;
        activeResumed = false;
        await driver.stopPart(outgoing);
    }

    function makeHandle(partId: string, token: number, resumed: boolean, continued: boolean): RunPartHandle {
        let called = false;
        return {
            resumed, continued,
            finished() {
                if (called || token !== generation) return;
                called = true;
                return enqueue(async () => {
                    const outcome = await advanceAfterFinish(partId, token);
                    if ((outcome.kind === 'save-failed' || outcome.kind === 'missing-part') && token === generation && active === partId) {
                        called = false;
                        return false;
                    }
                    return true;
                }).catch((err: unknown) => {
                    driver.onError?.(`story-run: ${errorText(err)}`);
                    if (token === generation && active === partId) {
                        called = false;
                        return false;
                    }
                    return true;
                });
            }
        };
    }

    async function openPart(partId: string, resumed: boolean, continued = false): Promise<void> {
        if (!driver.hasPart(partId)) {
            throw new Error(`story-run: part "${partId}" has no code in this copy`);
        }
        const token = ++generation;
        const handle = makeHandle(partId, token, resumed, continued);
        active = partId;
        activeResumed = resumed;
        try {
            await driver.startPart(partId, handle);
        } catch (err) {
            if (token === generation) {
                active = null;
                activeResumed = false;
            }
            throw err;
        }
    }

    async function advanceAfterFinish(
        partId: string,
        expectedToken: number
    ): Promise<
        | { readonly kind: 'advanced' | 'save-failed' | 'skipped' }
        | { readonly kind: 'missing-part'; readonly nextId: string }
    > {
        if (expectedToken !== generation || active !== partId) return { kind: 'skipped' };
        const saved = readSaved();
        const done = uniquePartIds([...(saved?.done ?? []), partId]);
        const nextId = nextAfter(partId, new Set(done));
        const order = playableList();

        if (nextId !== null && !driver.hasPart(nextId)) {
            driver.onError?.(`story-run: next part "${nextId}" has no code in this copy`);
            return { kind: 'missing-part', nextId };
        }

        // Save BEFORE stopping the finished part and BEFORE starting the next part (or returning to the title).
        // If saving fails, stay in the finished part so the save notice offers Try again and reload stays consistent.
        const retryAdvance = (): Promise<void> =>
            enqueue(async () => {
                await advanceAfterFinish(partId, expectedToken);
            }).then(() => undefined);
        if (!(await persist(makeRunSave(nextId, done, order, saveVersion), retryAdvance))) {
            return { kind: 'save-failed' };
        }

        ++generation;
        await stopActive();

        if (nextId === null) {
            if (options.ending?.after === partId) await options.ending.show();
            else await driver.toTitle();
            return { kind: 'advanced' };
        }
        await openPart(nextId, false, true);
        return { kind: 'advanced' };
    }

    async function runStartNew(): Promise<void> {
        assertPlayableReady('start a new game');
        const order = playableList();
        const first = order[0] ?? null;
        if (first === null) {
            clearFailedSave();
            ++generation;
            await stopActive();
            await driver.toTitle();
            return;
        }
        const expectedToken = generation;
        const retryStart = (): Promise<void> =>
            enqueue(async () => {
                if (expectedToken !== generation) return;
                await runStartNew();
            });
        if (!(await persist(makeRunSave(first, [], order, saveVersion), retryStart))) return;
        ++generation;
        await stopActive();
        await openPart(first, false);
    }

    async function runKeepPlaying(): Promise<void> {
        const order = playableList();
        const { target, saved } = resolvedSavedPart();
        if (options.ending && atEnding(saved) && !target) {
            clearFailedSave();
            ++generation;
            await stopActive();
            await options.ending.show();
            return;
        }
        assertPlayableReady('keep playing');
        if (target === null) {
            const first = order[0] ?? null;
            if (first === null) {
                clearFailedSave();
                ++generation;
                await stopActive();
                await driver.toTitle();
                return;
            }
            const expectedToken = generation;
            const retryKeep = (): Promise<void> =>
                enqueue(async () => {
                    if (expectedToken !== generation) return;
                    await runKeepPlaying();
                });
            if (!(await persist(makeRunSave(first, [], order, saveVersion), retryKeep))) return;
            ++generation;
            await stopActive();
            await openPart(first, false);
            return;
        }
        // Heal the saved current/order if an older save named a part that was removed.
        if (saved && (saved.current !== target || JSON.stringify(saved.order) !== JSON.stringify(order))) {
            const expectedToken = generation;
            const retryKeep = (): Promise<void> =>
                enqueue(async () => {
                    if (expectedToken !== generation) return;
                    await runKeepPlaying();
                });
            if (!(await persist(makeRunSave(target, saved.done, order, saveVersion), retryKeep))) return;
        } else {
            clearFailedSave();
        }
        ++generation;
        await stopActive();
        await openPart(target, true);
    }

    async function runJump(id: string, replayFromHere = false): Promise<void> {
        if (!byId.has(id)) throw new Error(`story-run: unknown part "${id}"`);
        if (!driver.hasPart(id)) throw new Error(`story-run: part "${id}" has no code in this copy`);
        assertPlayableReady(`jump to "${id}"`);
        const saved = readSaved();
        const order = playableList();
        const expectedToken = generation;
        const retryJump = (): Promise<void> =>
            enqueue(async () => {
                if (expectedToken !== generation) return;
                await runJump(id, replayFromHere);
            });
        const done = saved?.done ?? [];
        // A presenter rewinding a completed copy wants to see the following scenes, too.
        const kept = replayFromHere ? done.filter(part => allIds.indexOf(part) < allIds.indexOf(id)) : done;
        if (!(await persist(makeRunSave(id, kept, order.length > 0 ? order : allIds, saveVersion), retryJump))) return;
        ++generation;
        await stopActive();
        await openPart(id, false);
    }

    return {
        playable: playableList,
        canContinue() {
            const { target, saved } = resolvedSavedPart();
            return target !== null || atEnding(saved);
        },
        state: snapshot,
        startNew: () => enqueue(runStartNew),
        keepPlaying: () => enqueue(runKeepPlaying),
        finish() {
            const partId = active;
            const expectedToken = generation;
            return enqueue(async () => {
                if (partId === null) return;
                const outcome = await advanceAfterFinish(partId, expectedToken);
                if (outcome.kind === 'missing-part') {
                    throw new Error(`story-run: next part "${outcome.nextId}" has no code in this copy`);
                }
            });
        },
        jump: (id, opts) => enqueue(() => runJump(id, opts?.replayFromHere)),
        quit(quitOptions = {}) {
            return enqueue(async () => {
                clearFailedSave();
                ++generation;
                await stopActive();
                if (quitOptions.goTitle !== false) {
                    await driver.toTitle();
                }
            });
        },
        reset() {
            return enqueue(async () => {
                clearFailedSave();
                ++generation;
                await stopActive();
            });
        },
        settled: () => queue,
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
}
