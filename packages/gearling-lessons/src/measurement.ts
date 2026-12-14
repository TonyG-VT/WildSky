export type MeasurementEvidence = {
    readonly correctStart: boolean;
    readonly tautPath: boolean;
    readonly peg: boolean;
    readonly commonComparison: boolean;
    readonly matchingFirstChoice: boolean;
    readonly luckyFit: boolean;
};

export function independentMeasurementCredit(evidence: MeasurementEvidence): boolean {
    return evidence.correctStart && evidence.tautPath && evidence.peg && evidence.commonComparison
        && evidence.matchingFirstChoice && !evidence.luckyFit;
}

export type BlockRowReading = {
    readonly blockCount: number;
    readonly spanCount: number;
    readonly dialCount: number;
    readonly rowSound: boolean;
    readonly measured: boolean;
};

export type BlockRowOutcome = {
    readonly independentCredit: boolean;
    readonly next: 'recount' | 'restore-exact-row' | 'rebuild-beside-repair' | 'ordinary-rules';
};

export function assessBlockRow(reading: BlockRowReading): BlockRowOutcome {
    if (reading.dialCount !== reading.spanCount) {
        return { independentCredit: false, next: reading.rowSound ? 'recount' : 'restore-exact-row' };
    }
    if (!reading.rowSound || !reading.measured || reading.blockCount !== reading.spanCount) {
        return { independentCredit: false, next: 'rebuild-beside-repair' };
    }
    return { independentCredit: true, next: 'ordinary-rules' };
}
