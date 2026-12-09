// Only this adapter talks to the rules lane. Geometry never receives an answer key.
import { createJob, resumeJob, type JobSave, type Plan } from '../../../packages/jobs/depth/index.ts';
export type { Round, Piece, Result, Plan, Problem, JobSave } from '../../../packages/jobs/depth/index.ts';
export type VisitId = 'mill-morning' | 'bea-weights';
export function morningRules(id: VisitId, seed: number, saved?: JobSave) {
    const realMs = Math.floor(performance.timeOrigin + performance.now());
    const job = saved
        ? resumeJob(saved)
        : createJob(id, { seed: String(seed), sitting: { realMs, session: realMs } });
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
