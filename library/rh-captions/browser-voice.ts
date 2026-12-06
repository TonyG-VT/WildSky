// Tapped words without a recording can use the device's offline speech. With a timed recording,
// the reading speaker plays the word from the line's own clip in the recorded voice.
import type { VoiceSource } from './voice.ts';

/** Says one word with the browser's offline speech, or returns undefined when there is none. */
export function offlineWordSpeech(): ((word: string) => void) | undefined {
    const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return undefined;
    let voice: SpeechSynthesisVoice | null = null;
    const pick = () => {
        const local = synth.getVoices().filter((v) => v.localService && /^en[-_]/i.test(v.lang));
        voice = local.find((v) => /^Samantha/.test(v.name)) ?? local.find((v) => v.lang === 'en-US') ?? local[0] ?? null;
    };
    pick();
    synth.addEventListener?.('voiceschanged', pick);
    return (word: string) => {
        if (!voice) pick();
        if (!voice) return;                       // no offline voice: say nothing rather than use a network one
        const u = new SpeechSynthesisUtterance(word);
        u.voice = voice;
        u.rate = 0.85;
        synth.cancel();
        synth.speak(u);
    };
}

/** The same voice source, with offline speech for tapped words when it has no word voice of its own. */
export function withOfflineWords(source: VoiceSource): VoiceSource {
    if (source.word) return source;
    const word = offlineWordSpeech();
    return word ? { line: (id, level, values) => source.line(id, level, values), word } : source;
}
