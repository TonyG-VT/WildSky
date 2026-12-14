import { cast } from '../../content/story/world.json';
import { isClockCancelled } from '../../library/rh-game-clock/index.ts';
import type { Shell } from '../game/shell.ts';
import { bindStoryLine, speakerId, type SpokenWords } from './story-voices.ts';
import './story-controls.css';

export type StoryAnchor = () => { x: number; y: number } | null;
export interface StoryLine extends SpokenWords {
    /** Viewport pixels, normally the speaker's crown. Null when off camera. */
    readonly anchor?: StoryAnchor;
    /** For takes indexed by number. Text still gives the full spoken wording. */
    readonly values?: Readonly<Record<string, number>>;
}

/** Project a moving mark in the game camera, using the canvas's displayed size. */
export function worldAnchor(shell: Shell, point: () => readonly [number, number, number] | null): StoryAnchor {
    const camera = shell.stage.camera;
    const mark = camera.getPosition().clone(), pixel = mark.clone();
    return () => {
        const pos = point();
        if (!pos || !camera.camera) return null;
        camera.camera.worldToScreen(mark.set(...pos), pixel);
        return pixel.z > 0 ? pixel : null;
    };
}

const names = Object.fromEntries(Object.entries(cast).filter(([id]) => id !== 'voice').map(([id, actor]) => [id, actor.names[0]]));
const registered = new WeakMap<Shell, Map<string, SpokenWords>>();
const releaseCard = new WeakMap<Shell, () => void>();

// Follow the displayed actor through the final question hold. Release immediately on
// leaving the part, clearing the speaker or handing the same card to another line.
function positionCard(shell: Shell, line: StoryLine, signal?: AbortSignal) {
    releaseCard.get(shell)?.();
    const { card: { element }, speaker } = shell.captions;
    element.dataset.story = 'true';
    // A short caption can sit much closer to an actor near the edge than a full
    // two-row one. Observe layout changes without forcing layout on every frame.
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([box]) => {
        if (box?.contentRect.width) element.style.setProperty('--story-half', Math.ceil(box.contentRect.width / 2) + 'px');
    });
    size?.observe(element);
    let lastX = '', lastY = '';
    function place() {
        const mark = line.anchor?.();
        const here = mark && mark.x >= 0 && mark.y >= 0 && mark.x <= innerWidth && mark.y <= innerHeight;
        const x = Math.round(here ? mark.x : innerWidth / 2) + 'px';
        const y = Math.round(here ? mark.y - 16 : innerHeight * 0.21) + 'px';
        if (x !== lastX) element.style.setProperty('--story-x', lastX = x);
        if (y !== lastY) element.style.setProperty('--story-y', lastY = y);
    }
    const offFrame = line.anchor ? shell.stage.frames.onFrame(place) : () => {};
    const offCard = speaker.subscribe(() => {
        if (speaker.state().plan?.line !== line.id) release();
    });
    function release() {
        if (releaseCard.get(shell) !== release) return;
        releaseCard.delete(shell);
        offFrame();
        offCard();
        size?.disconnect();
        signal?.removeEventListener('abort', cancel);
        // The shell normally fades near the bottom. Don't flash there for a
        // frame when releasing a card that was above a speaker instead.
        element.dataset.story = 'false';
        element.style.removeProperty('--story-half');
        element.style.removeProperty('--story-x');
        element.style.removeProperty('--story-y');
    }
    function cancel() {
        release();
        if (speaker.state().plan?.line === line.id) speaker.clear();
    }
    releaseCard.set(shell, release);
    signal?.addEventListener('abort', cancel);
    place();
    return release;
}

/** Speak the supplied current wording with the shell's one reader and caption card.
 * A changed line with a reused script ID must change its caption and recording together. */
export async function sayStory(shell: Shell, line: StoryLine, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return;
    let known = registered.get(shell);
    if (!known) {
        registered.set(shell, known = new Map());
        shell.captions.setNames(names);
    }
    // The script's two inserted rows are +0 and +707. The caption library requires an alphanumeric start.
    const id = line.id.replaceAll('+', 'plus-');
    const speaker = speakerId(line.speaker);
    const previous = known.get(id);
    if (previous?.speaker !== speaker || previous.text !== line.text) {
        const words = { id, speaker, text: line.text };
        const issues = shell.captions.add({ lines: [{ id, speaker, intent: 'story', everyLevel: { text: line.text } }] }, 'story');
        if (issues.length) {
            issues.forEach(shell.onError);
            return;
        }
        known.set(id, words);
        bindStoryLine(shell.sound.voice, words);
    }
    // say() clears the old caption synchronously before loading a take.
    const playing = shell.captions.say(id, line.values, signal);
    const release = positionCard(shell, { ...line, id }, signal);
    try {
        await playing;
    } catch (error) {
        if (!signal?.aborted && !isClockCancelled(error)) throw error;
    } finally {
        if (shell.captions.speaker.state().plan?.line !== id) release();
    }
}
