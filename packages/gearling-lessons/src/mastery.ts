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

export function assessList(input: ListInput): ListAssessment {
    validateFixedList(input.kind, input.fixedItems);
    if (!Number.isInteger(input.extraCap) || input.extraCap < 0) throw new RangeError('extra cap must not be negative');
    const fixedComplete = input.fixedItems.every((item) => input.slots.some((slot) => slot.itemId === item.id));
    const extras = input.slots.filter((slot) => slot.origin !== 'fixed');
    if (extras.length > input.extraCap) throw new Error('counted extras exceed the station cap');
    const passed = fixedComplete && latestFivePass(input.slots);
    const failedCap = fixedComplete && !passed && extras.length >= input.extraCap;
    const perfectFixedList = input.fixedItems.every((item) =>
        input.slots.some((slot) => slot.itemId === item.id && slot.independentFirstSuccess));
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
    const legal = input.variants.filter((variant) => !blocked.has(variant.id));
    const fixedSlots = input.slots.filter((slot) => slot.origin === 'fixed');
    const originalMisses = fixedSlots.filter((slot) => !slot.independentFirstSuccess);
    const alreadyRevisited = new Set(
        input.slots.filter((slot) => slot.origin === 'original-miss').map((slot) => slot.itemId),
    );
    for (const miss of originalMisses) {
        if (alreadyRevisited.has(miss.itemId)) continue;
        const direct = legal.filter((variant) => variant.originalItemId === miss.itemId);
        const substitutes = legal.filter((variant) => variant.kind === miss.kind && variant.originalItemId !== miss.itemId);
        const variant = seededList([...direct, ...substitutes], `${input.seed}:${miss.itemId}`)[0];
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
