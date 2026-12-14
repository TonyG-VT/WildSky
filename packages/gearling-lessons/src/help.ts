export type FirstJobOutcome = {
    readonly jobId: string;
    /** Stable across replays, fresh for each repair of this job. */
    readonly attemptId?: string;
    readonly correct: boolean;
    readonly slipKey?: string;
    readonly observedEvidence?: string;
};

export type HelpSnapshot = {
    readonly seenJobIds: readonly string[];
    readonly currentAttemptIds?: readonly string[];
    readonly repairPending?: boolean;
    readonly consecutiveMissedJobs: number;
    readonly matchingSlipCount: number;
    readonly lastSlipKey: string | null;
    readonly lastJobId: string | null;
};

export type HelpDecision = {
    readonly duplicate: boolean;
    readonly specificHint: string | null;
    readonly offerEasierView: boolean;
    readonly snapshot: HelpSnapshot;
};

export type HelpRules = {
    recordFirstOutcome(outcome: FirstJobOutcome): HelpDecision;
    requestedHint(): { readonly specific: true; readonly observedPattern: string | null };
    repair(): { readonly jobId: string; readonly restoreSameQuestion: true; readonly earnsPoint: false } | null;
    snapshot(): HelpSnapshot;
};

export function createHelpRules(saved?: HelpSnapshot): HelpRules {
    const seen = new Set(saved?.seenJobIds ?? []);
    const attempts = new Set(saved?.currentAttemptIds ?? []);
    let repairPending = saved?.repairPending ?? false;
    let consecutiveMissedJobs = saved?.consecutiveMissedJobs ?? 0;
    let matchingSlipCount = saved?.matchingSlipCount ?? 0;
    let lastSlipKey = saved?.lastSlipKey ?? null;
    let lastJobId = saved?.lastJobId ?? null;

    const snapshot = (): HelpSnapshot => ({
        seenJobIds: [...seen],
        currentAttemptIds: [...attempts],
        repairPending,
        consecutiveMissedJobs,
        matchingSlipCount,
        lastSlipKey,
        lastJobId,
    });

    return {
        recordFirstOutcome(outcome) {
            const first = !seen.has(outcome.jobId);
            const replay = outcome.attemptId !== undefined && attempts.has(outcome.attemptId);
            if (!first && (!repairPending || outcome.jobId !== lastJobId || replay)) {
                return { duplicate: true, specificHint: null, offerEasierView: false, snapshot: snapshot() };
            }
            if (first) attempts.clear();
            if (outcome.attemptId !== undefined) attempts.add(outcome.attemptId);
            repairPending = false;
            seen.add(outcome.jobId);
            lastJobId = outcome.jobId;

            // Corrections can reveal another slip but cannot change the first-try streak.
            if (first) consecutiveMissedJobs = outcome.correct ? 0 : consecutiveMissedJobs + 1;
            const offerEasierView = consecutiveMissedJobs >= 2;
            if (offerEasierView) consecutiveMissedJobs = 0;
            const observed = !outcome.correct && outcome.observedEvidence?.trim() ? outcome.slipKey ?? null : null;
            matchingSlipCount = observed === null ? 0 : observed === lastSlipKey ? matchingSlipCount + 1 : 1;
            lastSlipKey = observed;
            const specificHint = matchingSlipCount >= 2 ? observed : null;
            return { duplicate: false, specificHint, offerEasierView, snapshot: snapshot() };
        },
        requestedHint() {
            return { specific: true, observedPattern: lastSlipKey };
        },
        repair() {
            if (!lastJobId) return null;
            repairPending = true;
            return { jobId: lastJobId, restoreSameQuestion: true, earnsPoint: false };
        },
        snapshot,
    };
}
