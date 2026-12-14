import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    DAY_MS,
    EIGHT_SKILLS,
    WEEK_MS,
    assessShortDock,
    createPrivateSet,
    factKey,
    planMixedSet,
    recallEligibility,
    recordSkillWork,
    scoreMixedSet,
    type ClockEvidence,
    type DockAttempt,
    type MixedPlanInput,
    type MixedSet,
    type RecallPrompt,
    type SkillId,
    type SkillProgress,
} from '../src/index.ts';
import { saveRecorder } from './helpers.ts';

const T0 = 1_800_000_000_000;
const clock = (nowMs: number, localDate: string, sessionId: string): ClockEvidence => ({
    nowMs, localDate, sessionId, reliable: true,
});

function progress(skill: SkillId, atMs = T0, localDate = '2026-12-01', sessionId = 'finish'): SkillProgress {
    return {
        skill,
        finish: { atMs, localDate, sessionId, source: 'fixed-list' },
        lastWork: { atMs, localDate, sessionId, kind: 'work' },
        delayedPasses: [],
        completedSetIds: [],
    };
}

function prompts(skill: SkillId, prefix: string, start: number, action: RecallPrompt['action'] = 'build'): RecallPrompt[] {
    return [0, 1, 2].map((offset) => ({
        id: `${prefix}-${offset}`,
        skill,
        fact: { addends: [start + offset, 1], total: start + offset + 1 },
        action,
        taught: false,
        lastShownMs: null,
    }));
}

function dock(attempt: Partial<DockAttempt> & Pick<DockAttempt, 'attemptId' | 'skill' | 'phase'>): DockAttempt {
    return {
        kind: 'build', first: true, correct: true, helped: false, numbersKey: attempt.attemptId, ...attempt,
    };
}

test('three private first attempts are saved before any result can be revealed', async () => {
    const recorder = saveRecorder();
    const set = createPrivateSet('return-one', recorder.save);
    assert.equal(set.reveal(), null);
    await set.recordFirst({ slotId: 'one', choiceId: 'a', correct: true, numbersKey: '1+2' });
    await set.recordFirst({ slotId: 'two', choiceId: 'b', correct: false, numbersKey: '2+3' });
    assert.equal(set.reveal(), null);
    assert.equal(recorder.records.length, 2);
    await set.recordFirst({ slotId: 'three', choiceId: 'c', correct: true, numbersKey: '3+4' });
    const revealed = set.reveal();
    assert.equal(revealed?.attempts.length, 3);
    assert.equal(revealed?.independentCount, 2);
    assert.equal(revealed?.nextWork, 'alone');
    assert.equal(recorder.records.length, 3);
    await set.recordFirst({ slotId: 'three', choiceId: 'c', correct: true, numbersKey: '3+4' });
    assert.equal(recorder.records.length, 3);
    await assert.rejects(() => set.recordFirst({ slotId: 'three', choiceId: 'new', correct: true, numbersKey: '9+9' }), /keeps the first attempt/);
});

test('private help marks its choice and every choice it taught, even when marked later', async () => {
    const set = createPrivateSet('return-help', saveRecorder().save);
    await set.recordFirst({ slotId: 'one', choiceId: 'a', correct: true, numbersKey: 'a1' });
    await set.markHelp('a', ['b']);
    await set.recordFirst({ slotId: 'two', choiceId: 'b', correct: true, numbersKey: 'b2' });
    await set.recordFirst({ slotId: 'three', choiceId: 'c', correct: true, numbersKey: 'c3' });
    const revealed = set.reveal();
    assert.deepEqual(revealed?.attempts.map((attempt) => attempt.helped), [true, true, false]);
    assert.equal(revealed?.independentCount, 1);
    assert.equal(revealed?.nextWork, 'together');
    assert.equal(revealed?.attempts.length, 3, 'help never shrinks the denominator');
});

test('each missed opener is repaired from its original state and practised once with different numbers', async () => {
    const set = createPrivateSet('return-repair', saveRecorder().save);
    await set.recordFirst({ slotId: 'one', choiceId: 'a', correct: false, numbersKey: 'old-a' });
    await set.recordFirst({ slotId: 'two', choiceId: 'b', correct: true, numbersKey: 'old-b' });
    await set.recordFirst({ slotId: 'three', choiceId: 'c', correct: false, numbersKey: 'old-c' });
    assert.throws(() => set.repairPlan([
        { slotId: 'one', choiceId: 'pa', numbersKey: 'old-a' },
        { slotId: 'three', choiceId: 'pc', numbersKey: 'new-c' },
    ]), /different numbers/);
    const plan = set.repairPlan([
        { slotId: 'one', choiceId: 'pa', numbersKey: 'new-a' },
        { slotId: 'three', choiceId: 'pc', numbersKey: 'new-c' },
    ]);
    assert.equal(plan?.length, 2);
    assert.deepEqual(plan?.map((item) => item.originalNumbersKey), ['old-a', 'old-c']);
    assert.ok(plan?.every((item) => item.earnsPoint === false));
});

test('a failed private save holds the result and preserves the choice for retry', async () => {
    const recorder = saveRecorder(['private-first-attempt']);
    const set = createPrivateSet('return-save', recorder.save);
    const first = { slotId: 'one', choiceId: 'a', correct: true, numbersKey: 'a' };
    assert.equal((await set.recordFirst(first)).saved, false);
    assert.equal(set.reveal(), null);
    assert.equal(set.snapshot().pending?.choiceId, 'a');
    assert.equal((await set.recordFirst(first)).saved, true);
    assert.equal(set.snapshot().pending, null);
});

test('the short dock passes one independent first build on the original or fresh follow-up', () => {
    const original = assessShortDock([dock({ attemptId: 'original', skill: 'length', phase: 'original' })]);
    assert.equal(original['length']?.localPass, true);
    const followUp = assessShortDock([
        dock({ attemptId: 'old', skill: 'length', phase: 'original', correct: false, numbersKey: 'old' }),
        dock({ attemptId: 'fresh', skill: 'length', phase: 'fresh-follow-up', numbersKey: 'new' }),
    ]);
    assert.equal(followUp['length']?.localPass, true);
    const needs = assessShortDock([
        dock({ attemptId: 'old', skill: 'length', phase: 'original', correct: false }),
    ]);
    assert.equal(needs['length']?.needsFreshFollowUp, true);
});

test('two short-dock misses finish together and flag the skill; the follow-up is fresh', () => {
    const attempts = [
        dock({ attemptId: 'old', skill: 'length', phase: 'original', correct: false, numbersKey: 'old' }),
        dock({ attemptId: 'new', skill: 'length', phase: 'fresh-follow-up', correct: false, numbersKey: 'new' }),
    ];
    assert.deepEqual(assessShortDock(attempts)['length'], {
        localPass: false, needsFreshFollowUp: false, finishTogether: true, flagForNextPlay: true,
    });
    assert.throws(() => assessShortDock([
        attempts[0]!, dock({ attemptId: 'same', skill: 'length', phase: 'fresh-follow-up', numbersKey: 'old' }),
    ]), /different numbers/);
});

test('the eight skills are distinct and both making-ten delayed checks stay beyond this demo', () => {
    assert.equal(EIGHT_SKILLS.length, 8);
    assert.equal(new Set(EIGHT_SKILLS).size, 8);
    assert.equal(recallEligibility(progress('making-ten'), clock(T0 + 30 * DAY_MS, '2026-12-31', 'later')).reason, 'beyond-demo');
});

test('the first delayed check needs a later local date, another session, and 24 hours from last work', () => {
    const skill = progress('addition');
    assert.equal(recallEligibility(skill, clock(T0 + DAY_MS, '2026-12-02', 'return')).nextCheck, 1);
    assert.equal(recallEligibility(skill, clock(T0 + DAY_MS, '2026-12-02', 'finish')).reason, 'same-session');
    assert.equal(recallEligibility(skill, clock(T0 + 2 * DAY_MS, '2026-12-01', 'return')).reason, 'same-local-date');
    assert.equal(recallEligibility(skill, clock(T0 + DAY_MS - 1, '2026-12-02', 'return')).reason, 'too-soon');
});

test('practice restarts the 24-hour work break, while story sunrises and stick reading do not prove recall', () => {
    const original = progress('laying-equal-units');
    const practised = recordSkillWork(original, {
        atMs: T0 + 2 * 60 * 60 * 1000, localDate: '2026-12-02', sessionId: 'practice', kind: 'practice',
    });
    assert.equal(recallEligibility(practised, clock(T0 + DAY_MS, '2026-12-03', 'check')).reason, 'too-soon');
    assert.equal(recordSkillWork(original, {
        atMs: T0 + 3 * DAY_MS, localDate: '2026-12-04', sessionId: 'story', kind: 'story-sunrise',
    }), original);
    assert.equal(recordSkillWork(original, {
        atMs: T0 + 3 * DAY_MS, localDate: '2026-12-04', sessionId: 'story', kind: 'stick-reading',
    }), original);
});

test('unreliable, missing, or backward clock evidence defers instead of awarding', () => {
    const skill = progress('addition');
    assert.equal(recallEligibility(skill, { ...clock(T0 + DAY_MS, '2026-12-02', 'later'), reliable: false }).reason, 'unreliable-date');
    assert.equal(recallEligibility(skill, clock(T0 + DAY_MS, 'not-a-date', 'later')).reason, 'unreliable-date');
    assert.equal(recallEligibility(skill, clock(T0 - 1, '2026-12-02', 'later')).reason, 'backward-time');
    assert.equal(recallEligibility({ ...skill, finish: { ...skill.finish!, source: 'opener' } },
        clock(T0 + WEEK_MS, '2026-12-08', 'later')).reason, 'no-finish');
});

test('a seven-day first return earns only check one; check two needs a further break', () => {
    const skill = progress('addition');
    const firstClock = clock(T0 + WEEK_MS, '2026-12-08', 'first-return');
    assert.equal(recallEligibility(skill, firstClock).nextCheck, 1);
    const first = {
        ...skill,
        delayedPasses: [{ check: 1 as const, setId: 'first', atMs: firstClock.nowMs, localDate: firstClock.localDate, sessionId: firstClock.sessionId }],
        lastWork: { atMs: firstClock.nowMs, localDate: firstClock.localDate, sessionId: firstClock.sessionId, kind: 'work' as const },
    };
    assert.equal(recallEligibility(first, firstClock).reason, 'same-session');
    assert.equal(recallEligibility(first, clock(T0 + WEEK_MS + DAY_MS, '2026-12-09', 'second-return')).nextCheck, 2);
    assert.equal(recallEligibility(first, clock(T0 + WEEK_MS + DAY_MS, '2026-12-09', 'second-return')).nextCheck, 2);
    const two = { ...first, delayedPasses: [...first.delayedPasses, {
        check: 2 as const, setId: 'second', atMs: T0 + WEEK_MS + DAY_MS, localDate: '2026-12-09', sessionId: 'second-return',
    }] };
    assert.equal(recallEligibility(two, clock(T0 + 30 * DAY_MS, '2026-12-31', 'third')).reason, 'complete');
});

test('a mixed set uses at most three oldest due skills and holds three items per skill', async () => {
    const skills: SkillId[] = ['two-sided-equality', 'addition', 'repairing-equations', 'missing-length'];
    const offsets = [2, 0, 3, 1];
    const records = skills.map((skill, index) => progress(skill, T0 + offsets[index]! * DAY_MS, `2026-12-0${offsets[index]! + 1}`, `finish-${index}`));
    const candidates = skills.flatMap((skill, index) => prompts(skill, skill, index * 10));
    const recorder = saveRecorder();
    const planned = await planMixedSet({
        setId: 'oldest', seed: 41, save: recorder.save, clock: clock(T0 + 10 * DAY_MS, '2026-12-20', 'mixed'),
        progress: records, candidates, familiarSkillIds: [], exposedFactKeys: [],
    });
    assert.equal(planned.held, true);
    if (!planned.held) return;
    assert.deepEqual(Object.keys(planned.set.nextChecks), ['addition', 'missing-length', 'two-sided-equality']);
    assert.equal(planned.set.items.length, 9);
    assert.equal(planned.set.items.every((item) => item.scored), true);
    assert.equal(recorder.records[0]?.kind, 'mixed-set-held');
});

test('a lone triple is interleaved with two familiar unscored jobs and excludes taught, recent, and reversed facts', async () => {
    const now = T0 + 10 * DAY_MS;
    const valid = prompts('addition', 'valid', 10);
    const invalid: RecallPrompt[] = [
        { ...prompts('addition', 'taught', 80)[0]!, taught: true },
        { ...prompts('addition', 'recent', 90)[0]!, lastShownMs: now - 1 },
        { ...prompts('addition', 'reversed', 100)[0]!, fact: { addends: [3, 2], total: 5 } },
        { ...prompts('addition', 'story', 110)[0]!, action: 'story' },
    ];
    const familiar = prompts('one-sided-equality', 'familiar', 30).slice(0, 2);
    const planned = await planMixedSet({
        setId: 'lone', seed: 'same', save: saveRecorder().save, clock: clock(now, '2026-12-20', 'mixed'),
        progress: [progress('addition')], candidates: [...invalid, ...valid, ...familiar],
        familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [factKey({ addends: [2, 3], total: 5 })],
    });
    assert.equal(planned.held, true);
    if (!planned.held) return;
    assert.equal(planned.set.items.length, 5);
    assert.deepEqual(planned.set.items.map((item) => item.scored), [true, false, true, false, true]);
    const chosen = planned.set.items.map((item) => item.prompt.id);
    assert.ok(invalid.every((prompt) => !chosen.includes(prompt.id)));
    assert.deepEqual(
        planned.set.items.filter((item) => !item.scored).map((item) => item.prompt.id).sort(),
        familiar.map((prompt) => prompt.id).sort(),
    );
});

test('a set with no legal triple or no two familiar fillers is deferred whole', async () => {
    const base = {
        setId: 'defer', seed: 1, save: saveRecorder().save,
        clock: clock(T0 + 10 * DAY_MS, '2026-12-20', 'mixed'),
        progress: [progress('addition')], familiarSkillIds: ['one-sided-equality'] as const, exposedFactKeys: [],
    };
    assert.deepEqual(await planMixedSet({ ...base, candidates: prompts('addition', 'short', 1).slice(0, 2) }), {
        held: false, reason: 'no-legal-draw',
    });
    assert.deepEqual(await planMixedSet({ ...base, candidates: prompts('addition', 'valid', 1) }), {
        held: false, reason: 'no-legal-draw',
    });
});

test('a failed whole-set save cannot be scored until its retry is held', async () => {
    const recorder = saveRecorder(['mixed-set-held']);
    const planned = await planMixedSet({
        setId: 'save', seed: 1, save: recorder.save, clock: clock(T0 + DAY_MS, '2026-12-02', 'mixed'),
        progress: [progress('addition')],
        candidates: [...prompts('addition', 'main', 1), ...prompts('one-sided-equality', 'familiar', 10).slice(0, 2)],
        familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [],
    });
    assert.equal(planned.held, false);
    assert.equal(planned.reason, 'save-failed');
    assert.ok(planned.retry);
    const unheld: MixedSet = planned.retry;
    assert.equal(unheld.held, false);
    assert.equal(unheld.items.length, 5);
    assert.throws(() => scoreMixedSet(unheld, [], [progress('addition')], clock(T0 + DAY_MS, '2026-12-02', 'mixed')), /before revealing results/);
});

test('two independent right answers out of three award only the next check once; help disqualifies the set', async () => {
    const original = progress('addition');
    const planned = await planMixedSet({
        setId: 'score', seed: 1, save: saveRecorder().save, clock: clock(T0 + DAY_MS, '2026-12-02', 'mixed'),
        progress: [original], candidates: [...prompts('addition', 'main', 1), ...prompts('one-sided-equality', 'familiar', 10).slice(0, 2)],
        familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [],
    });
    assert.equal(planned.held, true);
    if (!planned.held) return;
    const scored = planned.set.items.filter((item) => item.scored);
    const answers = planned.set.items.map((item) => ({
        promptId: item.prompt.id, correct: item.scored && item !== scored[2], first: true, helped: false,
    }));
    const result = scoreMixedSet(planned.set, answers, [original], clock(T0 + DAY_MS, '2026-12-02', 'mixed'));
    assert.equal(result[0]?.independentCorrect, 2);
    assert.equal(result[0]?.awardedCheck, 1);
    assert.deepEqual(result[0]?.practicePromptIds, [scored[2]!.prompt.id]);
    const duplicate = scoreMixedSet(planned.set, answers, [result[0]!.progress], clock(T0 + DAY_MS, '2026-12-02', 'mixed'));
    assert.equal(duplicate[0]?.awardedCheck, null);
    assert.equal(duplicate[0]?.progress.delayedPasses.length, 1);
    const helped = scoreMixedSet(planned.set, answers.map((answer, index) => ({ ...answer, helped: index === 0 })),
        [original], clock(T0 + DAY_MS, '2026-12-02', 'mixed'));
    assert.equal(helped[0]?.passed, false);
    assert.equal(helped[0]?.awardedCheck, null);
    const unreliable = scoreMixedSet(planned.set, answers, [original],
        { ...clock(T0 + DAY_MS, '2026-12-02', 'mixed'), reliable: false });
    assert.equal(unreliable[0]?.passed, false);
    assert.equal(unreliable[0]?.awardedCheck, null);
});

test('the next held set can award check two, never both checks in one return', async () => {
    const firstAt = T0 + WEEK_MS;
    const original: SkillProgress = {
        ...progress('addition'),
        delayedPasses: [{ check: 1, setId: 'first', atMs: firstAt, localDate: '2026-12-08', sessionId: 'first' }],
        lastWork: { atMs: firstAt, localDate: '2026-12-08', sessionId: 'first', kind: 'work' },
    };
    const later = clock(firstAt + DAY_MS, '2026-12-09', 'second');
    const planned = await planMixedSet({
        setId: 'second', seed: 1, save: saveRecorder().save, clock: later, progress: [original],
        candidates: [...prompts('addition', 'main', 1), ...prompts('one-sided-equality', 'familiar', 10).slice(0, 2)],
        familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [],
    });
    assert.equal(planned.held, true);
    if (!planned.held) return;
    assert.equal(planned.set.nextChecks['addition'], 2);
    const answers = planned.set.items.map((item) => ({
        promptId: item.prompt.id, correct: true, first: true, helped: false,
    }));
    const scored = scoreMixedSet(planned.set, answers, [original], later);
    assert.equal(scored[0]?.awardedCheck, 2);
    assert.equal(scored[0]?.progress.delayedPasses.length, 2);
});

test('reading a stick is not a delayed laying-units check', async () => {
    const input: MixedPlanInput = {
        setId: 'stick', seed: 1, save: saveRecorder().save, clock: clock(T0 + 5 * DAY_MS, '2026-12-10', 'later'),
        progress: [progress('laying-equal-units')], candidates: [
            ...prompts('laying-equal-units', 'read', 1, 'read-stick'),
            ...prompts('addition', 'familiar', 4).slice(0, 2),
        ],
        familiarSkillIds: ['addition'], exposedFactKeys: [],
    };
    assert.deepEqual(await planMixedSet(input), { held: false, reason: 'no-legal-draw' });
    assert.equal((await planMixedSet({
        ...input, candidates: input.candidates.map((item) => ({ ...item, action: 'build' })),
    })).held, true);
});

function mixedInput(overrides: Partial<MixedPlanInput> = {}): MixedPlanInput {
    return {
        setId: 'm1', seed: 2, save: saveRecorder().save, clock: clock(T0 + DAY_MS, '2026-12-02', 'mixed'),
        progress: [progress('addition')],
        candidates: [...prompts('addition', 'main', 1), ...prompts('one-sided-equality', 'familiar', 5).slice(0, 2)],
        familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [], ...overrides,
    };
}

async function held(input: MixedPlanInput): Promise<MixedSet> {
    const plan = await planMixedSet(input);
    assert.equal(plan.held, true);
    return plan.set;
}

function answersFor(set: MixedSet) {
    return set.items.map(({ prompt }) => ({ promptId: prompt.id, correct: true, first: true, helped: false }));
}

test('a committed mixed set reopens from the saved record ready to score', async () => {
    const { save, records } = saveRecorder();
    const input = mixedInput({ save });
    const set = await held(input);
    const restored = JSON.parse(JSON.stringify(records[0]!.set)) as MixedSet;
    assert.deepEqual(restored, set);
    assert.equal(scoreMixedSet(restored, answersFor(restored), input.progress, input.clock)[0]!.awardedCheck, 1);
});

test('two held plans cannot award the same check twice or count duplicate passes as complete', async () => {
    const input = mixedInput();
    const first = await held(input);
    const second = await held({ ...input, setId: 'm2' });
    const result = scoreMixedSet(first, answersFor(first), input.progress, input.clock)[0]!;
    const stale = scoreMixedSet(second, answersFor(second), [result.progress], input.clock)[0]!;
    assert.equal(stale.awardedCheck, null);
    assert.deepEqual(stale.progress, result.progress);
    const pass = result.progress.delayedPasses[0]!;
    const later = clock(T0 + WEEK_MS, '2026-12-08', 'later');
    for (const delayedPasses of [[pass, pass], [pass, { ...pass, check: 2 as const }], [{ ...pass, check: 2 as const }]]) {
        const eligibility = recallEligibility({ ...result.progress, delayedPasses }, later);
        assert.equal(eligibility.due, false);
        assert.notEqual(eligibility.reason, 'complete');
    }
});

test('practice after the draw invalidates the held plan even if scoring happens another day', async () => {
    const input = mixedInput();
    const set = await held(input);
    const practiced = recordSkillWork(input.progress[0]!, {
        kind: 'practice', atMs: input.clock.nowMs, localDate: input.clock.localDate, sessionId: 'mixed',
    });
    const later = clock(T0 + 2 * DAY_MS, '2026-12-03', 'later');
    assert.equal(recallEligibility(practiced, later).due, true);
    const result = scoreMixedSet(set, answersFor(set), [practiced], later)[0]!;
    assert.equal(result.awardedCheck, null);
    assert.deepEqual(result.progress, practiced);
});

test('invalid or backward completion evidence preserves the trusted break and retry', async () => {
    const input = mixedInput();
    const set = await held(input);
    for (const completed of [
        { ...input.clock, localDate: 'unknown', reliable: false },
        { ...input.clock, localDate: '2026-11-30' },
        { ...input.clock, nowMs: input.clock.nowMs - 1 },
        { ...input.clock, localDate: '2027-02-29' },
    ]) {
        const deferred = scoreMixedSet(set, answersFor(set), input.progress, completed)[0]!;
        assert.equal(deferred.awardedCheck, null);
        assert.deepEqual(deferred.progress, input.progress[0]);
        const retry = scoreMixedSet(set, answersFor(set), [deferred.progress], input.clock)[0]!;
        assert.equal(retry.awardedCheck, 1);
    }
});

test('calendar validation rejects impossible local days and accepts leap days', () => {
    const original = progress('addition');
    for (const day of ['2026-13-40', '2027-00-01', '2027-03-00', '2027-02-29', '2027-04-31', '2100-02-29']) {
        assert.equal(recallEligibility(original, clock(T0 + DAY_MS, day, 'other')).reason, 'unreliable-date');
    }
    assert.equal(recallEligibility(original, clock(T0 + DAY_MS, '2028-02-29', 'other')).due, true);
});

test('every mixed item including both unscored fillers needs exactly one matching response', async () => {
    const input = mixedInput();
    const set = await held(input);
    const answers = answersFor(set);
    for (const partial of [
        answers.filter((_, index) => set.items[index]!.scored),
        [...answers, answers[0]!],
        answers.map((answer, index) => index === 1 ? answers[0]! : answer),
        answers.map((answer, index) => index === 1 ? { ...answer, promptId: 'stranger' } : answer),
    ]) {
        assert.throws(() => scoreMixedSet(set, partial, input.progress, input.clock), /answer|incomplete/);
    }
    const fillerOnly = answers.map((answer, index) => ({ ...answer, correct: !set.items[index]!.scored }));
    assert.equal(scoreMixedSet(set, fillerOnly, input.progress, input.clock)[0]!.independentCorrect, 0);
});

test('one prompt ID cannot supply two scored jobs during planning or after reload', async () => {
    const input = mixedInput();
    const candidates = input.candidates.map((item, index) => index === 1 ? { ...item, id: input.candidates[0]!.id } : item);
    assert.deepEqual(await planMixedSet({ ...input, candidates }), { held: false, reason: 'no-legal-draw' });
    const set = await held(input);
    const items = set.items.map((item, index) => index === 2 ? set.items[0]! : item);
    assert.throws(() => scoreMixedSet({ ...set, items }, answersFor(set), input.progress, input.clock), /prompt|duplicate/);
});

test('the familiar pair also needs distinct facts even when one sum is reversed', async () => {
    const input = mixedInput();
    const candidates = input.candidates.map((item, index) => index === 4
        ? { ...item, fact: { addends: [1, 5], total: 6 } } : item);
    assert.deepEqual(await planMixedSet({ ...input, candidates }), { held: false, reason: 'no-legal-draw' });
});

test('a reversed pair early in the seeded draw cannot hide an available legal triple', async () => {
    const input = mixedInput();
    const alternative = { ...input.candidates[1]!, id: 'reversed', fact: { addends: [1, 2], total: 3 } };
    const candidates = [...input.candidates, alternative];
    for (let seed = 0; seed < 10; seed++) {
        const set = await held({ ...input, candidates, seed });
        assert.equal(new Set(set.items.map(({ prompt }) => factKey(prompt.fact))).size, 5);
    }
});

test('a mixed draw reserves enough distinct facts for later skills', async () => {
    const input = mixedInput();
    const overlap = { ...input.candidates[0]!, id: 'overlap', fact: input.candidates[3]!.fact };
    const other = prompts('one-sided-equality', 'other', 5);
    const candidates = [...input.candidates.slice(0, 3), overlap, ...other];
    const records = [...input.progress, progress('one-sided-equality')];
    for (let seed = 0; seed < 10; seed++) {
        const set = await held({ ...input, candidates, seed, progress: records });
        assert.equal(new Set(set.items.map(({ prompt }) => factKey(prompt.fact))).size, 6);
    }
});

test('a lone triple draws both familiar jobs from one other skill', async () => {
    const input = mixedInput();
    const candidates = input.candidates.map((item, index) => index === 4
        ? { ...item, skill: 'two-sided-equality' as const } : item);
    const familiarSkillIds = ['one-sided-equality', 'two-sided-equality'] as const;
    assert.deepEqual(await planMixedSet({ ...input, candidates, familiarSkillIds }), { held: false, reason: 'no-legal-draw' });
});

test('a held set missing the familiar pair cannot reveal results on reload', async () => {
    const input = mixedInput();
    const set = await held(input);
    const incomplete = { ...set, items: set.items.filter((item) => item.scored) };
    assert.throws(() => scoreMixedSet(incomplete, answersFor(incomplete), input.progress, input.clock), /incomplete|items/);
});

test('an older practice record arriving after the draw still changes the saved eligibility evidence', async () => {
    const input = mixedInput({ clock: clock(T0 + WEEK_MS, '2026-12-08', 'mixed') });
    const set = await held(input);
    const practiced = recordSkillWork(input.progress[0]!, {
        kind: 'practice', atMs: T0 + DAY_MS, localDate: '2026-12-02', sessionId: 'previous',
    });
    assert.equal(recallEligibility(practiced, input.clock).due, true);
    const result = scoreMixedSet(set, answersFor(set), [practiced], input.clock)[0]!;
    assert.equal(result.awardedCheck, null);
    assert.deepEqual(result.progress, practiced);
});
