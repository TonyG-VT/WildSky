// One continuous score across Haven visits. The game clock owns its lifetime and pause.
// Web Audio schedules the two sides of a change together, even between game frames.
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
export const HAVEN_MIX: HavenMix = { level: 'B', titleAndMenus: false };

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
    /** Audio time of the first downbeat we started from. */
    start: number;
    voice: SoundHandle | null;
}

type Player = Pick<Sound, 'load' | 'running' | 'start' | 'audioTime'>;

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

    function silence(): void {
        playingInMenu = false;
        for (const track of [current, incoming]) {
            if (!track) continue;
            track.voice?.stop();
            track.voice = null;
        }
    }

    function play(offsetMs: number, rate: number): void {
        // The same Web Audio sources kept playing while the menu held the game clock.
        if (playingInMenu) {
            playingInMenu = false;
            if (current?.voice && canHear(rate)) return;
        }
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
            const theme = wanted();
            if (!buffers.has(theme)) return;
            current = { theme, start: now - offsetMs / 1000, voice: null };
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
            start(current, now);
        }
    }

    clock.on('tick', () => {
        if (!here || !sound.running() || clock.paused || !canHear(clock.speed)) return;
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
                current.voice.setGain(level, ATTACK);
                incoming = null;
            } else if (now >= incoming.start + FADE) {
                current.voice.stop();
                current = incoming;
                incoming = null;
            }
            return; // finish an audible fade before considering a reversal
        }
        if (theme === current.theme) return;
        const length = buffers.get(current.theme)!.duration;
        const at = now + untilBar(current.theme, length, now - current.start);
        incoming = { theme, start: at, voice: null };
        start(incoming, now, 1, FADE);
        if (!incoming.voice) { incoming = null; return; }
        current.voice.setGain(0, FADE, at);
    });

    function clear(): void {
        clip?.cancel({ forever: true });
        clip = null;
        silence();
        current = incoming = null;
        pausedAt = null;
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
        } else if (!current?.voice && sound.running()) {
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
    return { place, pausedFrame };
}
