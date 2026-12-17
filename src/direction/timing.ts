import measured from '../../content/story/voice-onsets.json';
import markers from '../../content/voice/temporary/markers.json';
import type { Line, Scene } from './sheet.ts';

interface Take { file: string; sample: number; rate: number }
const takes: Record<string, Take> = measured;
const temporaryStarts: Record<string, { starts: number[] }> = markers;

export const recording = (line: Line) => takes[line.caption];
export const temporary = (line: Line) => !!temporaryStarts[line.caption];

// The Director's "Hear ... in place of ..." notes are an optional listen.
// Use the entire alternate take, including its caption and word times. Keep
// the script keys for choices and saves. Never swap the two Rafi branches
// or use the unrecorded island count.
export function proposedTakes(scene: Scene): Scene {
    const lines = { ...scene.lines };
    for (const id of Object.keys(lines)) {
        const other = scene.lines[id + '-b'];
        if (!other || !recording(other)) continue;
        if (scene.proposals?.some(p => p.basis.startsWith('Hear ' + other.caption + ' in place of ' + id + ':')))
            lines[id] = other;
    }
    return { ...scene, lines };
}

export function onset(line: Line) {
    const take = recording(line);
    return take ? take.sample / take.rate : line.start;
}

// Retain authored trims unless they would cut into the first word. Allow
// at least the mixer's 12 ms opening fade before that first sample.
export const voiceOffset = (line: Line) => Math.max(0, Math.min(line.start - .045, onset(line) - .012));

export function captionWords(line: Line, audible = onset(line)) {
    const starts = temporaryStarts[line.caption]?.starts;
    return line.words.map(([, start, end], i) => ({
        start: i === 0 ? audible : Math.max(audible, starts?.[i] ?? line.captionStarts?.[i] ?? start),
        end: starts ? (starts[i + 1] ?? line.last) : end
    }));
}
