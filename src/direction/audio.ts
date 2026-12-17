import type { LineVoice } from '../../library/rh-captions/voice.ts';
import type { ClipHandle, GameClock } from '../../library/rh-game-clock/index.ts';
import type { Shell } from '../game/shell.ts';
import { ferryEffects } from '../parts/ferry/effects.ts';
import { storyVoices } from '../ui/story-voices.ts';
import type { Entry } from './runner.ts';
import type { Scene } from './sheet.ts';
import { voiceOffset } from './timing.ts';
export { captionWords, temporary } from './timing.ts';

type End = (event: string, type: 'line.ended') => void;

// The actual media span owns both the completion event and the highlight cursor.
export function speech(clock: GameClock, scene: Scene, voices: Map<string, LineVoice>, ended: End) {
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
            if (entry.keepClip) return;
            cancel();
            if (!entry.line) return;
            const line = scene.lines[entry.line];
            const take = voices.get(entry.line)!;
            offset = voiceOffset(line);
            clip = clock.clip({
                duration: (line.end - offset) * 1000,
                play: (ms, rate) => take.play(ms + offset * 1000, rate),
                stop: () => take.stop(),
                onEnd({ seeking }) {
                    if (seeking) return;
                    clip = undefined;
                    ended(entry.id, 'line.ended');
                }
            }, { onRewind: 'cancel' });
        }
    };
}

export async function ferrySound(shell: Shell, scene: Scene, ended: End) {
    const voices = new Map<string, LineVoice>();
    await Promise.all(Object.entries(scene.lines).map(async ([id, line]) => {
        const indexed = storyVoices.index.lines[line.caption];
        const level = indexed?.levels.early;
        if (indexed?.speaker !== line.speaker || !level || typeof level === 'string' ||
            level.clips.length !== 1 || level.clips[0].f !== line.file)
            throw Error('Unbound ferry recording ' + id);
        const voice = await shell.sound.voice.line(line.caption, 'early', {});
        if (!voice || Math.abs(voice.duration - line.duration) > 0.02) throw Error('Missing or changed ferry recording ' + id);
        voices.set(id, voice);
    }));
    const voice = speech(shell.clock, scene, voices, ended);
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
            if (action === 'tap') shell.sound.tap();
            voice.play(entry);
        },
        destroy() {
            voice.cancel();
            deck?.destroy();
        }
    };
}

export { hasTemporarySound, stretchSound } from './stretch-sound.ts';
