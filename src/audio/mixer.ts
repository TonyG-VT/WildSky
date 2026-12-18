// The sound mixer, made from rh-sound-mixer@1.0.0 (library/rh-sound-mixer/mixer.ts). Changed here: a sound can
// say when it has ended (PlayOptions.onEnded, from the browser's "ended"), so the game lets go of a sound that
// finished by itself. Starts and gain changes can also share a future audio time for a musical downbeat.
//
// One Web Audio graph mixes four buses. Voice, effects, beds and the outdoor beds all run into the master.
// The outdoor beds are muffled while the listener is indoors (setIndoors).
// A limiter, trim and final guard keep peaks at least 1.1 dB below full scale (masterChain).
// While a voice speaks, beds drop in level and effects drop a little less so the words stay clear.
// Background music and short musical cues marked `music: true` share a music volume control
// (setMusicVolume) on their way into their respective buses.
//
// Chrome lets a page play sound only after the person has clicked or pressed a key on it, so the
// graph is made on that first touch (`wake`). Before it, nothing plays and nothing is asked of the
// browser. Recordings can be read and decoded before it, so the first line isn't late.
//
// Each successful read keeps the recording's bytes in memory (`prefetch`). Later calls can use those bytes
// even on a server that asks the browser to revalidate cached files. This avoids a network round trip
// when playback starts.
//
// The game clock decides when to start and stop a sound. It calls `play` and the returned `stop`.
// Fades run on the audio clock.

export type Bus = 'voice' | 'effects' | 'beds' | 'outdoors';

export interface PlayOptions {
    readonly bus: Bus;
    /** Absolute audio time in seconds. Defaults to now. */
    readonly at?: number;
    /** Seconds into the recording to start from (default 0). */
    readonly offset?: number;
    /** Playing speed (default 1). */
    readonly rate?: number;
    readonly loop?: boolean;
    /** How loud, from 0 to 1 (default 1). */
    readonly gain?: number;
    /** Seconds to fade in over (default: a few ms, so nothing clicks). */
    readonly fadeIn?: number;
    /** Where it sits, from -1 (left) to 1 (right). Left out: the middle, with no panner at all. */
    readonly pan?: number;
    /** Optional spatial filter between this source's gain and its bus. */
    readonly route?: (gain: GainNode, bus: AudioNode) => () => void;
    /** Number of source seconds to play from the offset. */
    readonly span?: number;
    /** Rolls off everything below this many Hz (24 dB an octave: two flat high-pass stages). Left out: no filter. */
    readonly highpass?: number;
    /** A name for the log (the line's or the sound's id). */
    readonly what?: string;
    /** Route music through the music volume control for this bus (setMusicVolume). */
    readonly music?: boolean;
    /** Called once when the sound has ended: by itself, or after a stop. */
    readonly onEnded?: () => void;
}

export interface Playing {
    /** Goes silent, fading over `seconds` (default: a few ms). */
    stop(seconds?: number): void;
    /** Changes how loud it is, gliding over `seconds`. */
    setGain(gain: number, seconds?: number, at?: number): void;
    /** Moves it left or right (-1 to 1), gliding over `seconds`. Only a sound started with a `pan` can move. */
    setPan(pan: number, seconds?: number): void;
}

export interface MixerReport {
    /** True once the browser lets the page play sound. */
    readonly running: boolean;
    /** Recordings whose bytes are in memory, and how many bytes that is. */
    readonly inMemory: { readonly files: number; readonly bytes: number };
    /** Every sound started so far, oldest first: what it was, its bus, when on the audio clock, and its high-pass if it had one. */
    readonly started: ReadonlyArray<{ readonly what: string; readonly bus: Bus; readonly at: number; readonly highpass?: number }>;
    /** How loud the output is right now, from 0 (silence) to 1. */
    readonly level: number;
    /** True while the output is muted (setMuted). Playback continues in silence. */
    readonly muted: boolean;
    /** True while the outdoor beds are muffled for an indoor listener (setIndoors). */
    readonly indoors: boolean;
    /** The music's own volume (setMusicVolume): 1 leaves it at its levels, 0 is off. */
    readonly music: number;
}

// Keep the existing started[] objects stable for the studio player. This
// separate view reports actual Web Audio sources, including pause restarts.
interface Playback {
    serial: number;
    id: string;
    recording: string;
    origin: string;
    bus: Bus;
    loop: boolean;
    start: number;
    stop: number | null;
    level: number;
    maxLevel: number;
}

export interface MixTaps {
    /** Audio seconds. Levels are linear RMS, sampled when read and at source end. */
    readonly playback?: (after?: number) => {
        cursor: number;
        active: Playback[];
        ended: Playback[];
    };
    readonly master: AudioNode;
    readonly voice: AudioNode;
    readonly effects: AudioNode;
    readonly music: AudioNode;
    readonly outdoors: AudioNode;
    readonly beds: AudioNode;
    /** The beds bus and the outdoor beds together after their dip under speech, as they enter the limiter. */
    readonly ducked: AudioNode;
}

export interface Mixer {
    running(): boolean;
    /** Web Audio seconds, for scheduling ramps and sources together. */
    audioTime(): number;
    /** Call from a click or a key press: starts the sound, or wakes it again. */
    wake(): void;
    /** Calls back each time the sound starts running. */
    onRunning(listener: () => void): void;
    /**
     * Freezes the audio clock (AudioContext.suspend): every playing sound stops where it is, no gain is touched.
     * For a hidden page; the next wake() carries on from the same audio time.
     */
    suspend(): void;
    /**
     * The mix's own points, for a film that measures each layer before the shared limiter (the build-checks skill):
     * the master as it goes to the speakers, the voices, the effects after their dip under speech, the music after its
     * volume, the outdoor beds and the beds bus. Null until the sound has started. Read only: connect, never change.
     */
    taps(): MixTaps | null;
    /** Reads and decodes a recording. The same address is read once. Null if it can't be played. */
    load(url: string): Promise<AudioBuffer | null>;
    /** Reads a recording's bytes ahead, so playing it later needs no network. True once they're in memory. */
    prefetch(url: string): Promise<boolean>;
    /** Whether a recording's bytes are in memory. */
    has(url: string): boolean;
    /** Starts a recording now. Null while sound isn't running. */
    play(buffer: AudioBuffer, options: PlayOptions): Playing | null;
    /** Tells the mixer a voice started or stopped speaking: the beds sit lower while any voice speaks. */
    speaking(on: boolean): void;
    /**
     * When the listener is indoors, the outdoor beds (bus 'outdoors') become softer and lose high frequencies.
     * Outdoors they return to their usual level and tone. Both changes take INDOORS.glide seconds.
     */
    setIndoors(indoors: boolean): void;
    /**
     * Silences the output when true and restores it when false. Each change takes MUTE_GLIDE seconds.
     * Playback continues on the game clock while muted, so recordings and their timings stay in step.
     * The setting also applies if set before playback starts.
     */
    setMuted(muted: boolean): void;
    /**
     * Scales the level of every sound marked `music: true`. A gain of 1 preserves its level, 0 silences it,
     * and 2 adds about 6 dB. Changes glide over MUSIC_GLIDE seconds to avoid abrupt steps in volume.
     * The setting also applies if set before playback starts.
     */
    setMusicVolume(gain: number): void;
    report(): MixerReport;
}

const BUS_GAIN: Readonly<Record<Bus, number>> = { voice: 1.6, effects: 0.9, beds: 1, outdoors: 1 };
/**
 * Indoor settings for the outdoor beds. Low-pass filtering and a lower level simulate listening through walls.
 * `lowpassHz` is the cutoff frequency. Higher frequencies roll off at 12 dB per octave.
 * `gain` is the fraction of the outdoor level that remains indoors.
 * `glide` is the time in seconds to move between the two settings.
 */
export const INDOORS = { lowpassHz: 900, gain: 0.35, glide: 0.8 } as const;
/** The low-pass cutoff outdoors, high enough to leave the audible range open. */
const OPEN_HZ = 20000;
/** How far the beds drop under a voice, and how fast they go down and come back, in seconds. */
const DUCK = { gain: 0.4, down: 0.18, up: 0.7 } as const;
/** The same for the effects: they drop less, and quicker, since most are short. */
const EFFECTS_DUCK = { gain: 0.6, down: 0.08, up: 0.5 } as const;
const SHORT_FADE = 0.012;
/** Time in seconds to mute or restore the output without a click. */
export const MUTE_GLIDE = 0.06;
/** Time in seconds for the music volume to change smoothly. */
export const MUSIC_GLIDE = 0.05;
/** Upper bound for a music gain request (about +12 dB), allowing headroom above a +6 dB control. */
const MUSIC_MOST = 4;
const LOG_LIMIT = 2000;

/** The limiter on the master: it holds back only what goes past its threshold, in dB (seconds for the times). */
export const LIMITER = { threshold: -3, knee: 3, ratio: 16, attack: 0.003, release: 0.2 } as const;
/**
 * The trim after the limiter, in dB. The browser's compressor added +1.16 dB below threshold in a measurement
 * with these settings. A game's film came within 0.05 dB of full scale, and within 1.5 dB in 76 half-second spans.
 * The trim takes back the measured make-up gain and another 0.84 dB. Applying it after the limiter
 * keeps the limiter working at the same levels and preserves the balance between sounds.
 */
export const MASTER_TRIM_DB = -2;
/**
 * The final guard passes samples through up to `knee`, then rounds off peaks under `ceiling` (dBFS).
 * The ceiling is 1.1 dB below full scale. In the game mix used to set the trim, ordinary playback stayed below the knee.
 */
export const CEILING = { knee: -1.5, ceiling: -1.1 } as const;

const fromDb = (db: number): number => 10 ** (db / 20);

/**
 * The guard's curve, for a WaveShaperNode (input -1 to 1 across `points` values; louder input is held at the ends):
 * straight (out = in) up to the knee, then a smooth bend (no corner: the slope starts at 1) that flattens out under
 * the ceiling.
 */
export function ceilingCurve(points = 8193): Float32Array<ArrayBuffer> {
    const knee = fromDb(CEILING.knee), top = fromDb(CEILING.ceiling), room = top - knee;
    const curve = new Float32Array(points);
    for (let i = 0; i < points; i++) {
        const x = -1 + (2 * i) / (points - 1);
        const a = Math.abs(x);
        curve[i] = a <= knee ? x : Math.sign(x) * (knee + room * Math.tanh((a - knee) / room));
    }
    return curve;
}

/**
 * The master, from the mix to the speakers: the limiter, the trim and the guard. Returns the node the buses play
 * into and the last node (which goes to the speakers). Any audio context will do: a check renders it offline.
 */
export function masterChain(audio: BaseAudioContext): { readonly input: AudioNode; readonly output: AudioNode } {
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = LIMITER.threshold;
    limiter.knee.value = LIMITER.knee;
    limiter.ratio.value = LIMITER.ratio;
    limiter.attack.value = LIMITER.attack;
    limiter.release.value = LIMITER.release;
    const trim = audio.createGain();
    trim.gain.value = fromDb(MASTER_TRIM_DB);
    limiter.connect(trim);
    if (typeof audio.createWaveShaper !== 'function') return { input: limiter, output: trim };
    const guard = audio.createWaveShaper();
    guard.curve = ceilingCurve();
    guard.oversample = 'none';   // so under the knee the sound passes sample for sample
    trim.connect(guard);
    return { input: limiter, output: guard };
}

type AudioCtor = new (options?: AudioContextOptions) => AudioContext;

export function createMixer(onError?: (message: string) => void): Mixer {
    const Ctor: AudioCtor | undefined = (globalThis as { AudioContext?: AudioCtor }).AudioContext;
    const Offline = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
    let ctx: AudioContext | null = null;
    let buses: Record<Bus, GainNode> | null = null;
    let duck: GainNode | null = null;
    let effectsDuck: GainNode | null = null;
    let meter: AnalyserNode | null = null;
    let compressor: DynamicsCompressorNode | null = null;
    /** The gain after the master that mutes or restores the whole output. */
    let output: GainNode | null = null;
    let muted = false;
    /** The music volume and the gain node that applies it before each bus. */
    let musicVolume = 1;
    let musicBuses: Record<Bus, GainNode> | null = null;
    /** The outdoor beds' way into the mix: a low-pass and a level, both open out of doors. */
    let outdoorFilter: BiquadFilterNode | null = null;
    let outdoorLevel: GainNode | null = null;
    let indoors = false;
    let decoder: BaseAudioContext | null = null;
    let voices = 0;
    /** Each recording's bytes, read once; a read that failed is dropped, so a later call tries again. */
    const bytes = new Map<string, Promise<ArrayBuffer | null>>();
    const ready = new Map<string, number>();
    const loaded = new Map<string, Promise<AudioBuffer | null>>();
    const listeners: Array<() => void> = [];
    const recordings = new WeakMap<AudioBuffer, string>();
    const sounding = new Set<() => Playback>();
    const ended: Playback[] = [];
    let serial = 0, cursor = 0;
    function playback(after = 0) {
        const active = [...sounding].map(read => read()).filter(row => row.start <= (ctx?.currentTime ?? 0));
        const count = Math.max(0, cursor - after);
        return { cursor, active, ended: ended.slice(Math.max(0, ended.length - count)).map(row => ({ ...row })) };
    }
    const started: Array<{ what: string; bus: Bus; at: number; highpass?: number }> = [];
    const text = (err: unknown) => (err instanceof Error ? err.message : String(err));

    const running = (): boolean => ctx !== null && ctx.state === 'running';

    function read(url: string): Promise<ArrayBuffer | null> {
        const known = bytes.get(url);
        if (known) return known;
        const reading = (async (): Promise<ArrayBuffer | null> => {
            try {
                const response = await fetch(url);
                if (!response.ok) throw new Error(`${response.status} for ${url}`);
                const data = await response.arrayBuffer();
                ready.set(url, data.byteLength);
                return data;
            } catch (err) {
                bytes.delete(url);
                onError?.(`sound: could not read a recording: ${text(err)}`);
                return null;
            }
        })();
        bytes.set(url, reading);
        return reading;
    }

    function build(): void {
        if (ctx || !Ctor) return;
        const made = new Ctor({ latencyHint: 'interactive' });
        const master = masterChain(made);
        const limiter = master.input;
        compressor = limiter as DynamicsCompressorNode;
        const analyser = made.createAnalyser();
        analyser.fftSize = 1024;
        const out = made.createGain();
        out.gain.value = muted ? 0 : 1;
        master.output.connect(out);
        out.connect(analyser);
        analyser.connect(made.destination);
        output = out;
        const ducked = made.createGain();
        ducked.connect(limiter);
        const effectsDucked = made.createGain();
        effectsDucked.connect(limiter);
        const bus = (name: Bus, into: AudioNode): GainNode => {
            const gain = made.createGain();
            gain.gain.value = BUS_GAIN[name];
            gain.connect(into);
            return gain;
        };
        // the outdoor beds go down under a voice with the beds, through their own low-pass and level (setIndoors)
        const level = made.createGain();
        level.gain.value = indoors ? INDOORS.gain : 1;
        level.connect(ducked);
        let into: AudioNode = level;
        if (typeof made.createBiquadFilter === 'function') {
            const filter = made.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = indoors ? INDOORS.lowpassHz : OPEN_HZ;
            filter.Q.value = -3.01;   // in dB for this type: a Butterworth, no bump at the corner
            filter.connect(level);
            into = filter;
            outdoorFilter = filter;
        }
        outdoorLevel = level;
        buses = { voice: bus('voice', limiter), effects: bus('effects', effectsDucked), beds: bus('beds', ducked), outdoors: bus('outdoors', into) };
        // the music's own volume, in front of each bus: music goes down under a voice with the rest of its bus
        const built = buses;
        const musicInto = (name: Bus): GainNode => {
            const gain = made.createGain();
            gain.gain.value = musicVolume;
            gain.connect(built[name]);
            return gain;
        };
        musicBuses = { voice: musicInto('voice'), effects: musicInto('effects'), beds: musicInto('beds'), outdoors: musicInto('outdoors') };
        duck = ducked;
        effectsDuck = effectsDucked;
        meter = analyser;
        ctx = made;
        made.addEventListener('statechange', () => {
            if (made.state !== 'running') return;
            for (const listener of [...listeners]) {
                try { listener(); } catch (err) { onError?.(`sound: ${text(err)}`); }
            }
        });
    }

    const mixer: Mixer = {
        running,
        audioTime: () => ctx?.currentTime ?? 0,
        wake() {
            try {
                build();
                if (ctx && ctx.state !== 'running') ctx.resume().catch(() => undefined);
            } catch (err) {
                onError?.(`sound: ${text(err)}`);
            }
        },
        onRunning(listener) { listeners.push(listener); },
        taps() {
            if (!output || !buses || !musicBuses || !effectsDuck || !duck) return null;
            return { playback, master: output, voice: buses.voice, effects: effectsDuck, music: musicBuses.beds, outdoors: buses.outdoors, beds: buses.beds, ducked: duck };
        },
        suspend() {
            if (ctx && ctx.state === 'running') ctx.suspend().catch((err: unknown) => onError?.(`sound: ${text(err)}`));
        },
        load(url) {
            const known = loaded.get(url);
            if (known) return known;
            const reading = (async (): Promise<AudioBuffer | null> => {
                const data = await read(url);
                if (!data) { loaded.delete(url); return null; }
                try {
                    // Decoding needs no permission to play, so it can happen before the first touch.
                    decoder ??= ctx ?? (Offline ? new Offline(2, 1, 48000) : null);
                    if (!decoder) return null;
                    // Decoding takes the bytes it is given, so it gets a copy: the bytes stay for another read.
                    const buffer = await decoder.decodeAudioData(data.slice(0));
                    recordings.set(buffer, url.split(/[?#]/)[0]);
                    return buffer;
                } catch (err) {
                    onError?.(`sound: could not decode a recording: ${text(err)}`);
                    return null;
                }
            })();
            loaded.set(url, reading);
            return reading;
        },
        prefetch: (url) => read(url).then((data) => data !== null),
        has: (url) => ready.has(url),
        play(buffer, options) {
            if (!ctx || !buses || ctx.state !== 'running') return null;
            const audio = ctx;
            const source = audio.createBufferSource();
            source.buffer = buffer;
            source.loop = options.loop === true;
            source.playbackRate.value = options.rate ?? 1;
            const gain = audio.createGain();
            let level = options.gain ?? 1;
            const fadeIn = Math.max(SHORT_FADE, options.fadeIn ?? 0);
            const now = Math.max(audio.currentTime, options.at ?? 0);
            gain.gain.value = 0;
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(level, now + fadeIn);
            // a high-pass in two stages (Web Audio takes its Q in dB for this type: -3.01 dB is a Butterworth's 0.707, no bump)
            const hz = options.highpass !== undefined && options.highpass > 0 && typeof audio.createBiquadFilter === 'function' ? options.highpass : null;
            const stages = hz === null ? [] : [audio.createBiquadFilter(), audio.createBiquadFilter()];
            for (const stage of stages) { stage.type = 'highpass'; stage.frequency.value = hz!; stage.Q.value = -3.01; }
            const filter = stages[0] ?? null;
            if (filter) {
                source.connect(filter);
                filter.connect(stages[1]!);
                stages[1]!.connect(gain);
            } else {
                source.connect(gain);
            }
            const panner = options.pan !== undefined && typeof audio.createStereoPanner === 'function' ? audio.createStereoPanner() : null;
            const into = options.music === true && musicBuses ? musicBuses[options.bus] : buses[options.bus];
            // Analysis nodes pass the signal through unchanged. Read after
            // spatial placement, before it becomes inseparable from other
            // sources. Apply the live bus and master controls below.
            const probe = audio.createAnalyser();
            probe.fftSize = 4096;
            probe.connect(into);
            const disconnect = options.route?.(gain, probe);
            if (panner && !disconnect) {
                panner.pan.value = Math.max(-1, Math.min(1, options.pan ?? 0));
                gain.connect(panner);
                panner.connect(probe);
            } else if (!disconnect) {
                gain.connect(probe);
            }
            const offset = Math.max(0, options.offset ?? 0);
            if (options.span !== undefined) source.start(now, offset, options.span);
            else source.start(now, options.loop ? offset % buffer.duration : Math.min(offset, Math.max(0, buffer.duration - 0.005)));
            started.push({ what: options.what ?? '', bus: options.bus, at: Math.round(now * 1000) / 1000, ...(filter ? { highpass: filter.frequency.value } : {}) });
            if (started.length > LOG_LIMIT) started.splice(0, started.length - LOG_LIMIT);
            const id = options.what || recordings.get(buffer) || options.bus;
            // A footfall can be another walker. The caller supplies the surface
            // in the cue name even when there is no actor on the route.
            const origin = (options.route as { origin?: string } | undefined)?.origin ??
                (/^steps\.([^.]+)\./.exec(id)?.[1] ?? id.split(':')[0] ?? id);
            const row: Playback = {
                serial: ++serial, id, recording: recordings.get(buffer) ?? id, origin,
                bus: options.bus, loop: source.loop, start: now, stop: null, level: 0, maxLevel: 0
            };
            const samples = new Float32Array(probe.fftSize);
            const read = () => {
                probe.getFloatTimeDomainData(samples);
                let sum = 0;
                for (const x of samples) sum += x * x;
                const dip = options.bus === 'voice' ? 1 : options.bus === 'effects' ?
                    effectsDuck!.gain.value : duck!.gain.value;
                const outside = options.bus === 'outdoors' ? outdoorLevel!.gain.value : 1;
                const music = options.music ? musicBuses![options.bus].gain.value : 1;
                // The nonlinear master belongs to the whole mix. This is a
                // source estimate. taps().master carries the exact sum.
                row.level = Math.sqrt(sum / samples.length) * BUS_GAIN[options.bus] * dip * outside *
                    music * output!.gain.value * fromDb(MASTER_TRIM_DB + (compressor?.reduction ?? 0));
                row.maxLevel = Math.max(row.maxLevel, row.level);
                return { ...row };
            };
            sounding.add(read);
            let until = source.loop && options.span === undefined ? Infinity :
                now + (options.span ?? Math.max(0, buffer.duration - offset)) / (options.rate ?? 1);
            let stopped = false;
            source.addEventListener('ended', () => {
                stopped = true;
                sounding.delete(read);
                const stop = Math.min(until, audio.currentTime);
                if (stop > now) {
                    read();
                    ended.push({ ...row, stop, level: 0 });
                    cursor++;
                    if (ended.length > LOG_LIMIT) ended.shift();
                }
                probe.disconnect();
                gain.disconnect();
                panner?.disconnect();
                disconnect?.();
                for (const stage of stages) stage.disconnect();
                try { options.onEnded?.(); } catch (err) { onError?.(`sound: ${text(err)}`); }
            });
            return {
                stop(seconds = SHORT_FADE) {
                    if (stopped) return;
                    stopped = true;
                    const t = audio.currentTime;
                    const fade = Math.max(SHORT_FADE, seconds);
                    gain.gain.cancelScheduledValues(t);
                    gain.gain.setValueAtTime(gain.gain.value, t);
                    gain.gain.linearRampToValueAtTime(0, t + fade);
                    until = Math.min(until, t + fade);
                    try { source.stop(t + fade + 0.01); } catch { /* already stopped */ }
                },
                setGain(next, seconds = 0.5, at = 0) {
                    if (stopped) return;
                    const now = audio.currentTime;
                    const t = Math.max(now, at);
                    // Anchor a future fade at the previous ramp's destination. Reading .value while
                    // scheduling it would use the instantaneous level during the opening fade.
                    const from = at > now ? level : gain.gain.value;
                    gain.gain.cancelScheduledValues(t);
                    gain.gain.setValueAtTime(from, t);
                    gain.gain.linearRampToValueAtTime(next, t + Math.max(SHORT_FADE, seconds));
                    level = next;
                },
                setPan(next, seconds = 0.5) {
                    if (stopped || !panner) return;
                    const t = audio.currentTime;
                    panner.pan.cancelScheduledValues(t);
                    panner.pan.setValueAtTime(panner.pan.value, t);
                    panner.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, next)), t + Math.max(SHORT_FADE, seconds));
                }
            };
        },
        speaking(on) {
            voices = Math.max(0, voices + (on ? 1 : -1));
            if (!ctx) return;
            const t = ctx.currentTime;
            const glide = (node: GainNode | null, how: { readonly gain: number; readonly down: number; readonly up: number }) => {
                if (!node) return;
                node.gain.cancelScheduledValues(t);
                node.gain.setValueAtTime(node.gain.value, t);
                node.gain.linearRampToValueAtTime(voices > 0 ? how.gain : 1, t + (voices > 0 ? how.down : how.up));
            };
            glide(duck, DUCK);
            glide(effectsDuck, EFFECTS_DUCK);
        },
        setIndoors(on) {
            if (on === indoors) return;
            indoors = on;
            if (!ctx || !outdoorLevel) return;
            const t = ctx.currentTime, end = t + INDOORS.glide;
            outdoorLevel.gain.cancelScheduledValues(t);
            outdoorLevel.gain.setValueAtTime(outdoorLevel.gain.value, t);
            outdoorLevel.gain.linearRampToValueAtTime(on ? INDOORS.gain : 1, end);
            if (outdoorFilter) {
                // a filter's frequency glides by ear in octaves: an exponential ramp
                outdoorFilter.frequency.cancelScheduledValues(t);
                outdoorFilter.frequency.setValueAtTime(outdoorFilter.frequency.value, t);
                outdoorFilter.frequency.exponentialRampToValueAtTime(on ? INDOORS.lowpassHz : OPEN_HZ, end);
            }
        },
        setMuted(on) {
            muted = on;
            if (!ctx || !output) return;
            const t = ctx.currentTime;
            output.gain.cancelScheduledValues(t);
            output.gain.setValueAtTime(output.gain.value, t);
            output.gain.linearRampToValueAtTime(on ? 0 : 1, t + MUTE_GLIDE);
        },
        setMusicVolume(gain) {
            musicVolume = Number.isFinite(gain) ? Math.min(MUSIC_MOST, Math.max(0, gain)) : 1;
            if (!ctx || !musicBuses) return;
            const t = ctx.currentTime;
            for (const node of Object.values(musicBuses)) {
                node.gain.cancelScheduledValues(t);
                node.gain.setValueAtTime(node.gain.value, t);
                node.gain.linearRampToValueAtTime(musicVolume, t + MUSIC_GLIDE);
            }
        },
        report() {
            let level = 0;
            if (meter && running()) {
                const samples = new Float32Array(meter.fftSize);
                meter.getFloatTimeDomainData(samples);
                let sum = 0;
                for (const s of samples) sum += s * s;
                level = Math.sqrt(sum / samples.length);
            }
            let held = 0;
            for (const size of ready.values()) held += size;
            return { running: running(), inMemory: { files: ready.size, bytes: held }, started: [...started], level, muted, indoors, music: musicVolume };
        }
    };
    return mixer;
}
