// The game's sound, for the page: the mixer (./mixer.ts, the game's copy of rh-sound-mixer@1.0.0's, which says
// when a sound has ended) with the menu's three volumes and its Sound switch on top, the recorded voices for
// the caption speaker (the recording made for the look the child picked, where there is one), and each
// button saying its own word.
//
// How the parts of the game use it (src/main.ts hands it over as `shell.sound`):
//   shell.sound.play(url, 'sound')                 a sound now (the menu's own sounds; not on the game clock)
//   shell.sound.clip(url, 'music', { loop: true }) a sound on the game clock: pause, speed and a jump reach it;
//                                                  a loop plays until its handle is cancelled
//   shell.sound.useVoices({ index, fileUrl })      the voice index (format aetherwild/voice-index/1) and where its files are
//   shell.sound.off()                              true when play should use its sound-off version
//
// Volumes, by kind: music goes through the mixer's own music volume (setMusicVolume); voices and sounds
// are scaled here, and a change reaches what is already playing (a sound that ended is let go of). The Sound
// switch mutes the whole mix.
// A bot's run is silent (audible false) but still reads the voice's lengths and word timings, so captions
// keep the voice's pace.
//
// Made from Riverheart's src/audio/sound.ts (build/b9-10): its voice source for the reading speaker
// (one voice at a time, ducking under it, a clock speed outside 0.5 to 2 is silent), cut down to what the
// shell needs. The game's own sounds (cues, beds, footsteps) are other lanes'.
import type { ClipHandle, GameClock } from '../../library/rh-game-clock/index.ts';
import type { ReadingLevel } from '../../library/rh-reading-lines/reading-levels.ts';
import type { LineVoice, VoiceSource } from '../../library/rh-captions/voice.ts';
import { createMixer, type Bus, type MixTaps, type Mixer, type MixerReport, type Playing } from './mixer.ts';
import { DEFAULT_SETTINGS, soundIsOff, type Settings } from '../core/settings.ts';
import { volumeGain } from '../core/volume.ts';
import { EMPTY_VOICE_INDEX, checkVoiceIndex, pickClip, wordsOf, type VoiceIndex } from './voice-index.ts';

export type SoundKind = 'music' | 'voice' | 'sound';

export interface PlayOptions {
    /** Start at this audio time (seconds) when lining up preloaded recordings. */
    readonly at?: number;
    /** The mixer's bus. Default: voice for a voice, beds for music, effects for a sound. */
    readonly bus?: Bus;
    readonly loop?: boolean;
    /** The sound's own level, from 0 to 1 (the menu's volume goes on top). */
    readonly gain?: number;
    /** Seconds into the recording to start from. */
    readonly offset?: number;
    readonly fadeIn?: number;
    readonly pan?: number;
    readonly route?: (gain: GainNode, bus: AudioNode) => () => void;
    readonly span?: number;
    /** The browser source ended. A cancelled source also ends, so the caller owns its identity. */
    readonly ended?: () => void;
    /** The runner's one foreground voice lowers the rest of the mix. */
    readonly duck?: boolean;
    readonly highpass?: number;
    /** Playing speed for a small change of pitch (the cue table's variety); on the game clock it rides on the clock's speed. */
    readonly rate?: number;
    /** A name for the log. */
    readonly what?: string;
}

export interface LoopHandle {
    /** The loop's own level now (the menu's Sounds volume goes on top). */
    gain(): number;
    setGain(gain: number, seconds?: number): void;
    stop(seconds?: number): void;
}

export interface SoundHandle {
    stop(seconds?: number): void;
    /** Changes the sound's own level (the menu's volume stays on top). */
    setGain(gain: number, seconds?: number, at?: number): void;
}

/** A recorded voice starting or stopping, for whoever moves a mouth with it. */
export interface VoiceEvent {
    /** Who speaks: the line's speaker in the voice index. */
    readonly speaker: string;
    readonly line: string;
    /** The recording, by its file in the voice index. */
    readonly file: string;
    /** Where in the recording it starts, in ms; null when it has stopped. */
    readonly at: number | null;
}

export interface Voices {
    /** The voice index, as read from its file (it is checked before any line plays from it). */
    readonly index: unknown;
    /** The address the page fetches a recording from, by its file in the index; undefined when it isn't in this build. */
    fileUrl(file: string): string | undefined;
}

export interface SoundReport extends MixerReport {
    /** The menu's settings as the sound has them. */
    readonly volumes: { readonly music: number; readonly voices: number; readonly sounds: number };
    readonly switchOn: boolean;
    /** True when play should use its sound-off version. */
    readonly off: boolean;
    /** Lines said with no recording to play, each once, with why. */
    readonly misses: readonly string[];
    /** Reading aloud is on (the menu's switch): voice A says the words on screen. */
    readonly readAloud: boolean;
    /** The voice index in use: how many lines it has, and its problems when it was refused. */
    readonly voiceIndex: { readonly lines: number; readonly problems: readonly string[] };
    /** Every button word said, oldest first, and how: its recording or the device's own speech. */
    readonly said: ReadonlyArray<{ readonly id: string; readonly how: 'recording' | 'device' | 'silent' }>;
    /** Voices and sounds playing now that a volume change reaches (one that ended, or was stopped, is let go of). */
    readonly live: number;
}

export interface Sound {
    /** The recorded voices, for the caption speaker. */
    readonly voice: VoiceSource;
    /** Starts the sound: call it from the first tap or key (browsers hold sound back until then). */
    wake(): void;
    running(): boolean;
    /** Freezes the sound where it is, for a hidden page (the mixer's suspend); wake() carries on. */
    suspend(): void;
    /** Calls back each time the sound starts running (after the first tap, or a wake after a suspend). */
    onRunning(listener: () => void): void;
    /** The mix's own points, for a film's layer measurements (the mixer's taps); null before the sound starts. */
    taps(): MixTaps | null;
    /** Puts the menu's settings on the mix: the Sound switch and the three volumes. */
    apply(settings: Settings): void;
    /** True when play should use its sound-off version (src/core/settings.ts soundIsOff). */
    off(): boolean;
    /** Reads and decodes a recording (each address once). Null when it can't be played. */
    load(url: string): Promise<AudioBuffer | null>;
    /** Reads a recording's bytes ahead (behind the title), so playing it later needs no network. */
    prefetch(url: string): Promise<boolean>;
    /** Schedule a decoded recording and its gain on the same audio clock. */
    audioTime(): number;
    start(buffer: AudioBuffer, kind: SoundKind, options: PlayOptions): SoundHandle | null;
    /** Plays a recording now, off the game clock (the menu's own sounds). Null while sound isn't running. */
    play(url: string, kind: SoundKind, options?: PlayOptions): Promise<SoundHandle | null>;
    /** Plays a recording on the game clock: pause, speed, a jump and a rewind reach it. */
    clip(url: string, kind: SoundKind, options?: PlayOptions & { readonly clock?: GameClock; readonly duration?: number }): Promise<ClipHandle | null>;
    /**
     * A loop on the game clock whose level can change as it plays (a place's bed fading with distance): pause, a jump
     * and the menu reach it; setGain glides; stop fades out and lets it go.
     */
    loop(url: string, kind: SoundKind, options?: PlayOptions): Promise<LoopHandle | null>;
    /** The voice index and where its files are. Returns its problems: an index with any is not used. */
    useVoices(voices: Voices): string[];
    /**
     * A word on screen said in voice A, only while reading aloud is on (the owner: off until a parent turns it on):
     * its recording (`line`, a voice line in content/lines/screens.lines.json, in the voice index); with none, the
     * device's own offline speech, and the miss is logged. With reading off it says nothing and logs nothing.
     */
    sayWord(line: string | null, text: string): void;
    /** The soft screen tap, on the effects bus, off the game clock (the cue table's "screen-tap"). */
    tap(): void;
    /** Where tap() and the game's sound cues play from (src/audio/cues.ts). */
    useCues(play: (command: string) => void): void;
    /** Tells `listener` each time a recorded voice starts or stops. Returns the function that stops telling it. */
    onVoice(listener: (event: VoiceEvent) => void): () => void;
    report(): SoundReport;
}

export interface SoundOptions {
    readonly clock: GameClock;
    /** False for a bot's run: nothing is decoded or played, but the voice's timings are still used. Default true. */
    readonly audible?: boolean;
    readonly onError?: (message: string) => void;
    /** For tests: the mixer to use. */
    readonly mixer?: Mixer;
    /** For tests: the device's speech. Default: the browser's offline speech, or none. */
    readonly speak?: ((text: string, volume: number) => boolean) | null;
    /** The look the child picked (the save's), so a line recorded for each look plays that look's recording. */
    readonly look?: () => string | null;
}

/** The clock speeds a recording can play at and still sound like itself; faster or slower is a bot or a skip: silent. */
export const canHear = (rate: number): boolean => rate >= 0.5 && rate <= 2;
const DEFAULT_BUS: Readonly<Record<SoundKind, Bus>> = { voice: 'voice', music: 'beds', sound: 'effects' };
/** The speaker of the plain voice's lines (voice A): it plays only while reading aloud is on. */
export const READ_ALOUD_SPEAKER = 'voice';
/** The caption level every line plays at: Aetherwild's captions have one level (the design, part 14). */
export const LINE_LEVEL: ReadingLevel = 'early';
/** How long a looping sound's span on the game clock is: about 31 years, so it plays until it is cancelled. */
export const LOOP_SPAN_MS = 1e12;

/** The browser's offline speech (a local voice only: never one that calls a server), or null when there is none. */
export function offlineSpeech(): ((text: string, volume: number) => boolean) | null {
    const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null;
    let voice: SpeechSynthesisVoice | null = null;
    const pick = (): void => {
        const local = synth.getVoices().filter((v) => v.localService && /^en[-_]/i.test(v.lang));
        voice = local.find((v) => /^Samantha/.test(v.name)) ?? local.find((v) => v.lang === 'en-US') ?? local[0] ?? null;
    };
    pick();
    synth.addEventListener?.('voiceschanged', pick);
    return (text, volume) => {
        if (!voice) pick();
        if (!voice) return false;
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.rate = 0.9;
        u.volume = Math.max(0, Math.min(1, volume));
        synth.cancel();
        synth.speak(u);
        return true;
    };
}

export function createSound(options: SoundOptions): Sound {
    const { clock } = options;
    const audible = options.audible ?? true;
    const onError = options.onError;
    const mixer = options.mixer ?? createMixer(onError);
    const speak = options.speak === undefined ? offlineSpeech() : options.speak;
    const look = (): string | null => options.look?.() ?? null;
    let settings: Settings = DEFAULT_SETTINGS;
    let index: VoiceIndex = EMPTY_VOICE_INDEX;
    let indexProblems: string[] = [];
    let fileUrl: (file: string) => string | undefined = () => undefined;
    const misses: string[] = [];
    const said: Array<{ id: string; how: 'recording' | 'device' | 'silent' }> = [];
    const plays = new Map<string, number>();
    const voiceListeners = new Set<(event: VoiceEvent) => void>();
    let cuePlay: ((command: string) => void) | null = null;
    const waiting: Array<() => void> = [];
    mixer.onRunning(() => { for (const go of waiting.splice(0)) go(); });

    // What plays now that a volume change must reach: voices and sounds (music is the mixer's own volume).
    interface Live { readonly kind: SoundKind; base: number; readonly playing: Playing }
    const live = new Set<Live>();
    const kindGain = (kind: SoundKind): number => (kind === 'voice' ? volumeGain(settings.voices) : kind === 'sound' ? volumeGain(settings.sounds) : 1);

    function miss(why: string): void {
        if (!misses.includes(why)) misses.push(why);
    }
    function tell(event: VoiceEvent): void {
        for (const l of [...voiceListeners]) {
            try { l(event); } catch (err) { onError?.(`sound: ${err instanceof Error ? err.message : String(err)}`); }
        }
    }

    /** Starts a buffer on the mixer with the menu's volume for its kind on top, and keeps it where a volume change reaches it. */
    function start(buffer: AudioBuffer, kind: SoundKind, o: PlayOptions): SoundHandle | null {
        const base = o.gain ?? 1;
        let entry: Live | null = null;
        const playing = mixer.play(buffer, {
            bus: o.bus ?? DEFAULT_BUS[kind], loop: o.loop ?? false, gain: base * kindGain(kind), music: kind === 'music',
            ...(o.at === undefined ? {} : { at: o.at }),
            ...(o.route ? { route: o.route } : {}), ...(o.span === undefined ? {} : { span: o.span }),
            ...(o.offset === undefined ? {} : { offset: o.offset }), ...(o.rate === undefined ? {} : { rate: o.rate }),
            ...(o.fadeIn === undefined ? {} : { fadeIn: o.fadeIn }), ...(o.pan === undefined ? {} : { pan: o.pan }),
            ...(o.highpass === undefined ? {} : { highpass: o.highpass }), ...(o.what === undefined ? {} : { what: o.what }),
            // a sound that ends by itself is let go of, so later volume changes visit only what still plays
            onEnded: () => {
                if (entry) live.delete(entry);
                if (o.duck) mixer.speaking(false);
                o.ended?.();
            }
        });
        if (!playing) return null;
        if (o.duck) mixer.speaking(true);
        entry = { kind, base, playing };
        if (kind !== 'music') live.add(entry);
        return {
            stop(seconds) { if (entry) live.delete(entry); playing.stop(seconds); },
            setGain(gain, seconds, at) { if (entry) entry.base = gain; playing.setGain(gain * kindGain(kind), seconds, at); }
        };
    }

    const voice: VoiceSource = {
        async line(lineId: string, level: ReadingLevel, values: Readonly<Record<string, number>>): Promise<LineVoice | null> {
            // a line said again and again plays its takes in turn
            // the plain voice reads the screen only while reading aloud is on: a time card shows silently otherwise
            // (Gemini's check of the plan, item 1: src/parts/card.ts says its line through the captions)
            if (index.lines[lineId]?.speaker === READ_ALOUD_SPEAKER && !settings.readAloud) return null;
            const take = plays.get(lineId) ?? 0;
            plays.set(lineId, take + 1);
            const picked = pickClip(index, lineId, level, values, take, look());
            if ('missing' in picked) { miss(picked.missing); return null; }
            const file = picked.file;
            const info = index.clips[file];
            const url = fileUrl(file);
            if (!info || !url) { miss(`${lineId}: ${file} is not in this build`); return null; }
            const buffer = audible ? await mixer.load(url) : null;
            const speaker = index.lines[lineId]?.speaker ?? '';
            let handle: SoundHandle | null = null;
            let told = false;
            const stop = (): void => {
                if (told) { told = false; tell({ speaker, line: lineId, file, at: null }); }
                if (!handle) return;
                handle.stop(0.03);
                handle = null;
                mixer.speaking(false);
            };
            return {
                duration: info.d,
                words: wordsOf(info),
                play(offsetMs, rate) {
                    stop();
                    told = true;
                    tell({ speaker, line: lineId, file, at: offsetMs });
                    if (!buffer || !canHear(rate)) return;
                    handle = start(buffer, 'voice', { offset: offsetMs / 1000, rate, what: lineId });
                    if (handle) mixer.speaking(true);
                },
                stop
            };
        }
    };

    const sound: Sound = {
        voice,
        wake() {
            if (audible) mixer.wake();
        },
        running: () => mixer.running(),
        suspend() { if (audible) mixer.suspend(); },
        onRunning(listener) { mixer.onRunning(listener); },
        taps: () => (audible ? mixer.taps() : null),
        apply(next) {
            settings = next;
            mixer.setMuted(!next.sound);
            mixer.setMusicVolume(volumeGain(next.music));
            for (const entry of live) entry.playing.setGain(entry.base * kindGain(entry.kind), 0.05);
        },
        off: () => soundIsOff(settings, audible && mixer.running()),
        load: (url) => (audible ? mixer.load(url) : Promise.resolve(null)),
        prefetch: (url) => (audible ? mixer.prefetch(url) : Promise.resolve(false)),
        audioTime: () => mixer.audioTime(),
        start: (buffer, kind, o) => audible ? start(buffer, kind, o) : null,
        async play(url, kind, o = {}) {
            if (!audible) return null;
            const buffer = await mixer.load(url);
            return buffer ? start(buffer, kind, o) : null;
        },
        async clip(url, kind, o = {}) {
            const on = o.clock ?? clock;
            const buffer = audible ? await mixer.load(url) : null;
            // a small change of pitch plays the recording a little faster or slower: its length on the clock follows
            const own = o.rate ?? 1;
            // the recording's length in game ms
            const length = o.duration ?? (buffer ? (buffer.duration * 1000) / own : 0);
            if (!(length > 0)) { miss(`${url}: no length, so it can't play on the clock`); return null; }
            let handle: SoundHandle | null = null;
            return on.clip({
                // a loop lasts until its handle is cancelled, not one time through the recording
                duration: o.loop ? LOOP_SPAN_MS : length,
                play(offsetMs, rate) {
                    handle?.stop(0.03);
                    // a loop picks up where it is within the recording, however many times it has gone round
                    const at = o.loop ? offsetMs % length : offsetMs;
                    handle = buffer && canHear(rate) ? start(buffer, kind, { ...o, offset: (at * own) / 1000, rate: rate * own }) : null;
                },
                stop() {
                    handle?.stop(0.03);
                    handle = null;
                }
            }, { label: `sound: ${o.what ?? url}` });
        },
        async loop(url, kind, o = {}) {
            const buffer = audible ? await mixer.load(url) : null;
            const length = buffer ? buffer.duration * 1000 : 0;
            if (!buffer || !(length > 0)) { if (audible) miss(`${url}: no length, so it can't loop on the clock`); return null; }
            let level = o.gain ?? 1;
            let handle: SoundHandle | null = null;
            const clip = clock.clip({
                duration: LOOP_SPAN_MS,
                play(offsetMs, rate) {
                    handle?.stop(0.03);
                    handle = canHear(rate) ? start(buffer, kind, { ...o, loop: true, gain: level, offset: (offsetMs % length) / 1000, rate, fadeIn: o.fadeIn ?? 0.3 }) : null;
                },
                stop() { handle?.stop(0.03); handle = null; }
            }, { label: `sound: ${o.what ?? url}` });
            return {
                gain: () => level,
                setGain(next, seconds = 0.5) { level = next; handle?.setGain(next, seconds); },
                stop(seconds = 1) { handle?.stop(seconds); handle = null; clip.cancel({ forever: true }); }
            };
        },
        useVoices(voices) {
            const problems = checkVoiceIndex(voices.index);
            indexProblems = problems;
            if (problems.length > 0) {
                onError?.(`sound: the voice index can't be used (${problems.length} problems; the first: ${problems[0]})`);
                return problems;
            }
            index = voices.index as VoiceIndex;
            fileUrl = (file) => voices.fileUrl(file);
            return [];
        },
        sayWord(line, text) {
            if (!settings.readAloud) return;
            const id = line ?? text;
            if (!audible || !settings.sound) { said.push({ id, how: 'silent' }); return; }
            const picked = line ? pickClip(index, line, LINE_LEVEL, {}, 0, look()) : { missing: `${text}: no voice line` };
            const url = 'file' in picked ? fileUrl(picked.file) : undefined;
            if (url) {
                said.push({ id, how: 'recording' });
                // a word read aloud is speech: the beds and the music dip under it as under any voice, while it plays
                const go = (): void => {
                    void mixer.load(url).then((buffer) => {
                        if (buffer && start(buffer, 'voice', { what: line ?? text, ended: () => mixer.speaking(false) })) mixer.speaking(true);
                    });
                };
                if (mixer.running()) { go(); return; }
                // the first tap wakes the sound, which starts a moment later: wait for it rather than use the device's voice
                waiting.push(go);
                return;
            }
            miss('missing' in picked ? `read aloud: ${picked.missing}` : `read aloud: ${id} is not in this build`);
            const spoke = speak?.(text, Math.min(1, volumeGain(settings.voices))) ?? false;
            said.push({ id, how: spoke ? 'device' : 'silent' });
        },
        tap() { if (audible) cuePlay?.('screen-tap'); },
        useCues(play) { cuePlay = play; },
        onVoice(listener) {
            voiceListeners.add(listener);
            return () => { voiceListeners.delete(listener); };
        },
        report() {
            return {
                ...mixer.report(),
                volumes: { music: settings.music, voices: settings.voices, sounds: settings.sounds },
                switchOn: settings.sound,
                off: sound.off(),
                misses: [...misses],
                readAloud: settings.readAloud,
                voiceIndex: { lines: Object.keys(index.lines).length, problems: [...indexProblems] },
                said: [...said],
                live: live.size
            };
        }
    };
    return sound;
}
