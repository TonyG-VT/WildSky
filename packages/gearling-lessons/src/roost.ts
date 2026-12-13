import { SAVE_SECTION, type SaveSink } from './shape.ts';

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

export function createRoostRules(save: SaveSink, saved?: RoostSnapshot): RoostRules {
    const finds = new Map((saved?.finds ?? []).map((find) => [find.gearlingId, { ...find }]));
    const seats = new Map((saved?.seats ?? []).map((seat) => [seat.gearlingId, { ...seat }]));
    const reservations = new Map((saved?.reservations ?? []).map((seat) => [seat.gearlingId, { ...seat }]));
    const transfers = new Set(saved?.acceptedTransferIds ?? []);
    const arrivals = new Set(saved?.acceptedArrivalIds ?? []);
    const trials = new Set(saved?.failedTrialIds ?? []);
    let pendingArrival = saved?.pendingArrival ? copyArrival(saved.pendingArrival) : null;

    const snapshot = (): RoostSnapshot => ({
        finds: [...finds.values()].map((find) => ({ ...find })),
        seats: [...seats.values()].map((seat) => ({ ...seat })),
        reservations: [...reservations.values()].map((seat) => ({ ...seat })),
        acceptedTransferIds: [...transfers],
        acceptedArrivalIds: [...arrivals],
        failedTrialIds: [...trials],
        pendingArrival: pendingArrival ? copyArrival(pendingArrival) : null,
    });

    async function acceptArrival(arrival: RoostArrival): Promise<RoostSaveResult> {
        if (arrivals.has(arrival.arrivalId)) return { saved: true, snapshot: snapshot() };
        if (pendingArrival && JSON.stringify(pendingArrival) !== JSON.stringify(arrival)) {
            throw new Error('retry the pending arrival before replacing it');
        }
        const newSeats = arrival.seats.filter((seat) => !seats.has(seat.gearlingId));
        const usedPads = new Set([...seats.values()].map((seat) => seat.padId));
        for (const seat of newSeats) {
            if (usedPads.has(seat.padId)) throw new Error('a roost pad cannot hold two Gearlings');
            usedPads.add(seat.padId);
        }
        pendingArrival = copyArrival(arrival);
        try {
            await save(SAVE_SECTION, { kind: 'roost-arrival', arrival });
        } catch {
            return { saved: false, snapshot: snapshot() };
        }
        for (const seat of newSeats) {
            seats.set(seat.gearlingId, { ...seat });
            reservations.delete(seat.gearlingId);
        }
        for (const seat of arrival.reserve) {
            if (!seats.has(seat.gearlingId)) reservations.set(seat.gearlingId, { ...seat });
        }
        for (const id of arrival.acceptedTransferIds) transfers.add(id);
        arrivals.add(arrival.arrivalId);
        pendingArrival = null;
        return { saved: true, snapshot: snapshot() };
    }

    return {
        acceptArrival,
        async failedTrial(trialId) {
            if (!trials.has(trialId)) {
                await save(SAVE_SECTION, { kind: 'roost-failed-trial', trialId });
                trials.add(trialId);
            }
            return { saved: true, snapshot: snapshot() };
        },
        walkAway: snapshot,
        async quit() {
            const returned = [...finds.values()].filter((find) => !seats.has(find.gearlingId) && !transfers.has(find.gearlingId));
            if (returned.length > 0) {
                await save(SAVE_SECTION, { kind: 'roost-quit-return', returned });
            }
            for (const find of returned) finds.delete(find.gearlingId);
            return { saved: true, returned, snapshot: snapshot() };
        },
        snapshot,
    };
}
