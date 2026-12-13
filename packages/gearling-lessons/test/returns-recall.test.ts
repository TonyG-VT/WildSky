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
        fact: { addends: [start + offset, 1], total: start + offset + 2 },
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
        progress: [progress('addition')], familiarSkillIds: ['one-sided-equality'], exposedFactKeys: [],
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
    if (planned.held || !planned.retry) return;
    const unheld: MixedSet = planned.retry;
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
    const answers = scored.map((item, index) => ({ promptId: item.prompt.id, correct: index < 2, first: true, helped: false }));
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
    const answers = planned.set.items.filter((item) => item.scored).map((item) => ({
        promptId: item.prompt.id, correct: true, first: true, helped: false,
    }));
    const scored = scoreMixedSet(planned.set, answers, [original], later);
    assert.equal(scored[0]?.awardedCheck, 2);
    assert.equal(scored[0]?.progress.delayedPasses.length, 2);
});

test('reading a stick is not a delayed laying-units check', async () => {
    const planned = await planMixedSet({
        setId: 'stick', seed: 1, save: saveRecorder().save, clock: clock(T0 + 5 * DAY_MS, '2026-12-10', 'later'),
        progress: [progress('laying-equal-units')], candidates: prompts('laying-equal-units', 'read', 1, 'read-stick'),
        familiarSkillIds: [], exposedFactKeys: [],
    });
    assert.deepEqual(planned, { held: false, reason: 'no-legal-draw' });
});
