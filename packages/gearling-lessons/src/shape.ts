export const SAVE_SECTION = 'gearlingLessons' as const;

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type SaveRecord = { readonly [key: string]: Json };
export type SaveSink = (section: typeof SAVE_SECTION, record: SaveRecord) => Promise<void>;

export type LessonObject = {
    readonly id: string;
    readonly place: string;
    readonly state: Json;
};

export type HelpMark = {
    readonly choiceId: string;
    readonly taughtChoiceIds: readonly string[];
    readonly kind: 'requested' | 'second-matching-slip' | 'together' | 'example' | 'explanation';
};

export type BeforeEvent = {
    readonly attemptId: string;
    readonly holder: string | null;
    readonly pendingMove: Json;
    readonly answer: Json;
    readonly aid: Json;
    readonly objects: readonly LessonObject[];
    readonly earlierHelp: readonly HelpMark[];
};

export type BeforeRecord = BeforeEvent & {
    readonly kind: 'record-before';
};

export type AttemptKind =
    | 'build'
    | 'selection'
    | 'ferry-crate'
    | 'prediction'
    | 'slip'
    | 'bad-jump'
    | 'tool-slip'
    | 'correction'
    | 'example'
    | 'helped-step'
    | 'explanation'
    | 'lucky-fit'
    | 'roost';

export type Attempt = {
    readonly attemptId: string;
    readonly kind: AttemptKind;
    readonly first: boolean;
    readonly correct: boolean;
    readonly help: 'none' | 'requested' | 'taught' | 'together';
    readonly result: Json;
    readonly choiceCount?: number;
    readonly matchedToMeasurement?: boolean;
    readonly ownNumberFirst?: boolean;
    readonly markedCratePlaced?: boolean;
    readonly luckyFit?: boolean;
};

export type AttemptResult = {
    readonly kind: 'attempt-result';
    readonly attemptId: string;
    readonly attemptKind: AttemptKind;
    readonly correct: boolean;
    readonly result: Json;
    readonly point: 0 | 1;
    readonly total: number;
};

export type AttemptSnapshot = {
    readonly savedBefore: BeforeRecord | null;
    readonly pending: BeforeRecord | null;
    readonly results: readonly AttemptResult[];
    readonly total: number;
};

export type RecordBeforeResult =
    | { readonly saved: true; readonly record: BeforeRecord }
    | { readonly saved: false; readonly record: BeforeRecord; readonly retry: BeforeEvent };

export type CreditResult =
    | { readonly saved: true; readonly point: 0 | 1; readonly total: number; readonly record: AttemptResult }
    | { readonly saved: false; readonly point: 0; readonly total: number; readonly retry: Attempt };

export type AttemptRules = {
    recordBefore(event: BeforeEvent): Promise<RecordBeforeResult>;
    credit(attempt: Attempt): Promise<CreditResult>;
    snapshot(): AttemptSnapshot;
};

export type BeltSnapshot = {
    readonly runId: string;
    readonly order: number | null;
    readonly paid: number;
    readonly finished: boolean;
    readonly paused: boolean;
};

export type BeltOrderResult =
    | { readonly saved: true; readonly snapshot: BeltSnapshot }
    | { readonly saved: false; readonly retry: number; readonly snapshot: BeltSnapshot };

export type BeltRules = {
    setOrder(n: number): Promise<BeltOrderResult>;
    onForwardSeam(): Promise<number>;
    onImmediateFinish(): Promise<number>;
    pause(): void;
    resume(): void;
    snapshot(): BeltSnapshot;
};

export type BeltOptions = {
    readonly runId: string;
    readonly save: SaveSink;
    readonly saved?: BeltSnapshot;
};

export type ScoopTray = {
    readonly seated: readonly string[];
    readonly hidden: readonly string[];
};

export type ScoopSnapshot = {
    readonly runId: string;
    readonly order: number | null;
    readonly delivered: number;
    readonly refusalVisible: boolean;
    readonly perched: boolean;
    readonly restored: boolean;
    readonly tray: ScoopTray;
};

export type ScoopReceipt = {
    readonly saved: boolean;
    readonly newDelivery: boolean;
    readonly snapshot: ScoopSnapshot;
    readonly retry?: number;
};

export type ScoopRules = {
    setOrder(n: number): Promise<ScoopReceipt>;
    restoreMiss(): Promise<ScoopReceipt>;
    snapshot(): ScoopSnapshot;
};

export type ScoopOptions = {
    readonly runId: string;
    readonly save: SaveSink;
    readonly priorTray: ScoopTray;
    readonly saved?: ScoopSnapshot;
};

function cloneJson<T extends Json>(value: T): T {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((entry) => cloneJson(entry)) as unknown as T;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, cloneJson(entry)])) as T;
}

function sameJson(a: Json, b: Json): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function orderOf(n: number): number {
    if (!Number.isInteger(n) || n < 0 || n > 10) throw new RangeError('order must be a whole number from 0 to 10');
    return n;
}

function copyBefore(record: BeforeRecord): BeforeRecord {
    return cloneJson(record);
}

function copyAttemptResult(record: AttemptResult): AttemptResult {
    return cloneJson(record);
}

export function createAttemptRules(save: SaveSink, saved?: AttemptSnapshot): AttemptRules {
    let savedBefore = saved?.savedBefore ? copyBefore(saved.savedBefore) : null;
    let pending = saved?.pending ? copyBefore(saved.pending) : null;
    let total = saved?.total ?? 0;
    const results = new Map((saved?.results ?? []).map((record) => [record.attemptId, copyAttemptResult(record)]));

    async function recordBefore(event: BeforeEvent): Promise<RecordBeforeResult> {
        const record: BeforeRecord = copyBefore({ ...event, kind: 'record-before' });
        if (savedBefore) {
            if (!sameJson(savedBefore, record)) throw new Error('the first deliberate build is already saved');
            return { saved: true, record: copyBefore(savedBefore) };
        }
        if (pending && !sameJson(pending, record)) throw new Error('retry the pending choice before replacing it');
        pending = record;
        try {
            await save(SAVE_SECTION, record);
        } catch {
            return { saved: false, record: copyBefore(record), retry: copyBefore(record) };
        }
        savedBefore = record;
        pending = null;
        return { saved: true, record: copyBefore(record) };
    }

    async function credit(attempt: Attempt): Promise<CreditResult> {
        const previous = results.get(attempt.attemptId);
        if (previous) return { saved: true, point: previous.point, total, record: copyAttemptResult(previous) };
        if (!savedBefore || savedBefore.attemptId !== attempt.attemptId) {
            throw new Error('recordBefore must save this attempt before its result');
        }
        const unaided = attempt.help === 'none' && savedBefore.earlierHelp.length === 0;
        let action = attempt.kind === 'build';
        if (attempt.kind === 'ferry-crate') action = attempt.markedCratePlaced === true;
        if (attempt.kind === 'selection') {
            const choices = attempt.choiceCount ?? 0;
            const ownNumber = choices >= 2 && choices <= 3 ? attempt.ownNumberFirst === true : true;
            action = choices >= 2 && attempt.matchedToMeasurement === true && ownNumber;
        }
        const point: 0 | 1 = action && attempt.first && attempt.correct && unaided && attempt.luckyFit !== true ? 1 : 0;
        const record: AttemptResult = {
            kind: 'attempt-result',
            attemptId: attempt.attemptId,
            attemptKind: attempt.kind,
            correct: attempt.correct,
            result: cloneJson(attempt.result),
            point,
            total: total + point,
        };
        try {
            await save(SAVE_SECTION, record);
        } catch {
            return { saved: false, point: 0, total, retry: attempt };
        }
        results.set(record.attemptId, record);
        total = record.total;
        return { saved: true, point, total, record: copyAttemptResult(record) };
    }

    return {
        recordBefore,
        credit,
        snapshot() {
            return {
                savedBefore: savedBefore ? copyBefore(savedBefore) : null,
                pending: pending ? copyBefore(pending) : null,
                results: [...results.values()].map(copyAttemptResult),
                total,
            };
        },
    };
}

function beltState(saved: BeltSnapshot | undefined, runId: string): BeltSnapshot {
    if (!saved) return { runId, order: null, paid: 0, finished: false, paused: false };
    if (saved.runId !== runId || saved.paid < 0 || !Number.isInteger(saved.paid)) throw new Error('invalid saved belt count');
    if (saved.order !== null) orderOf(saved.order);
    if (saved.order === null && (saved.paid !== 0 || saved.finished)) throw new Error('belt payment has no saved order');
    if (saved.order !== null && saved.paid > saved.order) throw new Error('saved belt payment exceeds its order');
    return { ...saved };
}

export function createBeltRules(options: BeltOptions): BeltRules {
    let state = beltState(options.saved, options.runId);
    const save = options.save;
    const snapshot = (): BeltSnapshot => ({ ...state });

    async function setOrder(n: number): Promise<BeltOrderResult> {
        const order = orderOf(n);
        if (state.order !== null) {
            if (state.order !== order) throw new Error('this run already has a saved order');
            return { saved: true, snapshot: snapshot() };
        }
        try {
            await save(SAVE_SECTION, { kind: 'belt-order', runId: state.runId, order });
        } catch {
            return { saved: false, retry: order, snapshot: snapshot() };
        }
        state = { ...state, order };
        return { saved: true, snapshot: snapshot() };
    }

    async function onForwardSeam(): Promise<number> {
        if (state.order === null || state.finished || state.paused || state.paid >= state.order) return 0;
        const paid = state.paid + 1;
        try {
            await save(SAVE_SECTION, {
                kind: 'belt-payment', runId: state.runId, cause: 'forward-seam', order: state.order, amount: 1, paid,
            });
        } catch {
            return 0;
        }
        state = { ...state, paid };
        return 1;
    }

    async function onImmediateFinish(): Promise<number> {
        if (state.order === null || state.finished) return 0;
        const amount = state.order - state.paid;
        const paid = state.order;
        try {
            await save(SAVE_SECTION, {
                kind: 'belt-finished', runId: state.runId, order: state.order, amount, paid,
            });
        } catch {
            return 0;
        }
        state = { ...state, paid, finished: true };
        return amount;
    }

    return {
        setOrder,
        onForwardSeam,
        onImmediateFinish,
        pause() { state = { ...state, paused: true }; },
        resume() { state = { ...state, paused: false }; },
        snapshot,
    };
}

function trayCopy(tray: ScoopTray): ScoopTray {
    return { seated: [...tray.seated], hidden: [...tray.hidden] };
}

function scoopState(saved: ScoopSnapshot | undefined, options: ScoopOptions): ScoopSnapshot {
    if (!saved) {
        return {
            runId: options.runId,
            order: null,
            delivered: 0,
            refusalVisible: false,
            perched: false,
            restored: false,
            tray: trayCopy(options.priorTray),
        };
    }
    if (saved.runId !== options.runId) throw new Error('invalid saved scoop run');
    if (saved.order !== null) orderOf(saved.order);
    if (!Number.isInteger(saved.delivered) || saved.delivered < 0 || saved.delivered > 4) {
        throw new Error('invalid saved scoop delivery');
    }
    return { ...saved, tray: trayCopy(saved.tray) };
}

export function createScoopRules(options: ScoopOptions): ScoopRules {
    let state = scoopState(options.saved, options);
    const save = options.save;
    const priorTray = trayCopy(options.priorTray);
    const snapshot = (): ScoopSnapshot => ({ ...state, tray: trayCopy(state.tray) });

    async function setOrder(n: number): Promise<ScoopReceipt> {
        const order = orderOf(n);
        if (state.order !== null) {
            if (state.order !== order) throw new Error('this run already has a saved order');
            return { saved: true, newDelivery: false, snapshot: snapshot() };
        }
        const delivered = order >= 1 && order <= 4 ? order : 0;
        const next: ScoopSnapshot = {
            ...state,
            order,
            delivered,
            refusalVisible: order >= 5,
            perched: order === 0,
            restored: false,
        };
        try {
            await save(SAVE_SECTION, {
                kind: 'scoop-order',
                runId: state.runId,
                order,
                delivered,
                refusalVisible: next.refusalVisible,
                perched: next.perched,
                priorTray: { seated: [...priorTray.seated], hidden: [...priorTray.hidden] },
            });
        } catch {
            return { saved: false, newDelivery: false, retry: order, snapshot: snapshot() };
        }
        state = next;
        return { saved: true, newDelivery: delivered > 0, snapshot: snapshot() };
    }

    async function restoreMiss(): Promise<ScoopReceipt> {
        if (state.order === null) throw new Error('a miss needs a saved order');
        if (state.restored) return { saved: true, newDelivery: false, snapshot: snapshot() };
        try {
            await save(SAVE_SECTION, {
                kind: 'scoop-miss-restored',
                runId: state.runId,
                order: state.order,
                delivered: state.delivered,
                tray: { seated: [...priorTray.seated], hidden: [...priorTray.hidden] },
            });
        } catch {
            return { saved: false, newDelivery: false, snapshot: snapshot() };
        }
        state = { ...state, restored: true, tray: trayCopy(priorTray) };
        return { saved: true, newDelivery: false, snapshot: snapshot() };
    }

    return { setOrder, restoreMiss, snapshot };
}
