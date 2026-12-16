import type { LineVoice } from '../../library/rh-captions/voice.ts';
import type { ClipHandle, GameClock } from '../../library/rh-game-clock/index.ts';
import { canHear, type SoundHandle } from '../audio/sound.ts';
import type { Shell } from '../game/shell.ts';
import { ferryEffects } from '../parts/ferry/effects.ts';
import { storyVoices } from '../ui/story-voices.ts';
import type { Entry } from './runner.ts';
import type { Scene } from './sheet.ts';

type End = (event: string, type: 'line.ended' | 'sound.ended') => void;

// The actual media span owns both the completion event and the highlight cursor.
export function speech(clock: GameClock, scene: Scene, voices: Map<string, LineVoice>, ended: End,
    previews = new Map<string, LineVoice>()) {
    let clip: ClipHandle | undefined;
    let offset = 0;
    function cancel() {
        clip?.cancel({ forever: true });
        clip = undefined;
    }
    return {
        cancel,
        position: () => clip ? offset + clip.offset() / 1000 : 0,
        play(entry: Entry) {
            cancel();
            if (!entry.line) return;
            const line = scene.lines[entry.line];
            const preview = entry.kind === 'preview';
            const take = (preview ? previews : voices).get(entry.line)!;
            offset = preview ? 0 : Math.max(0, line.start - 0.045);
            clip = clock.clip({
                duration: ((preview ? take.duration : line.end) - offset) * 1000,
                play: (ms, rate) => take.play(ms + offset * 1000, rate),
                stop: () => take.stop(),
                onEnd({ seeking }) {
                    if (seeking) return;
                    clip = undefined;
                    ended(entry.id, preview ? 'sound.ended' : 'line.ended');
                }
            }, { onRewind: 'cancel' });
        }
    };
}

export async function ferrySound(shell: Shell, scene: Scene, ended: End) {
    const voices = new Map<string, LineVoice>();
    const previews = new Map<string, LineVoice>();
    const cards = Object.keys(scene.pairs);
    await Promise.all(Object.entries(scene.lines).map(async ([id, line]) => {
        const voice = await shell.sound.voice.line(id, 'early', {});
        if (!voice || Math.abs(voice.duration - line.duration) > 0.02) throw Error('Missing or changed ferry recording ' + id);
        voices.set(id, voice);
        const card = cards.indexOf(id);
        if (card < 0) return;
        // The same recording, heard softly from the card. Keep the voice
        // volume setting but don't signal actor speech or lower the deck bed.
        const buffer = await shell.sound.load(storyVoices.fileUrl(line.file));
        let handle: SoundHandle | null = null;
        previews.set(id, {
            duration: voice.duration, words: voice.words,
            play(ms, rate) {
                handle?.stop(0.012);
                handle = buffer && canHear(rate) ? shell.sound.start(buffer, 'voice', {
                    what: 'preview/' + id, offset: ms / 1000, rate,
                    gain: 0.62, highpass: 520, pan: (card - 1) * 0.46
                }) : null;
            },
            stop() {
                handle?.stop(0.012);
                handle = null;
            }
        });
    }));
    const voice = speech(shell.clock, scene, voices, ended, previews);
    let deck: ReturnType<typeof ferryEffects> | undefined;
    return {
        position: voice.position,
        play(action: string, entry: Entry) {
            if (entry.cause === 'replay') {
                deck?.destroy();
                deck = undefined;
            }
            // An interrupted visit may reopen directly at a reply.
            deck ??= ferryEffects(shell);
            if (entry.kind === 'preview' || action === 'choice') shell.sound.tap();
            voice.play(entry);
        },
        destroy() {
            voice.cancel();
            deck?.destroy();
        }
    };
}
