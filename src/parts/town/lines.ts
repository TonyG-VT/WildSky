// Part 3 (Through town) spoken lines, captions, and speaker display names.
// Every spoken and button word comes verbatim from the play order and the owner's 10 Dec edits
// (doc-now.xml table .9491, punctuation/casing normalized per PLAY-ORDER NOTES). Zero invented player text.

export const TOWN_SPEAKERS: Readonly<Record<string, string>> = {
    gale: 'Captain Gale',
    tassel: 'Tassel',
    rafi: 'Rafi',
    mara: 'Mara',
    plum: 'Plum',
    orin: 'Orin',
    bea: 'Bea',
};

/** Exact single-tap prompt button wording for the boy's reply before Bea continues (3.10). */
export const BEA_REPLY_TEXT = 'Who, me?';

export const TOWN_LINE_IDS = {
    tasselWaving: 'town.3.01',
    rafiWaving: 'town.3.02',
    maraWelcome: 'town.3.03',
    rafiGearlings: 'town.3.04',
    maraHelpFirst: 'town.3.05',
    maraSolo: 'town.3.06',
    orinAlone: 'town.3.07',
    orinFollowers: 'town.3.08',
    orinAfter: 'town.3.09',
    beaSitStill: 'town.3.10a',
    boyWhoMe: 'town.3.10b',
    beaScaleTips: 'town.3.10c',
    beaFollowers: 'town.3.11',
    beaAfter: 'town.3.12',
    maraAfter: 'town.3.13',
} as const;

export type TownLineId = (typeof TOWN_LINE_IDS)[keyof typeof TOWN_LINE_IDS];

export interface TownLineMeta {
    readonly id: TownLineId;
    readonly scriptId: string;
    readonly xRow: string;
    readonly speaker: 'tassel' | 'rafi' | 'mara' | 'orin' | 'bea' | 'child';
    readonly intent: string;
    readonly text: string;
    /** Matching Dec 11 WAV on disk awaiting lines-lane import, or null when a new take is needed. */
    readonly matchingTakeOnDisk: string | null;
    readonly recordingNote: string;
}

export const TOWN_LINES: readonly TownLineMeta[] = [
    {
        id: TOWN_LINE_IDS.tasselWaving,
        scriptId: '3.01',
        xRow: '.9510',
        speaker: 'tassel',
        intent: 'ask',
        text: 'Is that windmill waving at us?',
        matchingTakeOnDisk: 'tassel-0025.wav',
        recordingNote: 'Unchanged wording; Dec 11 take exists on disk and needs import into content/voice/.',
    },
    {
        id: TOWN_LINE_IDS.rafiWaving,
        scriptId: '3.02',
        xRow: '.9587',
        speaker: 'rafi',
        intent: 'answer',
        text: "It's not waving. It's broken! The wind knocked bits off it this morning. Now it wobbles, and it shakes the whole town.",
        matchingTakeOnDisk: 'rafi-0009.wav',
        recordingNote: 'Unchanged wording; Dec 11 take exists on disk and needs import into content/voice/.',
    },
    {
        id: TOWN_LINE_IDS.maraWelcome,
        scriptId: '3.03',
        xRow: '.9728',
        speaker: 'mara',
        intent: 'greet',
        text: "Is that my Skywright? Welcome! I can't come down. If I let go, this whole thing shakes loose!",
        matchingTakeOnDisk: 'mara-0001.wav',
        recordingNote: 'Unchanged wording; Dec 11 take exists on disk and needs import into content/voice/.',
    },
    {
        id: TOWN_LINE_IDS.rafiGearlings,
        scriptId: '3.04',
        xRow: '.9872',
        speaker: 'rafi',
        intent: 'tell',
        text: 'Mara! My Gearlings blew away!',
        matchingTakeOnDisk: 'rafi-0010.wav',
        recordingNote: 'Unchanged wording; Dec 11 take exists on disk and needs import into content/voice/.',
    },
    {
        id: TOWN_LINE_IDS.maraHelpFirst,
        scriptId: '3.05',
        xRow: '.9932',
        speaker: 'mara',
        intent: 'ask',
        text: "Then go on, you should help Rafi first! The windmill's not going anywhere. And I'm not either!",
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.9932): added "you should". Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.maraSolo,
        scriptId: '3.06',
        xRow: '.10036',
        speaker: 'mara',
        intent: 'ask',
        text: "I saw Rafi's Gearlings blow away. Go on, help her first! She's down at her roost. I'm not going anywhere.",
        matchingTakeOnDisk: 'mara-0003.wav',
        recordingNote: 'Unchanged wording; Dec 11 take exists on disk and needs import into content/voice/.',
    },
    {
        id: TOWN_LINE_IDS.orinAlone,
        scriptId: '3.07',
        xRow: '.10193',
        speaker: 'orin',
        intent: 'react',
        text: 'Listen. There! Just a click. The windmill is meant to go bong!',
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10193): "The windmill is meant to go bong!" Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.orinFollowers,
        scriptId: '3.08',
        xRow: '.10318',
        speaker: 'orin',
        intent: 'react',
        text: "Now what's that ticking? I don't think it's my clock. It might be your little friends there!",
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10318). Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.orinAfter,
        scriptId: '3.09',
        xRow: '.10431',
        speaker: 'orin',
        intent: 'remember',
        text: 'Now that is how a bell should sound.',
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10431): "sound." instead of "ring." Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.beaSitStill,
        scriptId: '3.10a',
        xRow: '.10518',
        speaker: 'bea',
        intent: 'react',
        text: 'Sit still!',
        matchingTakeOnDisk: null,
        recordingNote: 'Split 10 Dec (.10518) before boy reply. Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.boyWhoMe,
        scriptId: '3.10b',
        xRow: '.10518',
        speaker: 'child',
        intent: 'ask',
        text: BEA_REPLY_TEXT,
        matchingTakeOnDisk: null,
        recordingNote: 'New boy line 10 Dec (.10518), voice aw4-b17. Needs recording.',
    },
    {
        id: TOWN_LINE_IDS.beaScaleTips,
        scriptId: '3.10c',
        xRow: '.10518',
        speaker: 'bea',
        intent: 'answer',
        text: 'No, not you\u2026 The scale. Every time that windmill wobbles, it tips.',
        matchingTakeOnDisk: null,
        recordingNote: 'Changed & split 10 Dec (.10518) after boy reply. Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.beaFollowers,
        scriptId: '3.11',
        xRow: '.10646',
        speaker: 'bea',
        intent: 'react',
        text: 'Oh! Look at them all, in a row behind you. Like cute little ducklings.',
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10646): "in a row behind you. Like cute little ducklings." Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.beaAfter,
        scriptId: '3.12',
        xRow: '.10756',
        speaker: 'bea',
        intent: 'remember',
        text: 'Look at that roost. Two perfect rows! Wish my scale would sit still like that.',
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10756): "Two perfect rows!" Needs new recording.',
    },
    {
        id: TOWN_LINE_IDS.maraAfter,
        scriptId: '3.13',
        xRow: '.10886',
        speaker: 'mara',
        intent: 'remember',
        text: "All ten Gearlings are back home! I heard the bell from up here. This windmill's next, Skywright.",
        matchingTakeOnDisk: null,
        recordingNote: 'Changed 10 Dec (.10886): "All ten Gearlings are back home!" Needs new recording.',
    },
] as const;

/** Lines file formatted for shell.captions.add() (validated by validateLinesFile). */
export const TOWN_LINES_FILE = {
    lines: TOWN_LINES.map((entry) => ({
        id: entry.id,
        speaker: entry.speaker,
        intent: entry.intent,
        scene: 'town',
        everyLevel: { text: entry.text },
    })),
};

export const TOWN_LINE_BY_ID: ReadonlyMap<TownLineId, TownLineMeta> = new Map(
    TOWN_LINES.map((entry) => [entry.id, entry]),
);
