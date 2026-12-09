# Measuring and balance

The engine-free entry point is `index.ts`. The presenter chooses a visit from `data/visits.json`. Its ordered list refers to templates in `data/rounds.json`, which owns the levels, skills, contexts, sizes, equations and invited slips. A visit label such as “a week later” has no effect on the real clock. The dock has a plain-numeral ordering task for ME1. The catalogue includes ten playable visits, comprising five main visits, the later Surveyor example, a mixed dock order and three short side jobs.

Bea introduces each balance task with its named equation. The exported `draw(template, seed)` returns the same round and task ID as a fresh visit. To preview a return visit, pass that template’s `ledger.balanceDraws` entries as the third argument. The optional fourth argument, `true`, records the choice in that array. Opening the visit keeps the selected equation in the visit save so the child can resume a draft. The first valid `release()` records that equation once in the learner’s history, even if the pans tip. A child who only previews a visit still gets the named equation on first play. After a release, a new seed selects among the least-used equations for that template, and the same seed restores the same equation and task ID. The ledger stores each equation’s array index. To replace a practice variant, mark it `replayOnly` at its existing position and append its replacement. Earlier drafts and releases then reopen the original problem.

```ts
import { createJob } from './index.ts';

const mill = createJob('mill-morning', {
  seed: 'morning-A',
  sitting: { session: 1, realMs: 0 },
});
const view = mill.snapshot();
```

On Bea’s covered-sack round, the child loads weights into the sack. Its contents use the same pan physics as visible weights. Tassel points out what shares the pan with the sack, and the balance shows the difference when released.

Use bolt coordinates in block widths. The collar position is an absolute coordinate on the same axis as the two bolts. Set the stick on a bolt, slide its collar to the far bolt, then choose a rack spare. The draft survives carrying and saving. A block has a stock ID, a longitudinal position and a lateral offset. Stock sizes are authored. Blocks can be placed in any order, moved and lifted. The bench shows the laid row in `snapshot().blocks`. Before the child sets the dial, the layout stays in the save as a draft and pulling the lever leaves the first plan open. An explicitly set zero cuts a zero-length slat. The bench cuts the number set on the dial even when a layout has a gap or overlap. The result describes both the layout and the cut.

`setPlan` accepts a complete rack order, a slate call or any other machine plan. Incremental inputs include `placeStick`, `slideCollar`, `pickSpare`, `placeBlock`, `liftBlock`, `placeWeight`, `liftWeight` and `setMarker`. Editing the plan produces no world answer. `release()` operates the machine. A false sentence correctly called false still tips the balance. After a mismatch, the child fixes the same task. After completion, `next()` advances.

`tryPiece` is the one-at-a-time route at the bolts. A child can pass by the optional rack exercises with `leaveRack()`, fit all three braces by trial and release the brake. Trying a piece exposes its fit. After a missed stick plan, a physical fit leaves the measurement open. The child can finish measuring, and the ledger keeps the exposed task uncredited. A later commitment on the same exposed task earns no length evidence. A first commitment on an unseen task uses the contract’s credit table. The first submitted plan and its result, the highest help, and prior exposure all survive a retry or reopening. Return `save()` to `resumeJob()` for the same visit, or pass the previous `evidence()` ledger to the next visit.

The snapshot’s `cuesOff` describes the round’s primary skill. With `moveEvidence` enabled, `cuesOffBySkill` gives the presenter the separate settings for measuring and counting. The learner keeps the cues they saw when they started an open task, including after a return. Bea’s first three graded EQ2 loads are guided until the skill reaches applied. Her final load is an alone check.

Every try starts at `world`. A `tassel()` call represents an accepted request for the next step. The presenter controls when an offer or tap is accepted. The adult ledger carries the first plan and credit. The true/false slate retains the first call and uses the ordinary correction table. The contract reserves zero-credit correction for its three-picture prediction. The rotor gauge is ungraded on this visit. Tasks repeated in another visit cannot supply duplicate stage evidence.

The four defaults live in `data/switches.json` and all start off. A visit’s `mixed` flag and `sideFor` skills in `data/visits.json` control return routing.

| Switch | Effect when enabled |
| --- | --- |
| `moveEvidence` | Records the skill shown by the move. An exact layout with a dial miscount separates the length observation from the counting observation. |
| `recordStrategy` | Reads touches on laid blocks or chalk squares, a starting group and marker changes. Counting on accepts the remaining units in any order. Moving a block clears touches for the old layout and preserves the number of dial settings. Ambiguous traces have no strategy label. There is no elapsed-time input to this decision. |
| `repeatedSlipSideMission` | A slip on the first plan of two distinct graded tasks opens a playable visit in `sideMissions()`. Playing every round in that visit clears its pending triggers. Leaving an optional rack round keeps the mission available for another visit, including after saving. Two fresh tasks can open it again after completion. |
| `mixedSecureCheck` | Schedules a due second secure check in the mixed dock order. The ordinary secure threshold applies in both locations. |

Supply a genuine session number and real calendar time for a live learner. A presenter can also pass the current sitting to `release(sitting)` when a visit spans a boundary. Independent requires applied, then three consecutive full-credit cues-off checks across at least two missions. Secure requires a later session at least 20 hours after independence and a second successful check in a later session at least six days after the first. With mixed placement enabled, an ordinary visit that crosses that boundary still earns its usual credit. The next eligible mixed visit supplies the second check. The transferred-stage self-check authors two held-out slots in a visit fixture. Production visits carry no held-out labels.

## Self-check

From the worktree root, run `fnm exec --using=22.18.0 npm run typecheck`, `fnm exec --using=22.18.0 npm test` and `fnm exec --using=22.18.0 node packages/jobs/depth/self-check/report.ts`.

The last command compares the recorded report with a fresh replay. Add `--write` only to update the report following an intentional data or rules change. The blind solver receives the player’s problem alone. A separate audit opens the key, probes the named slips, verifies hints and measures coverage of the bounded catalogue. The negative controls are in `test/rules-depth/reachability.test.ts`. These are lane self-checks. Gemini owns the independent grade.

The two all-visits test players carry one learner ledger through ten visits. Both use the same task seed on deliberate replays. The report counts the final ledger once and lists final stages, repeated graded tasks and cues turned off by progress from a prior visit. On the recorded seed each bot completes 37 rounds and earns 27 distinct graded observations. The alone bot reaches independent on ME2. The all-help bot reaches supported on all four skills.
