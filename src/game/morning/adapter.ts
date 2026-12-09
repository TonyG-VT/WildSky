// Only this adapter talks to the rules lane. Geometry never receives an answer key.
import {
    createJob,
    resumeJob,
    type JobSave,
    type Ledger,
    type Plan,
} from '../../../packages/jobs/depth/index.ts';
export type { Round, Piece, Result, Plan, Problem, JobSave, Ledger } from '../../../packages/jobs/depth/index.ts';
export type VisitId = 'mill-morning' | 'bea-weights';
export function morningRules(id: VisitId, seed: number, saved?: JobSave, ledger?: Ledger) {
    const session = Math.max(saved?.sitting.session ?? 0, Math.floor(performance.timeOrigin));
    let last = saved?.sitting.realMs ?? 0;
    function sitting() {
        last = Math.max(last, Math.floor(performance.timeOrigin + performance.now()));
        return { realMs: last, session };
    }
    const job = saved
        ? resumeJob({ ...saved, sitting: sitting(), ledger: ledger ?? saved.ledger })
        : createJob(id, {
              seed: String(seed),
              ledger,
              sitting: sitting(),
          });
    return {
        snapshot: job.snapshot,
        save: job.save,
        next: job.next,
        help: job.tassel,
        evidence: job.evidence,
        trial: job.tryPiece,
        release(plan: Plan) {
            job.setPlan(plan);
            return job.release(sitting());
        },
    };
}
