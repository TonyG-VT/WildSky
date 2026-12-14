import type { BeltSnapshot, SaveSink } from './shape.ts';
import { lessonSection, serial, type LessonSection } from './section.ts';

export const SUPPLY_AMENDMENT = {
    millSpool: 10,
    finiteSunsetSpool: 16,
    retainedBeltOutput: 15,
    total: 41,
    ovenHeat: 11,
    threeRacks: 30,
} as const;

type Spool = 'mill' | 'sunset';
type Rack = 1 | 2 | 3;
type Bead = {
    readonly id: string;
    readonly origin: Spool | 'belt';
    readonly holder: 'child' | 'oven' | Rack | 'tray' | 'storage';
};

type SupplyState = {
    readonly feedStopped: boolean;
    readonly beads: readonly Bead[];
    readonly woodenIds: readonly string[];
    readonly testStrip: readonly string[];
    readonly tray: { readonly runId: string; readonly order: number; readonly rack: Rack | 'extra' } | null;
    readonly settledRunIds: readonly string[];
    readonly returnedMissIds: readonly string[];
};

export type SupplySnapshot = SupplyState & {
    readonly childSupply: readonly string[];
    readonly millStorage: readonly string[];
};

export type SupplyRules = {
    stopFeed(): Promise<SupplySnapshot>;
    feed(ids: readonly string[], origin?: Spool): Promise<{ readonly accepted: readonly string[]; readonly snapshot: SupplySnapshot }>;
    /** Move one approved shipment from a spool into the ovens and the named rack. */
    ship(rack: Rack, incoming: readonly string[], ovens: readonly string[]): Promise<SupplySnapshot>;
    /** Mirror the belt's cumulative paid count, including after a reload mid-run. */
    collect(rack: Rack | 'extra', belt: BeltSnapshot): Promise<SupplySnapshot>;
    /** After inspection keep exactly a full main rack, or return the whole tray. */
    settleRack(runId: string): Promise<SupplySnapshot>;
    returnMiss(missId: string, newBeadIds: readonly string[]): Promise<SupplySnapshot>;
    resetTestStrip(sampleIds: readonly string[]): Promise<readonly string[]>;
    snapshot(): SupplySnapshot;
};

function copy(state: SupplyState): SupplySnapshot {
    const beads = state.beads.map(bead => ({ ...bead }));
    return {
        feedStopped: state.feedStopped,
        beads,
        childSupply: beads.filter(b => b.holder === 'child').map(b => b.id),
        millStorage: beads.filter(b => b.holder === 'storage').map(b => b.id),
        woodenIds: [...state.woodenIds],
        testStrip: [...state.testStrip],
        tray: state.tray && { ...state.tray },
        settledRunIds: [...state.settledRunIds],
        returnedMissIds: [...state.returnedMissIds],
    };
}

export function createSupplyRules(save: SaveSink, saved?: SupplySnapshot | LessonSection): SupplyRules {
    const section = lessonSection(save, saved);
    const enqueue = serial();
    const initial = section.read('supply', saved);
    let state = copy(initial ?? {
        feedStopped: false, beads: [], woodenIds: [], testStrip: [], tray: null, settledRunIds: [], returnedMissIds: [],
    });
    const snapshot = () => copy(state);
    const known = (id: string) => state.woodenIds.includes(id) || state.beads.some(b => b.id === id);

    async function commit(kind: string, patch: Partial<SupplyState>): Promise<SupplySnapshot> {
        const supply = copy({ ...state, ...patch });
        await section.write({ kind, supply }, 'supply', supply);
        state = supply;
        return snapshot();
    }

    async function feed(ids: readonly string[], origin: Spool = 'mill') {
        if (origin !== 'mill' && origin !== 'sunset') throw new Error('unknown spool');
        const limit = origin === 'mill' ? SUPPLY_AMENDMENT.millSpool : SUPPLY_AMENDMENT.finiteSunsetSpool;
        // Even a returned bead used up its place on the finite spool.
        const remaining = limit - state.beads.filter(b => b.origin === origin).length;
        const accepted = state.feedStopped ? [] : [...new Set(ids)].filter(id => id && !known(id)).slice(0, remaining);
        if (accepted.length) {
            const added = accepted.map((id): Bead => ({ id, origin, holder: 'child' }));
            await commit('supply-fed', { beads: [...state.beads, ...added] });
        }
        return { accepted, snapshot: snapshot() };
    }

    async function ship(rack: Rack, incoming: readonly string[], ovens: readonly string[]) {
        const origin = rack === 1 ? 'mill' : 'sunset';
        const ids = [...incoming, ...ovens];
        const batch = SUPPLY_AMENDMENT.millSpool;
        const expected = rack === 3 ? SUPPLY_AMENDMENT.finiteSunsetSpool - batch : batch;
        if (!incoming.length || ids.length !== expected || new Set(ids).size !== expected ||
            (rack === 3 && ovens.length !== 0) || (rack !== 3 && !ovens.length)) {
            throw new Error('ship one full batch from Plum or the reserved last six');
        }
        const selected = state.beads.filter(b => ids.includes(b.id) && b.origin === origin);
        if (selected.length !== expected) throw new Error(`shipment must come from the ${origin} spool`);
        const target = (id: string) => incoming.includes(id) ? rack : 'oven';
        if (selected.every(b => b.holder === target(b.id))) return snapshot();
        if (state.beads.some(b => b.holder === rack) || selected.some(b => b.holder !== 'child')) {
            throw new Error('a shipment cannot reuse beads or replace a rack');
        }
        const heat = state.beads.filter(b => b.holder === 'oven').length + ovens.length;
        if (rack !== 3 && state.beads.some(b => b.holder === 'oven') && heat !== SUPPLY_AMENDMENT.ovenHeat) {
            throw new Error('the two shipments must leave eleven heating the ovens');
        }
        return commit('supply-shipped', {
            beads: state.beads.map(b => ids.includes(b.id) ? { ...b, holder: target(b.id) } : b),
        });
    }

    async function collect(rack: Rack | 'extra', belt: BeltSnapshot) {
        const { runId, order, paid } = belt;
        if (!runId || order === null || !Number.isInteger(order) || order < 0 || order > 10 ||
            !Number.isInteger(paid) || paid < 0 || paid > order) throw new Error('invalid belt payment');
        if (state.settledRunIds.includes(runId)) return snapshot();
        const payment = section.read(`belt:${runId}`);
        if (!payment || order !== payment.order || paid > payment.paid) {
            throw new Error('collect only saved belt payments');
        }
        const tray = state.tray;
        if (tray && (tray.runId !== runId || tray.rack !== rack || tray.order !== order)) {
            throw new Error('finish the current tray before collecting a new order');
        }
        const count = state.beads.filter(b => b.holder === rack).length;
        if (rack !== 'extra' && (count === 0 || count >= 10)) throw new Error('rack needs an open shipment');
        const alreadyPaid = state.beads.filter(b => b.holder === 'tray').length;
        if (tray && paid <= alreadyPaid) return snapshot();
        const beads = [...state.beads];
        for (let i = alreadyPaid + 1; i <= paid; i++) {
            const id = `belt/${runId}/${i}`;
            if (known(id)) throw new Error('belt bead ID already in use');
            beads.push({ id, origin: 'belt', holder: 'tray' });
        }
        return commit('belt-collected', { beads, tray: { runId, order, rack } });
    }

    async function settleRack(runId: string) {
        if (state.settledRunIds.includes(runId)) return snapshot();
        const tray = state.tray;
        if (!tray || tray.runId !== runId) throw new Error('no matching tray');
        if (state.beads.filter(b => b.holder === 'tray').length !== tray.order) throw new Error('unpaid belt order');
        const incoming = state.beads.filter(b => b.holder === tray.rack).length;
        const holder = tray.rack !== 'extra' && incoming + tray.order === 10 ? tray.rack : 'storage';
        return commit('rack-settled', {
            tray: null,
            beads: state.beads.map(b => b.holder === 'tray' ? { ...b, holder } : b),
            settledRunIds: [...state.settledRunIds, runId],
        });
    }

    async function returnMiss(missId: string, ids: readonly string[]) {
        if (state.returnedMissIds.includes(missId)) return snapshot();
        if (!missId || ids.some(id => !state.childSupply.includes(id))) throw new Error('return only beads in child supply');
        return commit('supply-miss-returned', {
            beads: state.beads.map(b => ids.includes(b.id) ? { ...b, holder: 'storage' } : b),
            returnedMissIds: [...state.returnedMissIds, missId],
        });
    }

    async function resetTestStrip(ids: readonly string[]) {
        const woodenIds = [...new Set([...state.woodenIds, ...ids])];
        if (ids.some(id => state.beads.some(b => b.id === id))) throw new Error('sample beads never join the real supply');
        if (woodenIds.length > 9 || new Set(ids).size !== ids.length || ids.some(id => !id)) {
            throw new Error('the resettable test strip holds up to nine distinct wooden samples');
        }
        return (await commit('test-strip-reset', { woodenIds, testStrip: ids })).testStrip;
    }

    return {
        stopFeed: () => enqueue(() => state.feedStopped ? Promise.resolve(snapshot()) : commit('wind-feed-stopped', { feedStopped: true })),
        feed: (...args) => enqueue(() => feed(...args)),
        ship: (...args) => enqueue(() => ship(...args)),
        collect: (...args) => enqueue(() => collect(...args)),
        settleRack: runId => enqueue(() => settleRack(runId)),
        returnMiss: (...args) => enqueue(() => returnMiss(...args)),
        resetTestStrip: ids => enqueue(() => resetTestStrip(ids)),
        snapshot,
    };
}
