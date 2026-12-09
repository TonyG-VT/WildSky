# Mara’s windmill and Bea’s scale

Run `npm run dev` in this worktree. Open the address Vite prints, press **Start**, then select **Mara’s windmill** or **Bea’s scale**. The windmill ending also offers **Visit Bea**. To start a separate practice run, use `/?place=mill-morning&fresh=1` or `/?place=bea-weights&fresh=1`. Ordinary play resumes through Start.

Tap a spare or a stack of weights in the world. The Skywright goes over, picks it up and carries it. The action buttons put it on the rail, hold it against the bolts, or load the pan. A child can undo the plan before lowering the rail, fitting the brace or lifting the catch. At the spring, drag either end of the stick or use the slide buttons. The collar keeps its setting on the way back. Drag the brake dial or turn it one notch at a time. Use the arrow keys or WASD to walk at a work spot. Press Space or tap **Jump the flume** at the crossing.

Mara demonstrates the stone trick, then offers two different sets of three spares. Three repairs take the child to the pier, mound and flume. The gauge combines the four original braces and the three repairs. The clock strikes seven and the planted tree grows. Bea first shows seven balancing three and four. The child then matches five, completes 5 = 2 + ?, ? + 3 = 8, and ? + 2 = 9 with the covered sack, and finishes with 4 + 3 = 5 + ?. The level scale lets Bea sell an apple.

## Rules and saves

The presenter uses the public rules package through `src/game/morning/adapter.ts`. The visit and round data belong to `packages/jobs/depth/data`. The rules own the arithmetic, first release, accepted help, trial exposure and credit. The four proposal switches keep their rules-package defaults. Each checkpoint saves what is in the child's hands with the rules record. The next visit inherits the same evidence. Going back for another spare or load uses the same route and costs the walk. A child who needs help can take the lower path past the flume.

## Art and recording handoff

| Piece | In this build |
| --- | --- |
| Child | Studio Skywright with its idle, carry socket, walking, running, climbing and jumping clips. |
| Mara, Bea and Orin | Procedural stand-in bodies, clothes and facial movement. |
| Tassel | The existing studio model and pointing rig stand in for the new look. |
| Gearlings | One small folded cart-shaped Gearling stand-in follows the child. |
| Mill | Studio hill, mill, water and timber decks. The rack, sorting rail, raised stone, spares, measurement stick and collar, demonstration bolts, mountings, jump landings and ladders are stand-ins. The cutting bench and its dial are set dressing for the later visit. The working brake dial, lever and seven lamps are stand-ins. |
| Clock and spring | The registered clock tower, hands and bells and the planted spring tree with its branch and root-depth pivots. Distant tree silhouettes and some distant houses use the island's grey-box scenery. |
| Market | Studio square, scale, pans, market buildings and houses. The weight stacks and shelf, catch, covered sack, slate, apple, coin and return basket are stand-ins. |
| Audio | Existing studio WAVs for footsteps, handling pieces, contacts, Tassel and bells. Spoken lines appear as captions pending the recording pass. |

The recording list is in [lines.json](../src/game/morning/lines.json). The approved gauge line is “4 in place, 3 found, 7 in all.” Every other string in that file is a stand-in for review, including the 13 opening prompts in `rounds`, the remaining responses in `feedback`, the five families of Tassel prompts in `help`, and the place, visit and control labels in `stops`, `visits` and `actions`. The scale writes the current round’s equation and the released pan totals directly from game state. The writer can review every rendered line, including the rules package’s alternate equations, together in the word self-check output.

## Reproduce the self-checks

Use Node 22.18.0 on Tony’s Mac. A fresh checkout needs `npm ci` and the studio assets. `node engine-tests/greybox/tools/restore-built.mjs` restores the locked walking world for the full gate. The Vite plugin verifies the morning models against their library digests. Its build-time texture conversion uses the installed `ktx` command. The finished game serves the models from its own build.

After `npm run build`, run `node tools/morning/play.mjs VISIT STYLE OUTPUT` from the repo root. Use a new output directory for each film. Each bot touches the same objects and controls a player uses. The browser test in `test/browser/morning.browser.test.ts` also enters from the title and checks an interrupted correction and the shared evidence on reopening.

| Visit | Self-check styles |
| --- | --- |
| `mill-morning` | `alone`, `ends-not-lined-up`, `too-short`, `too-long`, `stick-off-bolt`, `counted-the-start`, `help`, `every` |
| `bea-weights` | `alone`, `answer-comes-next`, `pan-light`, `pan-heavy`, `help`, `every` |

Append `real` for wall-clock timing, or `film` for a frame-by-frame take with the game’s own sound clips mixed at their recorded event times. Run `node tools/morning/check-lines.mjs OUTPUT` for the caption checks. Run `npm run gate` in a detached checkout for the full repository self-check. The lead assigns the independent grade.
