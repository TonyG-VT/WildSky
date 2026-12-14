// sound.useVoices replaces both the index and its resolver. Install this pair just once.
// The older root voice index contains the superseded stand-in cast.
import screen from '../../content/voice/screen/index.json';
import story from '../../content/voice/story/index.json';
import type { VoiceSource } from '../../library/rh-captions/voice.ts';
import { VOICE_INDEX_SCHEMA, type IndexedLine, type LineLevels, type VoiceIndex } from '../audio/voice-index.ts';

const clips = import.meta.glob<string>('../../content/voice/{screen,story}/clips/**/*.ogg', {
    query: '?url', import: 'default', eager: true
});
const urlOf = (file: string) => clips['../../content/voice/' + file];
export const screenClipUrls = Object.keys(screen.clips).map(file => urlOf('screen/' + file)).filter(Boolean);

// Keep each relative path tied to its own folder, including alternates and number banks.
export function combineVoices(sources: Record<string, VoiceIndex>): VoiceIndex {
    const lines: Record<string, IndexedLine> = {};
    const clips: Record<string, VoiceIndex['clips'][string]> = {};
    const numbers: Record<string, Record<string, Record<string, string>>> = {};
    for (const [folder, source] of Object.entries(sources)) {
        const path = (file: string) => folder + '/' + file;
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
    index: combineVoices({ screen: screen as unknown as VoiceIndex, story: story as unknown as VoiceIndex }),
    fileUrl: urlOf
};

export interface SpokenWords { readonly id: string; readonly speaker: string; readonly text: string }

export function speakerId(speaker: string): string {
    const key = speaker.toLowerCase().trim();
    if (key === 'boy' || key === 'skywright') return 'child';
    return key === 'captain gale' ? 'gale' : key;
}

const words = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)?.join(' ') ?? '';

// A script ID and a take ID can differ. An unambiguous exact match by speaker and
// words also finds an existing take, including a name variant. Never guess a number.
export function voiceLookup(index: VoiceIndex) {
    const byText = new Map<string, string | null>();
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
                const key = speakerId(line.speaker) + ':' + words(info.w.map(w => w[0]).join(' '));
                texts.add(key);
                byText.set(key, byText.has(key) && byText.get(key) !== id ? null : id);
            }
        }
    }
    return (line: SpokenWords): string | null => {
        const key = speakerId(line.speaker) + ':' + words(line.text);
        if (recorded.get(line.id)?.has(key)) return line.id;
        return byText.get(key) ?? null;
    };
}

export const matchingTake = voiceLookup(storyVoices.index);
const bindings = new WeakMap<VoiceSource, Map<string, SpokenWords>>();

/** Keep the script ID on the card even if the matching recording has a different ID. */
export function bindStoryLine(source: VoiceSource, line: SpokenWords): void {
    bindings.get(source)?.set(line.id, line);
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
            if (!voice || words(voice.words.map(w => w.text).join(' ')) !== words(line.text)) return null;
            return voice;
        }
    };
}
