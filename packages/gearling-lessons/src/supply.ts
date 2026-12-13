import { SAVE_SECTION, type SaveSink } from './shape.ts';

export const SUPPLY_AMENDMENT = {
    millSpool: 10,
    finiteSunsetSpool: 16,
    existingBridgeArrivals: 15,
    total: 41,
    ovenHeat: 11,
    threeRacks: 30,
} as const;

export type SupplySnapshot = {
    readonly feedStopped: boolean;
    readonly childSupply: readonly string[];
    readonly millStorage: readonly string[];
    readonly returnedMissIds: readonly string[];
};

export type SupplyRules = {
    stopFeed(): Promise<SupplySnapshot>;
    feed(beadIds: readonly string[]): Promise<{ readonly accepted: readonly string[]; readonly snapshot: SupplySnapshot }>;
    returnMiss(missId: string, newBeadIds: readonly string[]): Promise<SupplySnapshot>;
    resetTestStrip(sampleIds: readonly string[]): readonly string[];
    snapshot(): SupplySnapshot;
};

export function createSupplyRules(save: SaveSink, saved?: SupplySnapshot): SupplyRules {
    let feedStopped = saved?.feedStopped ?? false;
    let childSupply = [...(saved?.childSupply ?? [])];
    let millStorage = [...(saved?.millStorage ?? [])];
    const returnedMissIds = new Set(saved?.returnedMissIds ?? []);
    const snapshot = (): SupplySnapshot => ({
        feedStopped,
        childSupply: [...childSupply],
        millStorage: [...millStorage],
        returnedMissIds: [...returnedMissIds],
    });

    return {
        async stopFeed() {
            if (!feedStopped) await save(SAVE_SECTION, { kind: 'wind-feed-stopped' });
            feedStopped = true;
            return snapshot();
        },
        async feed(beadIds) {
            if (feedStopped || beadIds.length === 0) return { accepted: [], snapshot: snapshot() };
            const accepted = beadIds.filter((id, index) => id && beadIds.indexOf(id) === index && !childSupply.includes(id));
            const available = SUPPLY_AMENDMENT.total - childSupply.length;
            const next = accepted.slice(0, available);
            if (next.length > 0) {
                await save(SAVE_SECTION, { kind: 'supply-fed', beadIds: next });
                childSupply = [...childSupply, ...next];
            }
            return { accepted: next, snapshot: snapshot() };
        },
        async returnMiss(missId, newBeadIds) {
            if (returnedMissIds.has(missId)) return snapshot();
            const unique = newBeadIds.filter((id, index) => id && newBeadIds.indexOf(id) === index);
            await save(SAVE_SECTION, { kind: 'supply-miss-returned', missId, beadIds: unique });
            millStorage = [...new Set([...millStorage, ...unique])];
            const returned = new Set(unique);
            childSupply = childSupply.filter((id) => !returned.has(id));
            returnedMissIds.add(missId);
            return snapshot();
        },
        resetTestStrip(sampleIds) {
            if (sampleIds.length > 9 || new Set(sampleIds).size !== sampleIds.length) {
                throw new Error('the resettable test strip holds up to nine distinct wooden samples');
            }
            if (sampleIds.some((id) => childSupply.includes(id))) throw new Error('sample beads never join the real supply');
            return [...sampleIds];
        },
        snapshot,
    };
}
