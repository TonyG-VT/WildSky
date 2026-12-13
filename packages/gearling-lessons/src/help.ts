export type FirstJobOutcome = {
    readonly jobId: string;
    readonly correct: boolean;
    readonly slipKey?: string;
    readonly observedEvidence?: string;
};

export type HelpSnapshot = {
    readonly seenJobIds: readonly string[];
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
    let consecutiveMissedJobs = saved?.consecutiveMissedJobs ?? 0;
    let matchingSlipCount = saved?.matchingSlipCount ?? 0;
    let lastSlipKey = saved?.lastSlipKey ?? null;
    let lastJobId = saved?.lastJobId ?? null;

    const snapshot = (): HelpSnapshot => ({
        seenJobIds: [...seen],
        consecutiveMissedJobs,
        matchingSlipCount,
        lastSlipKey,
        lastJobId,
    });

    return {
        recordFirstOutcome(outcome) {
            if (seen.has(outcome.jobId)) {
                return { duplicate: true, specificHint: null, offerEasierView: false, snapshot: snapshot() };
            }
            seen.add(outcome.jobId);
            lastJobId = outcome.jobId;
            let specificHint: string | null = null;
            let offerEasierView = false;
            if (outcome.correct) {
                consecutiveMissedJobs = 0;
                matchingSlipCount = 0;
                lastSlipKey = null;
            } else {
                consecutiveMissedJobs++;
                const observed = outcome.observedEvidence?.trim() ? outcome.slipKey ?? null : null;
                matchingSlipCount = observed !== null && observed === lastSlipKey ? matchingSlipCount + 1 : 1;
                lastSlipKey = observed;
                if (observed !== null && matchingSlipCount >= 2) specificHint = observed;
                if (consecutiveMissedJobs >= 2) {
                    offerEasierView = true;
                    consecutiveMissedJobs = 0;
                }
            }
            return { duplicate: false, specificHint, offerEasierView, snapshot: snapshot() };
        },
        requestedHint() {
            return { specific: true, observedPattern: lastSlipKey };
        },
        repair() {
            if (!lastJobId) return null;
            return { jobId: lastJobId, restoreSameQuestion: true, earnsPoint: false };
        },
        snapshot,
    };
}
