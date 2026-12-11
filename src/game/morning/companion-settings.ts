export type CompanionSteps = 'ramp' | 'skills';
export type CompanionLadders = 'hoist' | 'wait';

export interface MorningCompanionSettings {
    steps: CompanionSteps;
    ladders: CompanionLadders;
    perchEnabled: boolean;
    gearlingCount: 1 | 3 | 4 | 10;
    seed: string;
    initialSide: 1 | -1;
}

export function morningCompanionSettings(search: string): MorningCompanionSettings {
    const query = new URLSearchParams(search);
    const steps = query.get('steps');
    const ladders = query.get('ladders');
    const count = Number(query.get('gearlings'));
    return {
        // NOT DECIDED: the user picks. Temporary so the game runs.
        steps: steps === 'ramp' || steps === 'skills' ? steps : 'skills',
        // NOT DECIDED: the user picks. Temporary so the game runs.
        ladders: ladders === 'hoist' || ladders === 'wait' ? ladders : 'wait',
        // NOT DECIDED: the user picks. Temporary so the game runs.
        perchEnabled: query.get('perch') === '1',
        gearlingCount: count === 3 || count === 4 || count === 10 ? count : 1,
        seed: query.get('seed') || 'morning',
        initialSide: -1,
    };
}
