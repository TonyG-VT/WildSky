// Exact spoken lines and captions for Part 5 (Plum's bakery) and its uphill hand-off to Mara.
// Words come verbatim from PLAY-ORDER.md, PLAY-ORDER NOTES.md (Voice and caption changes,
// December 10 saved edits X18085, X18211, X18344, X10886), and full-script-final.md (S308-315, S200).
// No player-facing words are invented here.

export type BakeryLineId =
    | 'plum.alone.01'
    | 'plum.followers.01'
    | 'plum.roof.01'
    | 'plum.after.01'
    | 'mara.after.01';

export type BakerySpeakerId = 'plum' | 'mara';

export interface BakeryLineSpec {
    readonly id: BakeryLineId;
    readonly scriptId: string;
    readonly speaker: BakerySpeakerId;
    readonly intent: 'react' | 'remember';
    readonly scene: 'bakery-1';
    readonly delivery: string;
    readonly text: string;
    readonly sourceNote: string;
}

/** Canonical lines for Plum's bakery encounters (5.01-5.04) and Mara's uphill call (3.13). */
export const BAKERY_LINES: readonly BakeryLineSpec[] = [
    {
        id: 'plum.alone.01',
        scriptId: '5.01',
        speaker: 'plum',
        intent: 'react',
        scene: 'bakery-1',
        delivery: 'patient, mildly fed up',
        text: "My oven's stone cold! See that thread? It's gone dark. And my buns are waiting to go in.",
        sourceNote: 'S312 / X17940 (unchanged); before any Gearlings are found.'
    },
    {
        id: 'plum.followers.01',
        scriptId: '5.02',
        speaker: 'plum',
        intent: 'react',
        scene: 'bakery-1',
        delivery: 'pleased for Rafi',
        text: "Look who's following you! Rafi's been hunting everywhere for those.",
        sourceNote: 'S313 / X18085 (unchanged); with Gearlings following during the hunt.'
    },
    {
        id: 'plum.roof.01',
        scriptId: '5.03',
        speaker: 'plum',
        intent: 'react',
        scene: 'bakery-1',
        delivery: 'amused, looking up',
        text: "So that's what was thumping on my roof! I thought it was pigeons again!",
        sourceNote: 'S314 / X18211 (changed in Dec 10 edits, normalized punctuation); takes priority once the roof pair is down.'
    },
    {
        id: 'plum.after.01',
        scriptId: '5.04',
        speaker: 'plum',
        intent: 'remember',
        scene: 'bakery-1',
        delivery: 'glad, laughing',
        text: "I heard the bell! They're all home now? Good, no more clanking sounds on the roof while I bake!",
        sourceNote: 'S315 / X18344 (changed in Dec 10 edits, normalized punctuation); after all ten Gearlings are home and the big bell rings.'
    },
    {
        id: 'mara.after.01',
        scriptId: '3.13',
        speaker: 'mara',
        intent: 'react',
        scene: 'bakery-1',
        delivery: 'glad, calling down from the windmill scaffold',
        text: "All ten Gearlings are back home! I heard the bell from up here. This windmill's next, Skywright.",
        sourceNote: 'S200 / X10886 (changed in Dec 10 edits, normalized capitalization); uphill hand-off to Mara at the windmill.'
    }
] as const;

export const BAKERY_LINE_BY_ID: Readonly<Record<BakeryLineId, BakeryLineSpec>> = Object.fromEntries(
    BAKERY_LINES.map((line) => [line.id, line])
) as Readonly<Record<BakeryLineId, BakeryLineSpec>>;

/** Valid rh-reading-lines file registered with shell.captions.add(). */
export const BAKERY_LINES_FILE = {
    lines: BAKERY_LINES.map((line) => ({
        id: line.id,
        speaker: line.speaker,
        intent: line.intent,
        scene: line.scene,
        everyLevel: { text: line.text },
        note: line.sourceNote
    }))
} as const;

/** Speaker display names for the shared caption card. */
export const BAKERY_SPEAKER_NAMES: Readonly<Record<string, string>> = {
    plum: 'Plum',
    mara: 'Mara',
    rafi: 'Rafi',
    tassel: 'Tassel',
    gale: 'Gale',
    orin: 'Orin',
    bea: 'Bea'
};
