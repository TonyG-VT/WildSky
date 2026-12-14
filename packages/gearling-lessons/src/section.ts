import { SAVE_SECTION, type AttemptSnapshot, type BeltSnapshot, type ScoopSnapshot, type Json, type SaveRecord, type SaveSink } from './shape.ts';
import type { InterruptionSnapshot } from './interruptions.ts';
import type { RoostSnapshot } from './roost.ts';
import type { PrivateSetSnapshot } from './returns.ts';
import type { SupplySnapshot } from './supply.ts';
import type { MixedSet } from './recall.ts';

type LessonState = {
    readonly attempts?: AttemptSnapshot;
    readonly moves?: InterruptionSnapshot;
    readonly roost?: RoostSnapshot;
    readonly supply?: SupplySnapshot;
    readonly [key: `belt:${string}`]: BeltSnapshot;
    readonly [key: `scoop:${string}`]: ScoopSnapshot;
    readonly [key: `return:${string}`]: PrivateSetSnapshot;
    readonly [key: `mixed:${string}`]: MixedSet;
};

// The latest event stays visible to existing observers. Only state is carried
// into the next checkpoint. A checkpoint never nests a previous checkpoint.
export type LessonSection = {
    readonly version: 1;
    readonly kind: string;
    readonly state: LessonState;
};

export function readLessonSection(raw: unknown): LessonSection {
    if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1
        || !('kind' in raw) || typeof raw.kind !== 'string'
        || !('state' in raw) || !raw.state || typeof raw.state !== 'object' || Array.isArray(raw.state)) {
        throw new Error('invalid or unsupported gearlingLessons section');
    }
    return raw as LessonSection;
}

// Queue the check, write and publication together. A rejected operation must
// not poison the queue, and callers must still receive its original error.
export function serial() {
    let tail = Promise.resolve();
    return function enqueue<T>(operation: () => Promise<T>): Promise<T> {
        const result = tail.then(operation);
        tail = result.then(() => {}, () => {});
        return result;
    };
}

type Writer = { state: LessonState; enqueue: ReturnType<typeof serial> };
const writers = new WeakMap<SaveSink, Writer>();

// One callback per player session. Different jobs can write at the same time,
// but the keeper replaces a whole section on every write.
export function lessonSection(save: SaveSink, saved?: object) {
    let writer = writers.get(save);
    if (!writer) {
        const state = saved && 'version' in saved ? readLessonSection(saved).state : {};
        writer = { state, enqueue: serial() };
        writers.set(save, writer);
    }
    const shared = writer;
    let seen = shared.state;
    return {
        read<K extends keyof LessonState>(key: K, initial?: LessonState[K] | LessonSection): LessonState[K] | undefined {
            // A local snapshot can seed an empty job, never rewind a committed one.
            const committed = shared.state[key];
            if (committed || !initial || 'version' in initial) return committed;
            return initial;
        },
        write<K extends keyof LessonState>(
            event: SaveRecord & { kind: string }, key: K, next: NonNullable<LessonState[K]>,
        ): Promise<void> {
            return shared.enqueue(async () => {
                if (seen[key] !== shared.state[key]) throw new Error('lesson changed, reopen before saving');
                const state = { ...shared.state, [key]: next };
                await save(SAVE_SECTION, { ...event, version: 1, state });
                seen = shared.state = state;
            });
        },
    };
}

/** Create once after opening a player, then share this sink across all lesson rules. */
export function createLessonSave(keeper: {
    section(name: string): Json | undefined;
    setSection(name: string, value: Json, options: { commitOnly: true }): Promise<void>;
}): SaveSink {
    const save: SaveSink = (name, value) => keeper.setSection(name, value, { commitOnly: true });
    const raw = keeper.section(SAVE_SECTION);
    lessonSection(save, raw === undefined ? undefined : readLessonSection(raw));
    return save;
}
