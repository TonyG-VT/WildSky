// The game's lines indexed by id, with the table of what each reading level shows.
// This library works without an engine or the DOM.
import levelsData from '../rh-reading-lines/levels.json' with { type: 'json' };
import type { LevelTable, Line, LinesFile } from '../rh-reading-lines/types.ts';

export const LEVEL_TABLE = levelsData as unknown as LevelTable;

export interface LineLibrary {
    readonly table: LevelTable;
    get(id: string): Line | undefined;
    has(id: string): boolean;
    ids(): string[];
}

function isLinesFile(value: unknown): value is LinesFile {
    return typeof value === 'object' && value !== null && Array.isArray((value as { lines?: unknown }).lines);
}

/** A library from lines files (anything that isn't one is skipped). A later file's line wins an id. */
export function createLineLibrary(files: Iterable<unknown>, table: LevelTable = LEVEL_TABLE): LineLibrary {
    const byId = new Map<string, Line>();
    for (const file of files) {
        if (!isLinesFile(file)) continue;
        for (const line of file.lines) {
            if (typeof line?.id === 'string') byId.set(line.id, line);
        }
    }
    return {
        table,
        get: (id) => byId.get(id),
        has: (id) => byId.has(id),
        ids: () => [...byId.keys()]
    };
}
