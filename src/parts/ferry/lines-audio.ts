// The base join registers only the screen index. Keep that reader (including all nine name
// cards) available during the ride. The shared lane can fold these 45 files into its index.
import screen from '../../../content/voice/screen/index.json';
import story from '../../../content/voice/story/index.json';
import ferry from './lines-voices/index.json';
import type { Sound } from '../../audio/sound.ts';

const screenUrls = import.meta.glob<string>('/content/voice/screen/clips/**/*.ogg', { query: '?url', import: 'default', eager: true });
const storyUrls = import.meta.glob<string>('/content/voice/story/clips/**/*.ogg', { query: '?url', import: 'default', eager: true });
const ferryUrls = import.meta.glob<string>('./lines-voices/*.ogg', { query: '?url', import: 'default', eager: true });

function sharedUrl(file: string) {
    return screenUrls[`/content/voice/screen/${file}`] ?? storyUrls[`/content/voice/story/${file}`];
}

export function useFerryVoices(sound: Sound): () => void {
    const lines = sound.report().voiceIndex.lines;
    const shared = {
        schema: screen.schema,
        lines: { ...screen.lines, ...story.lines },
        clips: { ...screen.clips, ...story.clips },
        numbers: { ...screen.numbers, ...story.numbers }
    };
    // Never replace an unknown lookup installed by the host.
    const original = lines === Object.keys(screen.lines).length ? screen :
        lines === Object.keys(shared.lines).length ? shared : null;
    if (!original) return () => {};

    // Newly supplied story takes win. The local folder has no stale 1.12 take.
    const combined = {
        ...shared, lines: { ...ferry.lines, ...shared.lines }, clips: { ...ferry.clips, ...shared.clips }
    };
    sound.useVoices({
        index: combined,
        fileUrl: file => sharedUrl(file) ?? ferryUrls[`./lines-voices/${file}`]
    });
    for (const url of Object.values(ferryUrls)) void sound.prefetch(url);
    return () => {
        if (sound.report().voiceIndex.lines === Object.keys(combined.lines).length) {
            sound.useVoices({ index: original, fileUrl: sharedUrl });
        }
    };
}
