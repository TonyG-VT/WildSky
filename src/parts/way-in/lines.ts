// Part 2 (way-in) dialogue lines (2.01-2.20) plus Mara's solo scaffold detour (3.06).
// Every word matches the December 9 script (reset-2026-12-09/full-script-final.md), verified
// unchanged in the December 10 saved edits and the 2026-12-13 play order (PLAY-ORDER.md).
// Line IDs match the voice recording catalog (recording-2026-12-11/voices/catalog.json),
// following the same convention as content/voice/story/index.json.
import type { LinesFile } from '../../../library/rh-reading-lines/types.ts';

export type BankReplyChoice = 'help' | 'many' | 'where';

export interface WayInLineSpec {
    readonly scriptId: string;
    readonly id: string;
    readonly speaker: 'gale' | 'tassel' | 'rafi' | 'child' | 'mara';
    readonly intent: string;
    readonly text: string;
}

/** Display names for every Highwind Haven speaker shown on the caption card. */
export const WAY_IN_SPEAKER_NAMES: Readonly<Record<string, string>> = {
    gale: 'Captain Gale',
    tassel: 'Tassel',
    rafi: 'Rafi',
    mara: 'Mara',
    plum: 'Plum',
    bea: 'Bea',
    orin: 'Orin',
    lio: 'Lio',
};

export const WAY_IN_LINES: readonly WayInLineSpec[] = [
    {
        scriptId: '2.01',
        id: 'gale-0027',
        speaker: 'gale',
        intent: 'story',
        text: "No Mara? She'll be up at her windmill, top of the hill. Off you go.",
    },
    {
        scriptId: '2.02',
        id: 'gale-0028',
        speaker: 'gale',
        intent: 'story',
        text: 'Watch the gap! That gust took two planks right off.',
    },
    {
        scriptId: '2.03',
        id: 'tassel-0015',
        speaker: 'tassel',
        intent: 'story',
        text: "Ooh! They're stuck down there, in the roots.",
    },
    {
        scriptId: '2.04',
        id: 'gale-0029',
        speaker: 'gale',
        intent: 'story',
        text: "They're not going anywhere. Jump across, you'll be fine.",
    },
    {
        scriptId: '2.05a',
        id: 'tassel-0016',
        speaker: 'tassel',
        intent: 'story',
        text: 'Got you!',
    },
    {
        scriptId: '2.05b',
        id: 'tassel-0017',
        speaker: 'tassel',
        intent: 'story',
        text: 'Up you come!',
    },
    {
        scriptId: '2.05c',
        id: 'tassel-0018',
        speaker: 'tassel',
        intent: 'story',
        text: 'Whoa. I caught you!',
    },
    {
        scriptId: '2.05d',
        id: 'tassel-0019',
        speaker: 'tassel',
        intent: 'story',
        text: 'There. Back on the floor.',
    },
    {
        scriptId: '2.05e',
        id: 'tassel-0020',
        speaker: 'tassel',
        intent: 'story',
        text: 'My thread caught you!',
    },
    {
        scriptId: '2.05f',
        id: 'tassel-0021',
        speaker: 'tassel',
        intent: 'story',
        text: 'Careful! I only have one of you.',
    },
    {
        scriptId: '2.05g',
        id: 'tassel-0022',
        speaker: 'tassel',
        intent: 'story',
        text: 'Oops! That part has no floor.',
    },
    {
        scriptId: '2.05h',
        id: 'tassel-0023',
        speaker: 'tassel',
        intent: 'story',
        text: "You fell! Good thing I've got thread.",
    },
    {
        scriptId: '2.06',
        id: 'gale-0030',
        speaker: 'gale',
        intent: 'story',
        text: "Still here! I'm not flying till this wind behaves.",
    },
    {
        scriptId: '2.07',
        id: 'gale-0031',
        speaker: 'gale',
        intent: 'story',
        text: "You're back! Look at my balloon bobbing about. I'm staying put.",
    },
    {
        scriptId: '2.08',
        id: 'gale-0032',
        speaker: 'gale',
        intent: 'story',
        text: 'I heard that bell! I had to toot back.',
    },
    {
        scriptId: '2.09',
        id: 'rafi-0001',
        speaker: 'rafi',
        intent: 'story',
        text: 'My Gearlings blew away!',
    },
    {
        scriptId: '2.10',
        id: 'tassel-0024',
        speaker: 'tassel',
        intent: 'ask',
        text: 'Are you a Gearling?',
    },
    {
        scriptId: '2.11',
        id: 'rafi-0002',
        speaker: 'rafi',
        intent: 'story',
        text: "No! I'm Rafi. Gearlings are my little machines. That big wind took them.",
    },
    {
        scriptId: '2.12',
        id: 'rafi-0003',
        speaker: 'rafi',
        intent: 'ask',
        text: 'Wait. Are you the Skywright? Mara said you were coming!',
    },
    {
        scriptId: '2.13',
        id: 'rafi-0004',
        speaker: 'rafi',
        intent: 'ask',
        text: 'Can you help me find them? Please?',
    },
    {
        scriptId: '2.14',
        id: 'you-0008',
        speaker: 'child',
        intent: 'story',
        text: "I'll help you look!",
    },
    {
        scriptId: '2.15',
        id: 'you-0009',
        speaker: 'child',
        intent: 'ask',
        text: 'How many did you lose?',
    },
    {
        scriptId: '2.16',
        id: 'you-0010',
        speaker: 'child',
        intent: 'ask',
        text: 'Where did they go?',
    },
    {
        scriptId: '2.17',
        id: 'rafi-0005',
        speaker: 'rafi',
        intent: 'story',
        text: "You will? Thank you! Everybody else is too busy. It's that windmill.",
    },
    {
        scriptId: '2.18',
        id: 'rafi-0006',
        speaker: 'rafi',
        intent: 'story',
        text: "I don't know! I never even counted them this morning.",
    },
    {
        scriptId: '2.19',
        id: 'rafi-0007',
        speaker: 'rafi',
        intent: 'story',
        text: 'Everywhere! The wind threw them all over town.',
    },
    {
        scriptId: '2.20',
        id: 'rafi-0008',
        speaker: 'rafi',
        intent: 'story',
        text: "Come on, it's this way! I've got to get back, in case they come home.",
    },
    {
        scriptId: '3.06',
        id: 'mara-0003',
        speaker: 'mara',
        intent: 'story',
        text: "I saw Rafi's Gearlings blow away. Go on, help her first! She's down at her roost. I'm not going anywhere.",
    },
];

export const LINE_IDS = {
    departure: 'gale-0027',
    gapWarning: ['gale-0028', 'tassel-0015', 'gale-0029'] as const,
    fallCatches: [
        'tassel-0016',
        'tassel-0017',
        'tassel-0018',
        'tassel-0019',
        'tassel-0020',
        'tassel-0021',
        'tassel-0022',
        'tassel-0023',
    ] as const,
    ferryReturnFirst: 'gale-0030',
    ferryReturnAgain: 'gale-0031',
    ferryReturnAfterBell: 'gale-0032',
    rafiIntro: ['rafi-0001', 'tassel-0024', 'rafi-0002', 'rafi-0003', 'rafi-0004'] as const,
    rafiLead: 'rafi-0008',
    maraDetour: 'mara-0003',
} as const;

export interface BankReplyOption {
    readonly choice: BankReplyChoice;
    readonly scriptId: string;
    readonly lineId: string;
    readonly text: string;
    readonly rafiAnswerScriptId: string;
    readonly rafiAnswerLineId: string;
}

export const BANK_REPLIES: readonly BankReplyOption[] = [
    {
        choice: 'help',
        scriptId: '2.14',
        lineId: 'you-0008',
        text: "I'll help you look!",
        rafiAnswerScriptId: '2.17',
        rafiAnswerLineId: 'rafi-0005',
    },
    {
        choice: 'many',
        scriptId: '2.15',
        lineId: 'you-0009',
        text: 'How many did you lose?',
        rafiAnswerScriptId: '2.18',
        rafiAnswerLineId: 'rafi-0006',
    },
    {
        choice: 'where',
        scriptId: '2.16',
        lineId: 'you-0010',
        text: 'Where did they go?',
        rafiAnswerScriptId: '2.19',
        rafiAnswerLineId: 'rafi-0007',
    },
];

export const WAY_IN_LINES_FILE: LinesFile = {
    note: 'Part 2 (way-in) and shared solo scaffold detour (3.06), from PLAY-ORDER.md and full-script-final.md.',
    lines: WAY_IN_LINES.map((line) => ({
        id: line.id,
        speaker: line.speaker,
        intent: line.intent,
        scene: line.scriptId === '3.06' ? 'town' : 'way-in',
        everyLevel: { text: line.text },
        note: `Script ${line.scriptId}`,
    })),
};

const BY_ID = new Map<string, WayInLineSpec>(WAY_IN_LINES.map((line) => [line.id, line]));

export function lineSpecOf(id: string): WayInLineSpec | undefined {
    return BY_ID.get(id);
}

export function replyOptionOf(choice: BankReplyChoice): BankReplyOption {
    const found = BANK_REPLIES.find((r) => r.choice === choice);
    if (!found) throw new Error(`way-in: unknown bank reply choice "${choice}"`);
    return found;
}
