// Only this adapter talks to the rules lane. Geometry never receives an answer key.
import { createJob, resumeJob, type JobSave, type Ledger, type Plan } from '../../../packages/jobs/depth/index.ts';
export type { Round, Piece, Result, Plan, Problem, JobSave, Ledger } from '../../../packages/jobs/depth/index.ts';
export type VisitId = 'mill-morning' | 'bea-weights';
export function morningRules(id: VisitId, seed: number, saved?: JobSave, ledger?: Ledger) {
    const realMs = Math.floor(performance.timeOrigin + performance.now());
    const job = saved
        ? resumeJob({ ...saved, ledger: ledger ?? saved.ledger })
        : createJob(id, {
              seed: String(seed),
              ledger,
              sitting: { realMs, session: Math.floor(performance.timeOrigin) },
          });
    return {
        snapshot: job.snapshot,
        save: job.save,
        next: job.next,
        leaveRack: job.leaveRack,
        help: job.tassel,
        evidence: job.evidence,
        trial: job.tryPiece,
        release(plan: Plan) {
            job.setPlan(plan);
            return job.release();
        },
    };
}
