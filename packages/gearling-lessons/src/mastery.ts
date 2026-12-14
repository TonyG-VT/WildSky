import { seededList, type Seed } from './random.ts';

export const LIST_BOUNDS = {
    mill: { minimum: 5, maximum: 8 },
    market: { minimum: 5, maximum: 10 },
    addition: { minimum: 5, maximum: 6 },
    'plum-bridge': { minimum: 6, maximum: 10 },
} as const;

export type ListKind = keyof typeof LIST_BOUNDS;

export type FixedItem = {
    readonly id: string;
    readonly kind: string;
};

export type CountedSlot = {
    /** For an original-miss extra, identify the missed job here and its fresh version in variantId. */
    readonly itemId: string;
    readonly kind: string;
    readonly independentFirstSuccess: boolean;
    readonly origin: 'fixed' | 'original-miss' | 'hardest';
    readonly variantId?: string;
};

export type FreshVariant = {
    readonly id: string;
    readonly kind: string;
    readonly originalItemId?: string;
};

export type ListAssessment = {
    readonly fixedComplete: boolean;
    readonly passed: boolean;
    readonly stopCountedWork: boolean;
    readonly failedCap: boolean;
    readonly finishTogether: boolean;
    readonly unfinished: boolean;
    readonly freshFullListNextVisit: boolean;
    readonly mayOfferStretch: boolean;
    readonly unscoredHardestOffer: { readonly kind: string; readonly flagForLater: true } | null;
};

export type ListInput = {
    readonly kind: ListKind;
    readonly fixedItems: readonly FixedItem[];
    readonly slots: readonly CountedSlot[];
    readonly extraCap: number;
    readonly hardestMissedKind?: string;
};

export type ExtraInput = ListInput & {
    readonly seed: Seed;
    readonly variants: readonly FreshVariant[];
    readonly usedVariantIds: readonly string[];
    readonly missedExtraIds: readonly string[];
};

export type ExtraChoice = {
    readonly variant: FreshVariant;
    readonly origin: 'original-miss' | 'hardest';
};

export function validateFixedList(kind: ListKind, items: readonly FixedItem[]): void {
    const bounds = LIST_BOUNDS[kind];
    if (items.length < bounds.minimum || items.length > bounds.maximum) {
        throw new RangeError(`${kind} list must contain ${bounds.minimum} to ${bounds.maximum} jobs`);
    }
    if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('fixed list IDs must be distinct');
}

export function latestFivePass(slots: readonly CountedSlot[]): boolean {
    if (slots.length < 5) return false;
    return slots.slice(-5).filter((slot) => slot.independentFirstSuccess).length >= 4;
}

function validateHistory({ fixedItems, slots }: ListInput): void {
    const remaining = new Map(fixedItems.map((item) => [item.id, item.kind]));
    const used = new Set(remaining.keys());
    for (const [index, slot] of slots.entries()) {
        if (slot.origin === 'fixed') {
            if (remaining.get(slot.itemId) !== slot.kind) {
                throw new Error('a fixed job must match the list and count only once');
            }
            remaining.delete(slot.itemId);
            continue;
        }
        if (remaining.size) throw new Error('finish the fixed list before counting extras');
        if (latestFivePass(slots.slice(0, index))) throw new Error('stop counted work after passing');
        const version = slot.variantId ?? slot.itemId;
        if (used.has(version)) throw new Error('each extra needs an unused variant');
        used.add(version);
    }
}

export function assessList(input: ListInput): ListAssessment {
    validateFixedList(input.kind, input.fixedItems);
    if (!Number.isInteger(input.extraCap) || input.extraCap < 0) throw new RangeError('extra cap must not be negative');
    const fixedCount = input.fixedItems.length;
    const cap = Math.min(LIST_BOUNDS[input.kind].maximum, fixedCount + input.extraCap);
    if (input.slots.length > cap) throw new Error('counted jobs exceed the list cap');
    validateHistory(input);
    const fixedComplete = input.slots.length >= fixedCount;
    const passed = fixedComplete && latestFivePass(input.slots);
    const failedCap = !passed && input.slots.length === cap;
    const perfectFixedList = input.slots.slice(0, fixedCount).every((slot) => slot.independentFirstSuccess);
    const hardest = input.hardestMissedKind;
    const hardestStillMissed = hardest !== undefined && !input.slots.some(
        (slot) => slot.kind === hardest && slot.independentFirstSuccess,
    );
    return {
        fixedComplete,
        passed,
        stopCountedWork: passed || failedCap,
        failedCap,
        finishTogether: failedCap,
        unfinished: failedCap,
        freshFullListNextVisit: failedCap,
        mayOfferStretch: passed && perfectFixedList,
        unscoredHardestOffer: passed && hardestStillMissed ? { kind: hardest, flagForLater: true } : null,
    };
}

export function chooseExtra(input: ExtraInput): ExtraChoice | null {
    const assessment = assessList(input);
    if (!assessment.fixedComplete || assessment.stopCountedWork) return null;
    const blocked = new Set([...input.usedVariantIds, ...input.missedExtraIds]);
    for (const slot of input.slots) blocked.add(slot.variantId ?? slot.itemId);
    const legal = input.variants.filter((variant) => !blocked.has(variant.id));
    const fixedSlots = input.slots.filter((slot) => slot.origin === 'fixed');
    const originalMisses = fixedSlots.filter((slot) => !slot.independentFirstSuccess);
    const alreadyRevisited = new Set(
        input.slots.filter((slot) => slot.origin === 'original-miss').map((slot) => slot.itemId),
    );
    for (const miss of originalMisses) {
        if (alreadyRevisited.has(miss.itemId)) continue;
        const sameKind = legal.filter((variant) => variant.kind === miss.kind);
        const direct = sameKind.filter((variant) => variant.originalItemId === miss.itemId);
        const variant = seededList(direct.length ? direct : sameKind, `${input.seed}:${miss.itemId}`)[0];
        if (variant) return { variant, origin: 'original-miss' };
    }
    const hardest = input.hardestMissedKind;
    if (!hardest) return null;
    const variant = seededList(
        legal.filter((candidate) => candidate.kind === hardest),
        `${input.seed}:hardest:${hardest}`,
    )[0];
    return variant ? { variant, origin: 'hardest' } : null;
}
