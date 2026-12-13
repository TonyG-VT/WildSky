import type { BeforeEvent, SaveRecord, SaveSink } from '../src/shape.ts';

export function saveRecorder(failKinds: string[] = []) {
    const records: SaveRecord[] = [];
    const failures = new Set(failKinds);
    const save: SaveSink = async (_section, record) => {
        if (failures.has(record.kind as string)) {
            failures.delete(record.kind as string);
            throw new Error('planted save failure');
        }
        records.push(JSON.parse(JSON.stringify(record)) as SaveRecord);
    };
    return { save, records };
}

export function before(attemptId: string, earlierHelp: BeforeEvent['earlierHelp'] = []): BeforeEvent {
    return {
        attemptId,
        holder: 'child',
        pendingMove: { objectId: `${attemptId}-object`, from: 'tray', to: 'work' },
        answer: 3,
        aid: null,
        objects: [{ id: `${attemptId}-object`, place: 'tray', state: { marked: true } }],
        earlierHelp,
    };
}
