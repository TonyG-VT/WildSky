# Skywright motion review

The page plays ten motion-capture adaptations on the 83-joint, 1.15 m Skywright. The **Face** option uses the passed boy with rigged eyes. The **Body** option exposes the same joint and socket motion on the fitting mesh. Choose a move and camera, play it at speed, or step a frame at a time to inspect contact.

From this worktree, run `node node_modules/vite/bin/vite.js --configLoader runner --config engine-tests/child-moves-2/vite.config.ts` and open `http://127.0.0.1:5450`. Chrome needs WebGPU. The automatic capture opens Chrome using intercepted local files and closes it when it finishes.

## Motion and performance sources

| Clip ID | Capture used | What to look for |
| --- | --- | --- |
| `pickup-ground` | ActorCore, Survival Stand to Kneel and the rise in Pitch Tent01 | The back knee dips into a low lunge, the free arm balances the reach and the left hand lifts the floor bead. |
| `pickup-waist` | ActorCore, Stone Skipping C1 | The child keeps the performer's stagger and approaches with a shallower bend. The fingers clear the bench. |
| `carry-small` | ActorCore, Walk Normal | The right palm steadies a bead. The left arm keeps the walking rhythm. |
| `carry-large` | ActorCore, Walk Normal | The child takes slower steps and holds both crate handles, with space between the crate and the rising knee. |
| `carry-long` | ActorCore, Walk Normal | The staff tilts beside the hip. The free hand and the advancing leg clear the shaft. |
| `put-down` | The two kneeling capture segments, in reverse order | The hand slows as the bead meets the floor, opens, and leaves the bead in place as the child rises. |
| `place-exact` | ActorCore, Stone Skipping C1, retimed in reverse | Gaze and wrist track the cup. The bead stays seated as the fingers withdraw. |
| `push` | ActorCore, Walk Normal | A forward lean loads both hands against the rail as the wheels turn. |
| `pull` | MoCap Online, Mobility Pro Walk B Loop | Two genuine backward walking cycles give the child reversed footfalls. The torso leans back against the handle. |
| `climb-ladder` | MoCap Online, Ladder Pro O12 ascent | One hand supports the child while the other releases and travels. A planted sole meets the curved top of its rung. |

The source pane shows the performer’s motion on its original robot. The pickups and placements use the vendor’s 10 fps previews dissolved between samples for a 30 fps comparison. Forward walking and climbing use the studio’s earlier source films. A steady tracking crop keeps the forward walker, its feet and the floor marks large enough to judge. The backward walk uses 37 frames from the public Mobility Pro viewer. The carry and cart contact is fitted to the child. The source performers in the walking takes have empty hands. The ground pickup and set-down use a supported lunge with the knee above the floor.

The ten real-child video observation reports are under `~/ai-runs/aetherwild-demo/run/child-moves-2/gemini/moves/`. Each records the visible pose changes and timing, including where a camera obscures the feet or hands. The studio’s lesson notes are in `course/alive-digest.md` beside that folder. These informed the contact timing, changes of support, free-arm swing, gaze, and the way weight shifts before the hand moves.

## Lead handoff

Runtime files live in `public/child-moves-2/`. Select a clip by its stable ID in `moves.json`, show the listed fixture groups and play it once at 30 fps. The numbered contact frames are zero-based and inclusive. `rig-map.json` describes the skeleton, the measured travel, planted feet and rung numbers. The portable fixture attaches to the listed palm socket during the hold. The second hand on the crate and both hands on the cart are checked independently. The cart and ladder stay in the scene. The test page demonstrates group selection, positioning and parenting. The game lane owns calls from the world and transitions into and out of these clips.

The editable Blender file is `~/Code/nerdy-games/aetherwild/art/3d/child-moves-2/child-moves.blend`. The body, portable fixtures and wheels use separate actions on named tracks. Exporting the paired face retains the same rest matrices and action channels. The Blender bake contains one key sample per authored frame. The GLB adds four samples per frame to follow a rotating palm between keys.

## Rebuild and verify on the studio Mac

Use the saved studio-authored child fits, hand fits and rig workspace. The fitted archive path below is a new output chosen by the operator. Existing review takes are also kept. Run the capture and composition steps with fresh output directories.

```sh
RUN="$HOME/ai-runs/aetherwild-demo/run/child-moves-2"
VER="$RUN/verification"
PY="$HOME/.local/opt/coacd-1.0.14/bin/python"
BAKE="$VER/review-rebuild.npz"
ANIM=tools/anim/child-moves-2
TEST=engine-tests/child-moves-2
"$PY" -B "$ANIM/fit_moves.py" "$BAKE"
"$PY" -B "$ANIM/verify_fit.py" "$BAKE" "$VER/rebuilt-skin.json"
"$HOME/Code/nerdy-games/.blender-studio/blender.sh" -b --disable-autoexec \
  "$HOME/Code/nerdy-games/aetherwild/art/3d/child-moves/boy_r33_base.blend" \
  --python-exit-code 1 --python "$PWD/$ANIM/build.py" -- "$BAKE"
node "$ANIM/socket_samples.mjs" public/child-moves-2/child-moves.glb public/child-moves-2/moves.json
python3 -B "$ANIM/review/face_variant.py"
"$PY" -B "$ANIM/rig_metadata.py" "$BAKE"
node "$TEST/check-exports.mjs" "$VER/rebuilt-exports.json"
node node_modules/typescript/bin/tsc -p "$TEST/tsconfig.json"
node node_modules/vite/bin/vite.js build --configLoader runner --config "$TEST/vite.config.ts"
node "$TEST/capture.mjs" --out "$VER/rebuilt-engine"
uv run --no-project --with pillow --with scipy python -B "$ANIM/review/films.py" "$VER/rebuilt-pairs" "$VER/rebuilt-engine"
"$PY" -I "$HOME/.claude/skills/build-checks/scripts/shake.py" "$VER"/rebuilt-pairs/*.mp4 --json
```

The skin check uses the rig’s vertex and surface-normal method across all authored samples. It checks selected fixture solids and records their coverage. The GLB check also skins the hands and soles, compares both exports between keys, and scrubs the portable attachment in both directions. The browser capture compares live PlayCanvas world positions and attached geometry with an independent glTF sampler. The final shake measurement applies to the actual side-by-side films. The lead’s receipts and file inventory are in the lane notes and completion JSON.
