export const RECORDED_ANSWER_BOUNDS = {
    firstDay: { minimum: 21, maximum: 34 },
    morning: { minimum: 16, maximum: 24 },
    weekLater: { minimum: 18, maximum: 28 },
    allThree: { minimum: 55, maximum: 86 },
} as const;

export const CLEAN_PATH_COUNT = 55;
export const PLANNING_MIDDLE = 60;
export const MIDDLE_HALF = { minimum: 58, maximum: 63 } as const;

export type VisitCounts = {
    readonly firstDay: number;
    readonly morning: number;
    readonly weekLater: number;
};

export function checkRecordedAnswerBounds(counts: VisitCounts): string[] {
    const problems: string[] = [];
    for (const key of ['firstDay', 'morning', 'weekLater'] as const) {
        const bounds = RECORDED_ANSWER_BOUNDS[key];
        if (!Number.isInteger(counts[key]) || counts[key] < bounds.minimum || counts[key] > bounds.maximum) {
            problems.push(`${key} must contain ${bounds.minimum} to ${bounds.maximum} recorded answers`);
        }
    }
    const all = counts.firstDay + counts.morning + counts.weekLater;
    if (all < RECORDED_ANSWER_BOUNDS.allThree.minimum || all > RECORDED_ANSWER_BOUNDS.allThree.maximum) {
        problems.push('all three visits must contain 55 to 86 recorded answers');
    }
    return problems;
}
