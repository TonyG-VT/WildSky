// sound.useVoices replaces both the index and its resolver. Install this pair just once.
// The earlier root index uses a stand-in cast. The lines lane replaces it
// with the approved recordings and sets standIn to false.
import opening from '../../content/voice/index.json';
import screen from '../../content/voice/screen/index.json';
import story from '../../content/voice/story/index.json';
import type { VoiceSource } from '../../library/rh-captions/voice.ts';
import type { LinesFile } from '../../library/rh-reading-lines/types.ts';
import { VOICE_INDEX_SCHEMA, type IndexedLine, type LineLevels, type VoiceIndex } from '../audio/voice-index.ts';
import type { Captions } from '../captions/captions.ts';

const clips = import.meta.glob<string>('../../content/voice/{screen,story}/clips/**/*.ogg', {
    query: '?url', import: 'default', eager: true
});
const openingClips: Record<string, string> = opening.standIn === false ? import.meta.glob<string>(
    '../../content/voice/clips/**/*.ogg', { query: '?url', import: 'default', eager: true }
) : {};
const urlOf = (file: string) => clips['../../content/voice/' + file] ?? openingClips['../../content/voice/' + file];
export const screenClipUrls = Object.keys(screen.clips).map(file => urlOf('screen/' + file)).filter(Boolean);

// Keep each relative path tied to its own folder, including alternates and number banks.
export function combineVoices(sources: Record<string, VoiceIndex>): VoiceIndex {
    const lines: Record<string, IndexedLine> = {};
    const clips: Record<string, VoiceIndex['clips'][string]> = {};
    const numbers: Record<string, Record<string, Record<string, string>>> = {};
    for (const [folder, source] of Object.entries(sources)) {
        const path = (file: string) => folder ? folder + '/' + file : file;
        const levels = (entries: LineLevels): LineLevels => Object.fromEntries(
            Object.entries(entries).map(([level, entry]) => [level, typeof entry === 'string' ? entry : {
                ...entry, clips: entry.clips.map(clip => ({ ...clip, f: path(clip.f) }))
            }])
        );
        for (const [file, data] of Object.entries(source.clips)) clips[path(file)] = data;
        for (const [id, line] of Object.entries(source.lines)) {
            const alt = line.alt && Object.fromEntries(Object.entries(line.alt).map(([look, item]) => [look, { levels: levels(item.levels) }]));
            lines[id] ??= { speaker: line.speaker, levels: levels(line.levels), ...(alt && { alt }) };
        }
        for (const [who, reads] of Object.entries(source.numbers)) {
            for (const [read, bank] of Object.entries(reads)) {
                const target = (numbers[who] ??= {})[read] ??= {};
                for (const [n, file] of Object.entries(bank)) target[n] ??= path(file);
            }
        }
    }
    return { schema: VOICE_INDEX_SCHEMA, clips, lines, numbers };
}

export const storyVoices = {
    index: combineVoices({
        screen: screen as unknown as VoiceIndex,
        ...(opening.standIn === false ? { '': opening as unknown as VoiceIndex } : {}),
        story: story as unknown as VoiceIndex,
    }),
    fileUrl: urlOf
};

export interface SpokenWords { readonly id: string; readonly speaker: string; readonly text: string }

export function speakerId(speaker: string): string {
    const key = speaker.toLowerCase().trim();
    if (key === 'boy' || key === 'skywright' || key === 'you') return 'child';
    return key === 'captain gale' ? 'gale' : key;
}

const words = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)?.join(' ') ?? '';

function spokenKey(speaker: string, text: string) {
    const who = speakerId(speaker);
    // Screen labels can omit a final stop. Keep the roost's counted, uncertain
    // and certain readings of each number ("Three.", "Three?", "Three!") apart.
    const phrase = who === 'voice' ? words(text)
        : text.trim().toLowerCase().replace(/[’‘]/g, "'").replaceAll('…', '...').replace(/\s+/g, ' ');
    return who + ':' + phrase;
}

// The caption library needs an alphanumeric start. The last two IDs are
// different performances of the same Tassel hint at the roost and mill.
const aliases = new Map([
    ['plus-0', '+0'], ['plus-707', '+707'],
    ['tassel-0039', '4.T12'], ['tassel-0094', '6.T46'],
]);

// A script ID and a take ID can differ. An unambiguous exact match by speaker and
// words also finds an existing take, including a name variant. Never guess a number.
export function voiceLookup(index: VoiceIndex) {
    const byText = new Map<string, { id: string; file: string } | null>();
    const recorded = new Map<string, Set<string>>();
    for (const [id, line] of Object.entries(index.lines)) {
        const texts = new Set<string>();
        recorded.set(id, texts);
        const versions = [line.levels, ...Object.values(line.alt ?? {}).map(alt => alt.levels)];
        for (const entry of versions.flatMap(levels => Object.values(levels))) {
            if (typeof entry === 'string') continue;
            for (const clip of entry.clips) {
                const info = index.clips[clip.f];
                if (!info) continue;
                const key = spokenKey(line.speaker, info.w.map(w => w[0]).join(' '));
                texts.add(key);
                // An alias can point to the same file under several script IDs.
                // Only infer literal takes. Slots require explicit values.
                if (entry.slots?.length || entry.clips.length !== 1) continue;
                const match = byText.get(key);
                if (match === undefined) byText.set(key, { id, file: clip.f });
                else if (match?.file !== clip.f) byText.set(key, null);
            }
        }
    }
    return (line: SpokenWords): string | null => {
        const key = spokenKey(line.speaker, line.text);
        if (recorded.get(line.id)?.has(key)) return line.id;
        const alias = aliases.get(line.id);
        if (alias && recorded.get(alias)?.has(key)) return alias;
        return byText.get(key)?.id ?? null;
    };
}

export const matchingTake = voiceLookup(storyVoices.index);
const bindings = new WeakMap<VoiceSource, Map<string, SpokenWords>>();

/** Keep the script ID on the card even if the matching recording has a different ID. */
export function bindStoryLine(source: VoiceSource, line: SpokenWords): void {
    bindings.get(source)?.set(line.id, line);
}

/** Parts that call captions.add directly can use local IDs for each reply or
 * number. Bind only validated, literal story captions to the shared recordings. */
export function bindStoryCaptions(captions: Pick<Captions, 'add'>, source: VoiceSource): void {
    const lines = bindings.get(source);
    if (!lines) return;
    const add = captions.add.bind(captions);
    captions.add = (file, name) => {
        const issues = add(file, name);
        if (issues.length) return issues;
        for (const row of (file as LinesFile).lines) {
            lines.delete(row.id);
            const text = row.everyLevel?.text;
            if (row.intent !== 'story' || typeof text !== 'string' || text.includes('{')) continue;
            const line = { id: row.id, speaker: row.speaker, text };
            // Retain a stale indexed ID to suppress the superseded take. Unknown
            // generated IDs with no recording need no second entry here.
            if (storyVoices.index.lines[row.id] || matchingTake(line)) lines.set(row.id, line);
        }
        return issues;
    };
}

/** Validate the actual take selected by the mixer — including the look, slots and
 * take rotation. If edited words have no recording, let the caption time itself. */
export function storyVoiceSource(source: VoiceSource): VoiceSource {
    const lines = new Map<string, SpokenWords>();
    bindings.set(source, lines);
    return {
        ...(source.word && { word: source.word.bind(source) }),
        async line(id, level, values) {
            const line = lines.get(id);
            if (!line) return source.line(id, level, values);
            const take = matchingTake(line);
            if (!take) return null;
            const voice = await source.line(take, level, values);
            if (!voice || spokenKey(line.speaker, voice.words.map(w => w.text).join(' ')) !== spokenKey(line.speaker, line.text)) return null;
            return voice;
        }
    };
}
