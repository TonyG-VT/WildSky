import type { SaveSink, SaveRecord } from './shape.ts';
import { lessonSection, serial, type LessonSection } from './section.ts';

export type RoostFind = {
    readonly gearlingId: string;
    readonly siteId: string;
};

export type RoostSeat = {
    readonly gearlingId: string;
    readonly padId: string;
};

export type RoostArrival = {
    readonly arrivalId: string;
    readonly seats: readonly RoostSeat[];
    readonly reserve: readonly RoostSeat[];
    readonly acceptedTransferIds: readonly string[];
};

export type RoostSnapshot = {
    readonly finds: readonly RoostFind[];
    readonly seats: readonly RoostSeat[];
    readonly reservations: readonly RoostSeat[];
    readonly acceptedTransferIds: readonly string[];
    readonly acceptedArrivalIds: readonly string[];
    readonly failedTrialIds: readonly string[];
    readonly pendingArrival: RoostArrival | null;
};

export type RoostSaveResult = {
    readonly saved: boolean;
    readonly snapshot: RoostSnapshot;
};

export type RoostRules = {
    recordFind(find: RoostFind): Promise<RoostSaveResult>;
    acceptArrival(arrival: RoostArrival): Promise<RoostSaveResult>;
    failedTrial(trialId: string): Promise<RoostSaveResult>;
    walkAway(): RoostSnapshot;
    quit(): Promise<RoostSaveResult & { readonly returned: readonly RoostFind[] }>;
    snapshot(): RoostSnapshot;
};

function copyArrival(arrival: RoostArrival): RoostArrival {
    return {
        ...arrival,
        seats: arrival.seats.map((seat) => ({ ...seat })),
        reserve: arrival.reserve.map((seat) => ({ ...seat })),
        acceptedTransferIds: [...arrival.acceptedTransferIds],
    };
}

function copyRoost(state: RoostSnapshot): RoostSnapshot {
    return {
        finds: state.finds.map(find => ({ ...find })),
        seats: state.seats.map(seat => ({ ...seat })),
        reservations: state.reservations.map(seat => ({ ...seat })),
        acceptedTransferIds: [...state.acceptedTransferIds],
        acceptedArrivalIds: [...state.acceptedArrivalIds],
        failedTrialIds: [...state.failedTrialIds],
        pendingArrival: state.pendingArrival && copyArrival(state.pendingArrival),
    };
}

function withArrival(state: RoostSnapshot, arrival: RoostArrival): RoostSnapshot {
    const seats = new Map(state.seats.map(seat => [seat.gearlingId, seat]));
    const reservations = new Map(state.reservations.map(seat => [seat.gearlingId, seat]));
    const occupants = new Map<string, string>();
    const pads = new Map<string, string>();
    // A reservation binds both the friend and its pad, including within this arrival.
    for (const { gearlingId, padId } of [...state.seats, ...state.reservations, ...arrival.seats, ...arrival.reserve]) {
        if ((occupants.has(padId) && occupants.get(padId) !== gearlingId)
            || (pads.has(gearlingId) && pads.get(gearlingId) !== padId)) {
            throw new Error('a roost pad and its reserved Gearling cannot be reassigned');
        }
        occupants.set(padId, gearlingId);
        pads.set(gearlingId, padId);
    }
    for (const seat of arrival.reserve) reservations.set(seat.gearlingId, seat);
    for (const seat of arrival.seats) seats.set(seat.gearlingId, seat);
    const transfers = new Set([...state.acceptedTransferIds, ...arrival.acceptedTransferIds, ...reservations.keys()]);
    for (const id of seats.keys()) {
        reservations.delete(id);
        transfers.delete(id);
    }
    return {
        ...state, seats: [...seats.values()], reservations: [...reservations.values()],
        acceptedTransferIds: [...transfers], acceptedArrivalIds: [...state.acceptedArrivalIds, arrival.arrivalId],
        pendingArrival: null,
    };
}

export function createRoostRules(save: SaveSink, initial?: RoostSnapshot | LessonSection): RoostRules {
    const section = lessonSection(save, initial);
    const enqueue = serial();
    let state = copyRoost(section.read('roost', initial) ?? {
        finds: [], seats: [], reservations: [], acceptedTransferIds: [], acceptedArrivalIds: [],
        failedTrialIds: [], pendingArrival: null,
    });
    const snapshot = () => copyRoost(state);
    const unchanged = () => ({ saved: true, snapshot: snapshot() });

    async function commit(event: { kind: string } & SaveRecord, next: RoostSnapshot): Promise<RoostSaveResult> {
        try {
            await section.write(event, 'roost', next);
        } catch {
            return { saved: false, snapshot: snapshot() };
        }
        state = next;
        return unchanged();
    }

    return {
        recordFind: find => enqueue(async () => {
            if (state.finds.some(f => f.gearlingId === find.gearlingId)) return unchanged();
            return commit({ kind: 'roost-find', find }, { ...state, finds: [...state.finds, { ...find }] });
        }),
        acceptArrival: arrival => enqueue(async () => {
            if (state.acceptedArrivalIds.includes(arrival.arrivalId)) return unchanged();
            if (state.pendingArrival && JSON.stringify(state.pendingArrival) !== JSON.stringify(arrival)) {
                throw new Error('retry the pending arrival before replacing it');
            }
            const pending = copyArrival(arrival);
            const next = withArrival(state, pending);
            state = { ...state, pendingArrival: pending };
            return commit({ kind: 'roost-arrival', arrival: pending }, next);
        }),
        failedTrial: trialId => enqueue(async () => {
            if (state.failedTrialIds.includes(trialId)) return unchanged();
            return commit({ kind: 'roost-failed-trial', trialId }, {
                ...state, failedTrialIds: [...state.failedTrialIds, trialId],
            });
        }),
        walkAway: snapshot,
        quit: () => enqueue(async () => {
            const keep = new Set([...state.acceptedTransferIds,
                ...state.seats.map(s => s.gearlingId), ...state.reservations.map(s => s.gearlingId)]);
            const returned = state.finds.filter(f => !keep.has(f.gearlingId));
            if (!returned.length) return { ...unchanged(), returned };
            const result = await commit({ kind: 'roost-quit-return', returned }, {
                ...state, finds: state.finds.filter(f => keep.has(f.gearlingId)),
            });
            return { ...result, returned: result.saved ? returned : [] };
        }),
        snapshot,
    };
}
