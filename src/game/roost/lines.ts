// The roost's spoken lines for the captions and the voices: the story room's lines files (content/lines/roost.lines.json
// and roost-story.lines.json, format story-room/lines@1) turned into the captions' lines format (Riverheart's, which the
// shell's captions read: rh-reading-lines@1.0.0), and the voices job's stand-in recordings (content/voice/index.json and
// its clips; content/voice/STAND-IN.md: they are stand-ins until the user picks the voices). Aetherwild's captions have
// one level (the design, part 14), so every line is written once for every level.
import voiceIndex from '../../../content/voice/index.json';
import roostLines from '../../../content/lines/roost.lines.json';
import roostStoryLines from '../../../content/lines/roost-story.lines.json';

interface StoryLine {
    readonly id: string;
    readonly speaker: string;
    readonly intent?: string;
    readonly scene?: string;
    readonly text: string;
}

/** A story-room lines file as a captions lines file (one text for every level). */
export function asCaptionLines(file: { readonly lines: readonly StoryLine[] }): { lines: unknown[] } {
    return {
        lines: file.lines.map((l) => ({
            id: l.id,
            speaker: l.speaker,
            intent: l.intent ?? 'talk',
            ...(l.scene ? { scene: l.scene } : {}),
            everyLevel: { text: l.text }
        }))
    };
}

export const ROOST_LINES = asCaptionLines(roostLines as unknown as { lines: StoryLine[] });
export const ROOST_STORY_LINES = asCaptionLines(roostStoryLines as unknown as { lines: StoryLine[] });
export const VOICE_INDEX = voiceIndex as unknown;

/** Every recording in the build, by its file in the voice index. */
const FILES = import.meta.glob('../../../content/voice/clips/**/*.ogg', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export function voiceFileUrl(file: string): string | undefined {
    return FILES[`../../../content/voice/${file}`];
}

/** The speakers' names on the caption card (the child's lines show no name: the child is the player). */
export const SPEAKER_NAMES: Readonly<Record<string, string>> = { rafi: 'Rafi', tassel: 'Tassel' };

/** The numbers a numbered line is said with (its slots are N and n). */
export function numberValues(n: number | null | undefined): Record<string, number> | undefined {
    return typeof n === 'number' ? { N: n, n } : undefined;
}
