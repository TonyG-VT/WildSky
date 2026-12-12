# Mara’s windmill and Bea’s scale

Run `npm run dev` in this worktree. Open the address Vite prints, press **Start**, then select **Mara’s windmill** or **Bea’s scale**. At the end of the mill, touch the road sign to visit Bea. To start a separate practice run, use `/?place=mill-morning&fresh=1` or `/?place=bea-weights&fresh=1`. Ordinary play resumes through Start.

On a computer, walk forward and back with W and S, turn with A and D, or use the arrow keys. Hold Shift to run and press Space to jump. Drag the view with either mouse button. Press **E** to use the marked object, or click it. Point at an object or Tab to its handle to choose it when several are close.

On iPad, put a thumb anywhere on the left half and push the stick farther to run. Drag the right half to look. Tap an object directly or use the hand beside the jump arrow. The hand appears when there’s an action available.

Face a ledge or either end of a ladder to pull up or get on the ladder. Move up or down to climb. Walking still takes you up steps and curbs. The bakery door starts open. Step clear of its swing to open or close it. Tap the measuring foot, ring or dial to advance one notch, or drag to set it directly.

The map shows the paths and the child’s position. Walk up to an object and tap its small ring. The touch area extends at least two CSS centimetres around each ring. Where two areas overlap, the nearer ring wins. Put a raised spare down at the flat end of the rack. Drag the stick’s foot or collar at the bolts. Lift the stick by its grip and rest it beside the rack to compare lengths. Pull the handle on the rail, the far bolt, the catch or the brake to release a plan. Walk back with a wrong piece. A stack can go back to its stand before release. Take the upper flume path for the ladders and jump, or use the lower road. **Ask Tassel** offers one more step of help.

Mara demonstrates the stone trick, then offers two different sets of three spares. Three repairs take the child to the pier, mound and flume. The gauge combines the four original braces and the three repairs. The clock strikes seven and the planted tree grows. Bea first shows seven balancing three and four. Stacks sit on individual stands and the well rim. The child then matches five, completes 5 = 2 + ?, ? + 3 = 8, and ? + 2 = 9 with the covered sack, and finishes with 4 + 3 = 5 + ?. The level scale lets Bea sell an apple.

## Rules and saves

The presenter uses the public rules package through `src/game/morning/adapter.ts`. The visit and round data belong to `packages/jobs/depth/data`. The rules own the arithmetic, first release, accepted help, trial exposure and credit. The four proposal switches keep their rules-package defaults. Each checkpoint saves what is in the child's hands with the rules record. A completed visit opens again with a fresh seed and the shared evidence. The first visit uses the named equations. A released attempt stores the current device session and time. The two ending views show Orin’s clock and the spring while the child remains at the brake. Going back for another spare or load uses the same route and costs the walk. A child who needs help can take the lower path past the flume.

## Art and recording handoff

| Piece | In this build |
| --- | --- |
| Child | Studio Skywright with its idle, carry socket, walking, running, climbing and jumping clips. |
| Mara, Bea and Orin | Procedural stand-in bodies, clothes and facial movement. |
| Tassel | The existing studio model and pointing rig stand in for the new look. |
| Gearlings | One small folded cart-shaped Gearling stand-in follows the child. |
| Mill | Studio hill, mill, water and timber decks. The rack, sorting rail, raised stone, spares, measurement stick and collar, demonstration bolts, mountings, jump landings and ladders are stand-ins. The brake deck boards, return tray, common starting line and the earth beneath the spring steps are stand-ins. The cutting bench and its dial are set dressing for the later visit. The working brake dial, lever and seven lamps are stand-ins. |
| Clock and spring | The registered clock tower, hands and bells and the planted spring tree with its branch and root-depth pivots. Distant tree silhouettes and some distant houses use the island's grey-box scenery. |
| Market | Studio square, scale, pans, market buildings and houses. The weight stacks and shelf, catch, covered sack, slate, apple, coin and return basket are stand-ins. |
| Audio | Existing studio WAVs for footsteps, handling pieces, contacts, Tassel and bells. Spoken lines appear as captions pending the recording pass. |

The recording list is in [lines.json](../src/game/morning/lines.json). The approved gauge line is “4 in place, 3 found, 7 in all.” Every other string in that file is a stand-in for review, including the 13 opening prompts in `rounds`, the remaining responses in `feedback`, the five families of Tassel prompts in `help`, the one-step prompts in `steps`, and the place, visit and control labels in `stops`, `visits` and `actions`. The scale writes the current round’s equation and the released pan totals directly from game state. The writer can review every rendered line, including the rules package’s alternate equations, together in the word self-check output.

## Reproduce the self-checks

Use Node 22.18.0 on Tony’s Mac. A fresh checkout needs `npm ci` and the studio assets. `node engine-tests/greybox/tools/restore-built.mjs` restores the locked walking world for the full gate. The Vite plugin verifies the morning models against their library digests. Its build-time texture conversion uses the installed `ktx` command. The finished game serves the models from its own build.

After `npm run build`, run `node tools/morning/play.mjs VISIT STYLE OUTPUT` from the repo root. Use a new output directory for each film. Each bot touches the same objects and controls a player uses. The browser test in `test/browser/morning.browser.test.ts` enters from the title, plays all seven mill parts, crosses into Bea’s square, completes a weight round, reopens a basket return, and revisits the finished mill. The bots read the map dot, joints on the physical timber, bolt spacing, weight stacks and slate. Results and evidence are read after actions for assertions.

| Visit | Self-check styles |
| --- | --- |
| `mill-morning` | `alone`, `ends-not-lined-up`, `too-short`, `too-long`, `stick-off-bolt`, `counted-the-start`, `help`, `every` |
| `bea-weights` | `alone`, `answer-comes-next`, `pan-light`, `pan-heavy`, `help`, `every` |

Append `real` for wall-clock timing, or `film` for a frame-by-frame take with the game’s own sound clips mixed at their recorded event times. Run `node tools/morning/check-lines.mjs OUTPUT` for the caption checks. Run `npm run gate` in a detached checkout for the full repository self-check. The lead assigns the independent grade.
