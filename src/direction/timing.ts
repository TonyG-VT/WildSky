import measured from '../../content/story/voice-onsets.json';
import markers from '../../content/voice/temporary/markers.json';
import type { Line } from './sheet.ts';

interface Take { file: string; sample: number; rate: number }
const takes: Record<string, Take> = measured;
const temporaryStarts: Record<string, { starts: number[] }> = markers;

export const recording = (line: Line) => takes[line.caption];
export const temporary = (line: Line) => !!temporaryStarts[line.caption];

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
