import type { SaveSink } from './shape.ts';
import { lessonSection } from './section.ts';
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
        | 'backward-time' | 'same-session' | 'same-local-date' | 'too-soon' | 'invalid-history';
};

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(5, 7));
    const day = Number(value.slice(8));
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year > 0 && day > 0 && day <= (lengths[month - 1] ?? 0);
}

function validTime(value: number): boolean {
    return Number.isFinite(value) && value >= 0;
}

export function recordSkillWork(progress: SkillProgress, work: WorkEvidence): SkillProgress {
    if (work.kind === 'story-sunrise' || work.kind === 'stick-reading') return progress;
    if (!validDate(work.localDate) || !validTime(work.atMs)) return progress;
    if (progress.lastWork && (work.atMs < progress.lastWork.atMs || work.localDate < progress.lastWork.localDate)) return progress;
    return { ...progress, lastWork: work };
}

export function recallEligibility(progress: SkillProgress, clock: ClockEvidence): RecallEligibility {
    const notDue = (reason: RecallEligibility['reason']): RecallEligibility => ({
        due: false, nextCheck: null, dueMs: Number.MAX_SAFE_INTEGER, reason,
    });
    if (progress.skill === 'making-ten') return notDue('beyond-demo');
    if (!progress.finish || progress.finish.source !== 'fixed-list' || !progress.lastWork) return notDue('no-finish');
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
    const [first, second] = progress.delayedPasses;
    if (progress.delayedPasses.length > 2
        || (first && (first.check !== 1 || first.atMs < progress.finish.atMs + DAY_MS
            || first.localDate <= progress.finish.localDate || first.sessionId === progress.finish.sessionId))
        || (first && second && (second.check !== 2 || second.setId === first.setId
            || second.atMs < Math.max(first.atMs + DAY_MS, progress.finish.atMs + WEEK_MS)
            || second.localDate <= first.localDate || second.sessionId === first.sessionId))) {
        return notDue('invalid-history');
    }
    if (second) return notDue('complete');
    if (clock.sessionId === progress.lastWork.sessionId) return notDue('same-session');
    if (clock.localDate <= progress.lastWork.localDate) return notDue('same-local-date');
    let dueMs = Math.max(progress.lastWork.atMs, progress.finish.atMs) + DAY_MS;
    if (first) {
        dueMs = Math.max(dueMs, progress.finish.atMs + WEEK_MS, first.atMs + DAY_MS);
        if (clock.sessionId === first.sessionId) return notDue('same-session');
        if (clock.localDate <= first.localDate) return notDue('same-local-date');
    }
    if (clock.nowMs < dueMs) return notDue('too-soon');
    return { due: true, nextCheck: first ? 2 : 1, dueMs, reason: 'due' };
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
    readonly workAtStart: Readonly<Record<string, string>>;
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

// Encode only scheduling evidence, in a fixed order independent of JSON object key order.
function workKey({ finish, lastWork, delayedPasses, completedSetIds }: SkillProgress): string {
    return JSON.stringify([
        finish && [finish.source, finish.atMs, finish.localDate, finish.sessionId],
        lastWork && [lastWork.kind, lastWork.atMs, lastWork.localDate, lastWork.sessionId],
        delayedPasses.map((pass) => [pass.check, pass.setId, pass.atMs, pass.localDate, pass.sessionId]),
        completedSetIds,
    ]);
}

// Try alternatives when an earlier pick would leave too few distinct facts for a later skill.
// Each pool is shuffled once. Try combinations in that order, never permutations of the same picks.
function drawMixed(input: MixedPlanInput, skills: readonly SkillId[]): MixedItem[] | null {
    const legal = legalPrompts(input);
    const seed = `${input.seed}:${input.setId}`;
    const groups = skills.map((skill) => ({
        scored: true, size: 3, choices: seededList(legal.filter((p) => p.skill === skill), `${seed}:${skill}`),
    }));
    if (skills.length === 1) {
        const familiar = legal.filter((p) => p.skill !== skills[0] && input.familiarSkillIds.includes(p.skill));
        groups.push({ scored: false, size: 2, choices: seededList(familiar, `${seed}:familiar`) });
    }
    // Fill scarce pools first, while preserving due order for the child.
    const order = groups.map((_, index) => index)
        .sort((a, b) => groups[a]!.choices.length - groups[b]!.choices.length);
    const picks = groups.map((): RecallPrompt[] => []);
    const ids = new Set<string>();
    const facts = new Set<string>();
    function draw(index: number, start: number): boolean {
        const position = order[index];
        if (position === undefined) return true;
        const group = groups[position]!;
        const chosen = picks[position]!;
        if (chosen.length === group.size) return draw(index + 1, 0);
        const remaining = group.size - chosen.length;
        for (let i = start; i <= group.choices.length - remaining; i++) {
            const prompt = group.choices[i]!;
            if (!group.scored && chosen[0] && prompt.skill !== chosen[0].skill) continue;
            const fact = factKey(prompt.fact);
            if (ids.has(prompt.id) || facts.has(fact)) continue;
            chosen.push(prompt);
            ids.add(prompt.id);
            facts.add(fact);
            if (draw(index, i + 1)) return true;
            chosen.pop();
            ids.delete(prompt.id);
            facts.delete(fact);
        }
        return false;
    }
    if (!draw(0, 0)) return null;
    const items: MixedItem[] = [];
    for (let round = 0; round < 3; round++) {
        groups.forEach((group, index) => {
            const prompt = picks[index]![round];
            if (prompt) items.push({ prompt, scored: group.scored });
        });
    }
    return items;
}

export async function planMixedSet(input: MixedPlanInput): Promise<MixedPlanResult> {
    const due = input.progress.map((progress) => ({ progress, eligible: recallEligibility(progress, input.clock) }))
        .filter((entry) => entry.eligible.due)
        .sort((a, b) => a.eligible.dueMs - b.eligible.dueMs || a.progress.skill.localeCompare(b.progress.skill))
        .slice(0, 3);
    if (due.length === 0) return { held: false, reason: 'no-due-skills' };
    const skills = due.map(({ progress }) => progress.skill);
    if (new Set(skills).size !== skills.length) throw new Error('expected one progress record per skill');
    const items = drawMixed(input, skills);
    if (!items) return { held: false, reason: 'no-legal-draw' };
    const nextChecks: Record<string, 1 | 2> = {};
    const workAtStart: Record<string, string> = {};
    for (const { progress, eligible } of due) {
        nextChecks[progress.skill] = eligible.nextCheck!;
        workAtStart[progress.skill] = workKey(progress);
    }
    const set: MixedSet = { setId: input.setId, clock: { ...input.clock }, items, nextChecks, workAtStart, held: false };
    const committed = { ...set, held: true };
    try {
        await lessonSection(input.save).write({ kind: 'mixed-set-held', set: committed }, `mixed:${input.setId}`, committed);
    } catch {
        return { held: false, reason: 'save-failed', retry: set };
    }
    return { held: true, set: committed };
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
    const checks = Object.entries(set.nextChecks);
    if (checks.length < 1 || checks.length > 3 || set.items.length !== (checks.length === 1 ? 5 : checks.length * 3)
        || set.items.filter((item) => item.scored).length !== checks.length * 3) {
        throw new Error('incomplete mixed set of scored and familiar items');
    }
    const ids = new Set(set.items.map(({ prompt }) => prompt.id));
    const facts = new Set(set.items.map(({ prompt }) => factKey(prompt.fact)));
    if (ids.size !== set.items.length || facts.size !== set.items.length) throw new Error('duplicate prompt or fact');
    const byId = new Map(answers.map((answer) => [answer.promptId, answer]));
    if (answers.length !== ids.size || byId.size !== ids.size || answers.some((answer) => !ids.has(answer.promptId))) {
        throw new Error('expected one answer for every held prompt, including familiar jobs');
    }
    const reliableCompletion = completed.reliable && validDate(completed.localDate) && validTime(completed.nowMs)
        && completed.nowMs >= set.clock.nowMs && completed.localDate >= set.clock.localDate;
    const scores: MixedScore[] = [];
    for (const [skillText, next] of checks) {
        const skill = skillText as SkillId;
        const original = progress.find((item) => item.skill === skill);
        if (!original) throw new Error(`missing progress for ${skill}`);
        // The start time determines eligibility. Never advance a different stage or overwrite later work.
        if (!reliableCompletion || original.completedSetIds.includes(set.setId)
            || original.delayedPasses.some((pass) => pass.setId === set.setId)
            || set.workAtStart[skill] !== workKey(original)
            || recallEligibility(original, set.clock).nextCheck !== next) {
            scores.push({
                skill, independentCorrect: 0, passed: false, awardedCheck: null, practicePromptIds: [], progress: original,
            });
            continue;
        }
        const items = set.items.filter((item) => item.scored && item.prompt.skill === skill);
        if (items.length !== 3) throw new Error('a delayed check keeps all three scored items');
        const own = items.map((item) => ({ item, answer: byId.get(item.prompt.id)! }));
        const helped = own.some(({ answer }) => answer.helped);
        const independentCorrect = own.filter(({ answer }) => answer.correct && answer.first && !answer.helped).length;
        const passed = !helped && independentCorrect >= 2;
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
