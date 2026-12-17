// The marker check. A part of run.json with no beat sheet yet carries a marker: its row in the approved
// plan's table "What every scene must cover" (PLAN-APPROVED.md, B5) and the stop that brings the part.
// The marker goes when the sheet lands, so the list only shrinks.
import { existsSync } from 'node:fs';

// The 17 parts that had no sheet on 17 Dec 2026. Take parts off, never add one: markers.test.ts pins them.
export const ceiling = [
    'pick', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1', 'bakery-2', 'bea-1', 'bridge',
    'card-next-day', 'mill-2', 'bea-2', 'card-week-later', 'mill-3', 'bea-3', 'dock', 'ending'
];
const firstStretch = ['pick', 'ferry', 'way-in', 'town', 'roost'];
const text = value => typeof value === 'string' && value.trim().length > 0;

// A broken marker still marks its part, so it fails here for its missing row or stop.
export const marked = part => part?.marker !== undefined;

// First-stretch lines go to their own reporter: they gate from step 4b on, the rest gate now.
export function markers(read, problem, firstStretchProblem) {
    const parts = read('content/story/run.json')?.parts;
    if (!Array.isArray(parts)) return problem('markers: run.json has no parts');
    for (const part of parts) {
        const id = part?.id;
        const sheet = existsSync(`content/story/beats/${id}.json`);
        if (!marked(part)) {
            if (!sheet) problem(`markers: ${id} has no beat sheet and no marker`);
            continue;
        }
        if (sheet) problem(`markers: ${id} has a beat sheet, so its marker must go`);
        if (!text(part.marker?.row)) problem(`markers: ${id} marker names no plan row`);
        if (!text(part.marker?.stop)) problem(`markers: ${id} marker names no stop`);
        if (!ceiling.includes(id)) problem(`markers: ${id} can't be marked, because the marker list only shrinks`);
        if (firstStretch.includes(id)) firstStretchProblem(`markers-first-stretch: ${id} is still marked`);
    }
}
