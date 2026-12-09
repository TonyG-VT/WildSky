import assert from 'node:assert/strict';
import scenarios from './bots.json' with { type: 'json' };
import { createJob, visits, ladder, newLedger } from '../index.ts';
import type { Plan, Result, Slip } from '../types.ts';
import { isApplied } from '../progress.ts';
import { solve, witnesses } from './solver.ts';

function worldAnswer(result: Result): string {
  const w = result.world;
  if (w.kind === 'cut' && w.fit === 'too-short' && w.daylight) return 'daylight, short cut';
  if (w.kind === 'cut' && w.fit === 'too-long') return 'cut sticks out';
  if (w.kind === 'rack' && !w.reaches) return 'chosen longest does not reach';
  if (w.kind === 'brace' && w.fit === 'too-short') return 'hangs from one bolt';
  if (w.kind === 'gauge' && w.lamps > w.set) return 'lamps pass the dial';
  if (w.kind === 'pans' && w.down === 'right' && w.notches > 0) return 'right pan hangs down';
  throw new Error('Unexpected world answer: ' + JSON.stringify(w));
}

function setUsingHands(job: ReturnType<typeof createJob>, plan: Plan) {
  const previous = job.snapshot().plan;
  switch (plan.move) {
    case 'blocks':
      if (previous?.move === 'blocks') {
        for (const b of previous.blocks)
          if (!plan.blocks.some((next) => next.id === b.id)) job.liftBlock(b.id);
      }
      for (const b of plan.blocks) job.placeBlock(b);
      job.setMarker(plan.dial);
      break;
    case 'stick':
      job.placeStick(plan.start);
      job.slideCollar(plan.collar);
      job.pickSpare(plan.piece);
      break;
    case 'fit':
      job.pickSpare(plan.piece);
      break;
    case 'dial':
      job.setMarker(plan.dial);
      break;
    case 'load':
      if (previous?.move === 'load') for (let i = previous.weights.length - 1; i >= 0; i--) job.liftWeight(i);
      for (const weight of plan.weights) job.placeWeight(weight);
      break;
    default:
      job.setPlan(plan);
  }
}

export function playBots(seed: string) {
  return scenarios.map((scenario) => {
    const isTrying = scenario.id === 'tries-every-piece',
      needsHelp = scenario.id === 'needs-every-help-step';
    const itinerary = scenario.visit === 'all' ? visits.map((v) => v.id) : [scenario.visit];
    let rounds = 0,
      alone = 0,
      together = 0,
      lengthEvidence = 0,
      braces = 0,
      trials = 0;
    const optionalRackRoundsPassedBy: string[] = [];
    let witnessed: { slip: string; world: string; repair: string } | null = null;
    let ledger = newLedger();
    let repeatedGradedTasks = 0;
    const cuesOffFromPriorVisit: string[] = [];
    for (const [i, id] of itinerary.entries()) {
      const job = createJob(id, { seed, ledger, sitting: { session: i + 1, realMs: 0 } });
      while (!job.snapshot().finished) {
        const r = job.snapshot().round!;
        const p = r.problem;
        if (r.graded && ledger.finishedTasks.includes(r.task)) repeatedGradedTasks++;
        if (r.graded && !r.check && isApplied(ledger.skills[r.skill]?.stage) && job.snapshot().cuesOff)
          cuesOffFromPriorVisit.push(r.template);
        assert.equal(job.snapshot().help, 'world');
        if (isTrying && r.optional) {
          optionalRackRoundsPassedBy.push(r.template);
          job.leaveRack();
          continue;
        }
        if (isTrying && (p.mode === 'fit' || p.mode === 'stick')) {
          // Reads rack IDs only. It never measures the span or inspects a spare's length.
          for (const { id: piece } of p.pieces) {
            trials++;
            if (job.tryPiece(piece).correct) break;
          }
        } else {
          if (scenario.round === r.template && scenario.slip) {
            const move = witnesses(p)[scenario.slip as Slip];
            assert.ok(move, 'Slip must actually be offered');
            setUsingHands(job, move);
            const miss = job.release();
            assert.ok(!miss.correct && miss.slips.includes(scenario.slip as Slip));
            assert.equal(worldAnswer(miss), scenario.world);
            assert.equal(job.snapshot().round?.task, r.task);
            assert.equal(job.snapshot().help, 'world');
            witnessed = { slip: scenario.slip, world: worldAnswer(miss), repair: '' };
          }
          if (needsHelp) {
            for (const next of ladder.slice(1)) assert.equal(job.tassel().level, next);
            assert.equal(job.snapshot().finishedRound, false);
          }
          if (isTrying) {
            // A physical enumerator can also finish the gauge without a solver.
            for (let dial = 0; dial <= 10; dial++) {
              job.setMarker(dial);
              if (job.release().correct) break;
            }
          } else {
            setUsingHands(job, solve(p).plan);
            const fixed = job.release();
            assert.ok(fixed.correct);
            if (witnessed && scenario.round === r.template)
              witnessed.repair =
                fixed.world.kind === 'pans'
                  ? fixed.world.down
                  : fixed.world.kind === 'cut' || fixed.world.kind === 'brace'
                    ? fixed.world.fit
                    : 'matched';
          }
        }
        assert.ok(job.snapshot().finishedRound, 'Bot got stuck on ' + r.template);
        rounds++;
        job.next();
      }
      if (id === 'mill-morning') assert.equal(job.snapshot().millRunning, true);
      braces += job.snapshot().bracesFitted;
      ledger = job.evidence();
    }
    const finalStages = Object.fromEntries(
      Object.entries(ledger.skills).map(([skill, log]) => [skill, log.stage]),
    );
    for (const [skill, log] of Object.entries(ledger.skills)) {
      if (skill === 'ME1' || skill === 'ME2') lengthEvidence += log.rows.length;
      for (const row of log.rows) {
        if (row.credit === 10) alone++;
        if (row.credit === 1) together++;
        if (needsHelp) assert.equal(row.credit, 1);
        if (scenario.id === 'right-alone') assert.equal(row.credit, 10);
      }
    }
    if (isTrying) {
      assert.equal(braces, 3);
      assert.equal(lengthEvidence, 0);
      assert.ok(trials >= 3);
    }
    if (needsHelp) assert.ok(together > 0);
    if (scenario.id === 'right-alone') assert.ok(alone > 0 && lengthEvidence > 0);
    if (scenario.slip) assert.ok(witnessed?.repair);
    return {
      id: scenario.id,
      visitsFinished: itinerary.length,
      roundsFinished: rounds,
      bracesFitted: braces,
      ...(isTrying ? { physicalTrials: trials, millRunning: true, optionalRackRoundsPassedBy } : {}),
      ...(scenario.visit === 'all' ? { finalStages, repeatedGradedTasks, cuesOffFromPriorVisit } : {}),
      lengthEvidence,
      fullCredit: alone,
      togetherCredit: together,
      ...(witnessed ? { recovered: witnessed } : {}),
    };
  });
}
