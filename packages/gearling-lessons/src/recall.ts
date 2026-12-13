import { SAVE_SECTION, type SaveSink } from './shape.ts';
import { seededList, type Seed } from './random.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;
export const EIGHT_SKILLS = [
    'string-comparison',
    'addition',
    'making-ten',
    'one-sided-equality',
    'laying-equal-units',
    'two-sided-equality',
    'missing-length',
    'repairing-equations',
] as const;

export type SkillId = typeof EIGHT_SKILLS[number];
export type WorkKind = 'work' | 'practice' | 'story-sunrise' | 'stick-reading';

export type WorkEvidence = {
    readonly atMs: number;
    readonly localDate: string;
    readonly sessionId: string;
    readonly kind: WorkKind;
};

export type DelayedPass = {
    readonly check: 1 | 2;
    readonly setId: string;
    readonly atMs: number;
    readonly localDate: string;
    readonly sessionId: string;
};

export type SkillProgress = {
    readonly skill: SkillId;
    readonly finish: {
        readonly atMs: number;
        readonly localDate: string;
        readonly sessionId: string;
        readonly source: 'fixed-list' | 'opener' | 'story';
    } | null;
    readonly lastWork: WorkEvidence | null;
    readonly delayedPasses: readonly DelayedPass[];
    readonly completedSetIds: readonly string[];
};

export type ClockEvidence = {
    readonly nowMs: number;
    readonly localDate: string;
    readonly sessionId: string;
    readonly reliable: boolean;
};

export type RecallEligibility = {
    readonly due: boolean;
    readonly nextCheck: 1 | 2 | null;
    readonly dueMs: number;
    readonly reason: 'due' | 'beyond-demo' | 'no-finish' | 'complete' | 'unreliable-date'
        | 'backward-time' | 'same-session' | 'same-local-date' | 'too-soon';
};

function validDate(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function validTime(value: number): boolean {
    return Number.isFinite(value) && value >= 0;
}

export function recordSkillWork(progress: SkillProgress, work: WorkEvidence): SkillProgress {
    if (work.kind === 'story-sunrise' || work.kind === 'stick-reading') return progress;
    if (progress.lastWork && work.atMs < progress.lastWork.atMs) return progress;
    return { ...progress, lastWork: work };
}

export function recallEligibility(progress: SkillProgress, clock: ClockEvidence): RecallEligibility {
    const notDue = (reason: RecallEligibility['reason']): RecallEligibility => ({
        due: false, nextCheck: null, dueMs: Number.MAX_SAFE_INTEGER, reason,
    });
    if (progress.skill === 'making-ten') return notDue('beyond-demo');
    if (!progress.finish || progress.finish.source !== 'fixed-list' || !progress.lastWork) return notDue('no-finish');
    if (progress.delayedPasses.length >= 2) return notDue('complete');
    if (!clock.reliable || !validDate(clock.localDate) || !validDate(progress.lastWork.localDate)
        || !validDate(progress.finish.localDate) || !validTime(clock.nowMs)
        || !validTime(progress.lastWork.atMs) || !validTime(progress.finish.atMs)
        || progress.delayedPasses.some((pass) => !validDate(pass.localDate) || !validTime(pass.atMs))) {
        return notDue('unreliable-date');
    }
    if (clock.nowMs < progress.lastWork.atMs || clock.nowMs < progress.finish.atMs
        || progress.delayedPasses.some((pass) => clock.nowMs < pass.atMs)) {
        return notDue('backward-time');
    }
    if (clock.sessionId === progress.lastWork.sessionId) return notDue('same-session');
    if (clock.localDate <= progress.lastWork.localDate) return notDue('same-local-date');
    let dueMs = progress.lastWork.atMs + DAY_MS;
    const nextCheck = progress.delayedPasses.length === 0 ? 1 : 2;
    if (nextCheck === 2) {
        const first = progress.delayedPasses[0]!;
        dueMs = Math.max(dueMs, progress.finish.atMs + WEEK_MS, first.atMs + DAY_MS);
        if (clock.sessionId === first.sessionId) return notDue('same-session');
        if (clock.localDate <= first.localDate) return notDue('same-local-date');
    }
    if (clock.nowMs < dueMs) return notDue('too-soon');
    return { due: true, nextCheck, dueMs, reason: 'due' };
}

export type AdditionFact = {
    readonly addends: readonly number[];
    readonly total: number;
};

export function factKey(fact: AdditionFact): string {
    return JSON.stringify({ addends: [...fact.addends].sort((a, b) => a - b), total: fact.total });
}

export type RecallPrompt = {
    readonly id: string;
    readonly skill: SkillId;
    readonly fact: AdditionFact;
    readonly action: 'build' | 'read-stick' | 'story';
    readonly taught: boolean;
    readonly lastShownMs: number | null;
};

export type MixedItem = {
    readonly prompt: RecallPrompt;
    readonly scored: boolean;
};

export type MixedSet = {
    readonly setId: string;
    readonly clock: ClockEvidence;
    readonly items: readonly MixedItem[];
    readonly nextChecks: Readonly<Record<string, 1 | 2>>;
    readonly held: boolean;
};

export type MixedPlanInput = {
    readonly setId: string;
    readonly seed: Seed;
    readonly save: SaveSink;
    readonly clock: ClockEvidence;
    readonly progress: readonly SkillProgress[];
    readonly candidates: readonly RecallPrompt[];
    readonly familiarSkillIds: readonly SkillId[];
    readonly exposedFactKeys: readonly string[];
};

export type MixedPlanResult =
    | { readonly held: true; readonly set: MixedSet }
    | { readonly held: false; readonly reason: 'no-due-skills' | 'no-legal-draw' | 'save-failed'; readonly retry?: MixedSet };

function legalPrompts(input: MixedPlanInput): RecallPrompt[] {
    const exposed = new Set(input.exposedFactKeys);
    return input.candidates.filter((prompt) => {
        if (prompt.taught || prompt.action === 'story') return false;
        if (prompt.skill === 'laying-equal-units' && prompt.action !== 'build') return false;
        const key = factKey(prompt.fact);
        if (exposed.has(key)) return false;
        if (prompt.lastShownMs !== null && input.clock.nowMs - prompt.lastShownMs < DAY_MS) return false;
        return true;
    });
}

export async function planMixedSet(input: MixedPlanInput): Promise<MixedPlanResult> {
    const due = input.progress.map((progress) => ({ progress, eligible: recallEligibility(progress, input.clock) }))
        .filter((entry) => entry.eligible.due)
        .sort((a, b) => a.eligible.dueMs - b.eligible.dueMs || a.progress.skill.localeCompare(b.progress.skill))
        .slice(0, 3);
    if (due.length === 0) return { held: false, reason: 'no-due-skills' };
    const legal = legalPrompts(input);
    const usedPrompts = new Set<string>();
    const usedFacts = new Set<string>();
    const triples = new Map<SkillId, RecallPrompt[]>();
    for (const { progress } of due) {
        const available = seededList(legal.filter((prompt) => prompt.skill === progress.skill
            && !usedPrompts.has(prompt.id) && !usedFacts.has(factKey(prompt.fact))), `${input.seed}:${input.setId}:${progress.skill}`);
        const triple = available.slice(0, 3);
        if (triple.length !== 3 || new Set(triple.map((prompt) => factKey(prompt.fact))).size !== 3) {
            return { held: false, reason: 'no-legal-draw' };
        }
        triples.set(progress.skill, triple);
        for (const prompt of triple) {
            usedPrompts.add(prompt.id);
            usedFacts.add(factKey(prompt.fact));
        }
    }
    const items: MixedItem[] = [];
    if (due.length === 1) {
        const skill = due[0]!.progress.skill;
        const triple = triples.get(skill)!;
        const familiar = seededList(legal.filter((prompt) => prompt.skill !== skill
            && input.familiarSkillIds.includes(prompt.skill) && !usedPrompts.has(prompt.id)
            && !usedFacts.has(factKey(prompt.fact))), `${input.seed}:${input.setId}:familiar`).slice(0, 2);
        if (familiar.length !== 2 || new Set([skill, ...familiar.map((prompt) => prompt.skill)]).size > 3) {
            return { held: false, reason: 'no-legal-draw' };
        }
        items.push(
            { prompt: triple[0]!, scored: true },
            { prompt: familiar[0]!, scored: false },
            { prompt: triple[1]!, scored: true },
            { prompt: familiar[1]!, scored: false },
            { prompt: triple[2]!, scored: true },
        );
    } else {
        for (let round = 0; round < 3; round++) {
            for (const { progress } of due) {
                items.push({ prompt: triples.get(progress.skill)![round]!, scored: true });
            }
        }
    }
    const nextChecks: Record<string, 1 | 2> = {};
    for (const { progress, eligible } of due) nextChecks[progress.skill] = eligible.nextCheck!;
    const set: MixedSet = { setId: input.setId, clock: input.clock, items, nextChecks, held: false };
    try {
        await input.save(SAVE_SECTION, { kind: 'mixed-set-held', set });
    } catch {
        return { held: false, reason: 'save-failed', retry: set };
    }
    return { held: true, set: { ...set, held: true } };
}

export type MixedAnswer = {
    readonly promptId: string;
    readonly correct: boolean;
    readonly first: boolean;
    readonly helped: boolean;
};

export type MixedScore = {
    readonly skill: SkillId;
    readonly independentCorrect: number;
    readonly passed: boolean;
    readonly awardedCheck: 1 | 2 | null;
    readonly practicePromptIds: readonly string[];
    readonly progress: SkillProgress;
};

export function scoreMixedSet(
    set: MixedSet,
    answers: readonly MixedAnswer[],
    progress: readonly SkillProgress[],
    completed: ClockEvidence,
): MixedScore[] {
    if (!set.held) throw new Error('hold and save the whole mixed set before revealing results');
    const scores: MixedScore[] = [];
    for (const [skillText, next] of Object.entries(set.nextChecks)) {
        const skill = skillText as SkillId;
        const original = progress.find((item) => item.skill === skill);
        if (!original) throw new Error(`missing progress for ${skill}`);
        if (original.completedSetIds.includes(set.setId)) {
            scores.push({
                skill, independentCorrect: 0, passed: false, awardedCheck: null, practicePromptIds: [], progress: original,
            });
            continue;
        }
        const items = set.items.filter((item) => item.scored && item.prompt.skill === skill);
        if (items.length !== 3) throw new Error('a delayed check keeps all three scored items');
        const own = items.map((item) => {
            const answer = answers.find((candidate) => candidate.promptId === item.prompt.id);
            if (!answer) throw new Error(`missing held answer for ${item.prompt.id}`);
            return { item, answer };
        });
        const helped = own.some(({ answer }) => answer.helped);
        const independentCorrect = own.filter(({ answer }) => answer.correct && answer.first && !answer.helped).length;
        const reliableCompletion = completed.reliable && validDate(completed.localDate) && validTime(completed.nowMs)
            && completed.nowMs >= set.clock.nowMs;
        const passed = reliableCompletion && !helped && independentCorrect >= 2;
        const pass: DelayedPass = {
            check: next,
            setId: set.setId,
            atMs: completed.nowMs,
            localDate: completed.localDate,
            sessionId: completed.sessionId,
        };
        const updated: SkillProgress = {
            ...original,
            lastWork: {
                atMs: completed.nowMs,
                localDate: completed.localDate,
                sessionId: completed.sessionId,
                kind: 'work',
            },
            delayedPasses: passed ? [...original.delayedPasses, pass] : original.delayedPasses,
            completedSetIds: [...original.completedSetIds, set.setId],
        };
        scores.push({
            skill,
            independentCorrect,
            passed,
            awardedCheck: passed ? next : null,
            practicePromptIds: own.filter(({ answer }) => !answer.correct || answer.helped || !answer.first)
                .map(({ item }) => item.prompt.id),
            progress: updated,
        });
    }
    return scores;
}
