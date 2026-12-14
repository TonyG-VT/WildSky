// One continuous score across Haven visits. The game clock owns its lifetime and pause.
// Web Audio schedules the two sides of a change together, even between game frames.
//
// The sound plan (sound-research-2026-12-13/final/BUILD-LIST.md 1.1 to 1.3, the owner's "very faint and just there
// for ambiance"): both themes at level A; after three plays the music fades over the last 4 s of the third play,
// stops at that play's end, rests 45 s on the game clock (the menu holds the rest), then the theme the sky wants
// starts again from its first downbeat with a 4 s fade-in. A play is one loop length counted from where the theme
// started (its first full downbeat, `first`), so the bar grid and the plays share one start. Going to a time card or
// the title fades the music out over 1 s; the next visit starts fresh, its count at one.
import type { ClipHandle, GameClock } from '../../library/rh-game-clock/index.ts';
import dayUrl from '../../library/aw-sound-music-haven-day/theme-4.ogg?url';
import nightUrl from '../../library/aw-sound-music-haven-night/theme-9.ogg?url';
import { canHear, LOOP_SPAN_MS, type Sound, type SoundHandle } from './sound.ts';

// Owner choices. Both themes use the same gain, before the player's Music slider and voice ducking.
const LIGHT = 0.25;
export const HAVEN_GAINS = { A: 0.08, B: LIGHT, C: LIGHT * 10 ** (3 / 20) } as const;
export interface HavenMix {
    readonly level: keyof typeof HAVEN_GAINS;
    readonly titleAndMenus: boolean;
}
export const HAVEN_MIX: HavenMix = { level: 'A', titleAndMenus: false };

/** The rest (BUILD-LIST 1.2): plays before it, the fade over the last seconds of the last play, its length, the fade back in. */
export const PLAYS_BEFORE_REST = 3;
export const REST_FADE_OUT_S = 4;
export const REST_S = 45;
export const RETURN_FADE_IN_S = 4;
/** Every fresh start fades in this long: the first visit, the visit after a card or the title, and the return after a rest. */
export const FRESH_FADE_IN_S = RETURN_FADE_IN_S;
/** Going to a time card, the title or the visit chooser fades the music out this long (1.3). */
export const LEAVE_FADE_OUT_S = 1;

// 4/4. The finished masters start 5.56 and 4.46 seconds into their takes, partway through a bar.
// The last downbeat belongs to the pre-roll blended into the tail, one bar before the next first.
const day = { url: dayUrl, what: 'haven.theme-4', bar: 240 / 96, first: 3 * (240 / 96) - 5.56 };
const night = { url: nightUrl, what: 'haven.theme-9', bar: 240 / 84, first: 2 * (240 / 84) - 4.46 };
type Theme = typeof day;
const FADE = 0.6;   // about one beat, at native pitch for both recordings
const ATTACK = 0.03; // soften the initial entry and a resume partway through a note
const LEAD = 0.025; // leave the audio renderer time to receive both commands

/** Seconds until the next downbeat, measured in the outgoing recording, including after any wrap. */
function untilBar(theme: Theme, length: number, elapsed: number): number {
    const { first, bar } = theme;
    const position = (first + elapsed + LEAD) % length;
    const last = length + first - bar;
    const regular = first + Math.ceil((position - first) / bar) * bar;
    const marker = position > last ? length + first : Math.min(regular, last);
    return marker - position + LEAD;
}

interface Track {
    theme: Theme;
    /** Audio time of the first downbeat we started from: the count of plays starts here. */
    start: number;
    voice: SoundHandle | null;
}

type Player = Pick<Sound, 'load' | 'running' | 'start' | 'audioTime'>;

/** What the music is doing, for tests and the page's hooks. */
export interface HavenMusicState {
    readonly playing: string | null;
    /** Audio time the current play's rest begins (its third loop point), or null. */
    readonly restAt: number | null;
    /** Game ms the rest ends, while resting. */
    readonly restUntil: number | null;
}

export function havenMusic(clock: GameClock, sound: Player, isNight: () => boolean, mix = HAVEN_MIX) {
    const level = HAVEN_GAINS[mix.level];
    const buffers = new Map<Theme, AudioBuffer>();
    for (const theme of [day, night]) {
        void sound.load(theme.url).then((buffer) => { if (buffer) buffers.set(theme, buffer); });
    }
    const wanted = () => isNight() ? night : day;
    let here = false;
    let clip: ClipHandle | null = null;
    let current: Track | null = null;
    let incoming: Track | null = null;
    let pausedAt: number | null = null;
    let playingInMenu = false;
    /** Game ms the rest ends; null while the music plays (or before it starts). */
    let restUntil: number | null = null;

    const lengthOf = (theme: Theme): number => buffers.get(theme)?.duration ?? 0;
    /** Audio time of a track's rest: PLAYS_BEFORE_REST loop lengths after it started. */
    const restAt = (track: Track): number => track.start + PLAYS_BEFORE_REST * lengthOf(track.theme);

    function menuOnly(): boolean {
        const reasons = clock.pauseReasons;
        return mix.titleAndMenus && reasons.length === 1 && reasons[0] === 'menu' && canHear(clock.speed);
    }

    function start(track: Track, now: number, fraction = 1, fadeIn = ATTACK): void {
        const { theme } = track;
        const buffer = buffers.get(theme)!;
        track.voice = sound.start(buffer, 'music', {
            what: theme.what, loop: true, at: Math.max(now, track.start),
            offset: (theme.first + Math.max(0, now - track.start)) % buffer.duration,
            gain: level * fraction, fadeIn
        });
    }

    /** Fades the current play over the last REST_FADE_OUT_S before its rest, from wherever it is now. */
    function scheduleRest(track: Track, now: number): void {
        const end = restAt(track);
        const from = Math.max(now, end - REST_FADE_OUT_S);
        if (end > now) track.voice?.setGain(0, end - from, from);
    }

    /** The share of the level the current play has at `now`, inside the fade before its rest. */
    function restFraction(track: Track, now: number): number {
        const left = restAt(track) - now;
        return left >= REST_FADE_OUT_S ? 1 : Math.max(0, left / REST_FADE_OUT_S);
    }

    function silence(seconds?: number): void {
        playingInMenu = false;
        for (const track of [current, incoming]) {
            if (!track) continue;
            track.voice?.stop(seconds);
            track.voice = null;
        }
    }

    /** From the top, the way a fresh start does: the count at one, a 4 s fade-in. */
    function fresh(now: number, offsetS = 0): boolean {
        const theme = wanted();
        if (!buffers.has(theme)) return false;
        current = { theme, start: now - offsetS, voice: null };
        incoming = null;
        start(current, now, 1, FRESH_FADE_IN_S);
        scheduleRest(current, now);
        return true;
    }

    function rest(now: number): void {
        const late = current ? Math.max(0, now - restAt(current)) : 0;
        silence();
        current = incoming = null;
        restUntil = clock.now + Math.max(0, REST_S - late) * 1000;
    }

    function play(offsetMs: number, rate: number): void {
        // The same Web Audio sources kept playing while the menu held the game clock.
        if (playingInMenu) {
            playingInMenu = false;
            if (current?.voice && canHear(rate)) return;
        }
        // Resting: the menu held the rest's timer; nothing plays until it ends.
        if (restUntil !== null) { pausedAt = null; return; }
        // A seek or speed change can replay the clip without a preceding stop.
        if (pausedAt === null) {
            silence();
            current = incoming = null;
        }
        if (!canHear(rate) || !sound.running()) return;
        const now = sound.audioTime();
        if (pausedAt !== null && current) {
            // Keep the actual playback head across a pause, even after a long, clamped game frame.
            current.start += now - pausedAt;
            if (incoming) incoming.start += now - pausedAt;
        } else {
            pausedAt = null;
            fresh(now, offsetMs / 1000);
            return;
        }
        pausedAt = null;
        if (incoming && now >= incoming.start + FADE) {
            current = incoming;
            incoming = null;
        }
        if (incoming && now >= incoming.start) {
            const fraction = (now - incoming.start) / FADE;
            const left = Math.max(0, FADE * (1 - fraction) - ATTACK);
            start(current, now, 1 - fraction);
            start(incoming, now, fraction);
            current.voice?.setGain(0, left, now + ATTACK);
            incoming.voice?.setGain(level, left, now + ATTACK);
        } else {
            incoming = null; // re-evaluate any future bar against the sky after resuming
            if (now >= restAt(current)) { rest(now); return; }
            start(current, now, restFraction(current, now));
            scheduleRest(current, now);
        }
    }

    clock.on('tick', () => {
        if (!here || !sound.running() || clock.paused || !canHear(clock.speed)) return;
        if (restUntil !== null) {
            if (clock.now < restUntil) return;
            restUntil = null;
            fresh(sound.audioTime());
            return;
        }
        const theme = wanted();
        if (!buffers.has(theme)) return;
        if (!clip?.active) {
            clip = clock.clip({
                duration: LOOP_SPAN_MS, play,
                stop(reason) {
                    if (reason === 'paused' && menuOnly()) {
                        playingInMenu = true;
                        return;
                    }
                    pausedAt = reason === 'paused' ? sound.audioTime() : null;
                    silence();
                }
            }, { label: 'Haven music', onRewind: 'cancel' });
            return;
        }
        if (!clip.playing) return;
        const now = sound.audioTime();
        if (!current?.voice) { play(clip.offset(), clock.speed); return; }
        if (incoming) {
            if (now < incoming.start && theme === current.theme) {
                incoming.voice?.stop();
                current.voice.setGain(level * restFraction(current, now), ATTACK);
                scheduleRest(current, now);
                incoming = null;
            } else if (now >= incoming.start + FADE) {
                current.voice.stop();
                current = incoming;
                incoming = null;
                scheduleRest(current, now);
            }
            return; // finish an audible fade before considering a reversal
        }
        if (now >= restAt(current)) { rest(now); return; }
        if (theme === current.theme) return;
        const length = lengthOf(current.theme);
        const at = now + untilBar(current.theme, length, now - current.start);
        // A change that would land in the fade before the rest starts nothing: the return picks the theme.
        if (at >= restAt(current) - REST_FADE_OUT_S) return;
        incoming = { theme, start: at, voice: null };
        start(incoming, now, 1, FADE);
        if (!incoming.voice) { incoming = null; return; }
        current.voice.setGain(0, FADE, at);
    });

    function clear(seconds = LEAVE_FADE_OUT_S): void {
        // fade first: cancelling the clip stops what is left at once
        silence(seconds);
        clip?.cancel({ forever: true });
        clip = null;
        current = incoming = null;
        pausedAt = null;
        restUntil = null;
    }

    // There are no clock ticks during a menu. A frame can see a late decode, the first
    // gesture, or a second pause reason (e.g. device loss) while the menu is still open.
    function pausedFrame(): void {
        if (!clock.paused) return;
        if (!menuOnly()) {
            if (playingInMenu) {
                pausedAt = sound.audioTime();
                silence();
            }
        } else if (!current?.voice && sound.running() && restUntil === null) {
            play(0, clock.speed);
            playingInMenu = true;
        }
    }

    // An overlay on a silent place or at zero speed has no playing clip to take the music back.
    if (mix.titleAndMenus) clock.on('resumed', () => {
        if (!here || !canHear(clock.speed)) clear();
    });

    function place(area: 'visit' | 'menu' | 'other'): void {
        here = area === 'visit' || (area === 'menu' && mix.titleAndMenus);
        if (!here) clear();
    }

    function state(): HavenMusicState {
        return { playing: current?.voice ? current.theme.what : null, restAt: current ? restAt(current) : null, restUntil };
    }
    return { place, pausedFrame, state };
}
