# WildSky Phase 2 known limits

## boundary

The original `tools/game/engine-boundary.mjs` failed on both `bd652db8` and `7b673004`. It reported “These files import the engine outside stage, render, world, actors, game” and listed the same eight paths relative to `src/` on both commits. Each file has one such import. The hashes and the lines containing the module name below are from `7b673004`. The import statements are shown on one line.

| Path | SHA-256 at `7b673004` | Line | Import outside the allowed folders |
| --- | --- | --- | --- |
| `src/parts/ferry/actors-boy.ts` | `4b19e5be69c80429040fb38a45a4988f3016d3dd9f99188d7af4f8b048ab3692` | 4 | `import { Mesh, Quat, VertexBuffer, type AnimTrack, type Asset, type ContainerResource, type Entity, type MeshInstance, type RenderComponent } from 'playcanvas'` |
| `src/parts/ferry/actors-gale.ts` | `59243153f5ad48c646911a11d71589c3c40018b313af26f6671e6165fabe0f28` | 1 | `import { Quat, Vec3, type Entity } from 'playcanvas'` |
| `src/parts/ferry/actors-knot.ts` | `d855c32c7d71c444bcd54a69016705f6d833854aebae14a47ee49eea9f87bfb5` | 4 | `import { BLEND_NORMAL, Color, Mesh, MeshInstance, StandardMaterial, TorusGeometry, type ContainerResource, type Entity, type GraphicsDevice } from 'playcanvas'` |
| `src/parts/ferry/actors.ts` | `1acfc89b7008cdc89e3e45f28663f18c4206912ecc1293a548895d6e25d06053` | 4 | `import { BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, Quat, StandardMaterial, TorusGeometry, Vec3, type GraphicsDevice } from 'playcanvas'` |
| `src/parts/ferry/camera.ts` | `1e1916906d7364441535c220d41a2a1d1b4f826bc9fe33816b337cb57537f4cc` | 1 | `import { Vec3, type Entity } from 'playcanvas'` |
| `src/parts/ferry/clouds.ts` | `feac0da7ce7ac6f174c2b3a3466919521d31d6b3ed9ca8c5439326ce16608bcb` | 1 | `import { BLEND_NORMAL, CULLFACE_NONE, Entity, StandardMaterial, Texture, Vec3 } from 'playcanvas'` |
| `src/parts/ferry/scene.ts` | `0ba3c1679759d31904387875e3245a53b927417f4998def97a186e79a83fac18` | 2 | `import { type Entity } from 'playcanvas'` |
| `src/parts/roost/trellis.ts` | `93e68818480d1834b3e33d9553fa699e14f93b4840e044030e4ca819082b031c` | 1 | `import type { Entity } from 'playcanvas'` |

The gate uses [the boundary baseline](../tools/game/engine-boundary-baseline.json). Each recorded import can match once in its own file. A new import, including a duplicate, fails the step. A removed import passes with a reminder to shrink the baseline and this table.

**End condition** (approved plan B5, After Stop 2) — “Address the eight engine-boundary violations with the proper engine wrapper”.

## browser

[The browser gate](../tools/game/browser-gate.mjs) runs the original suite. A match needs the full test name, one assertion failure and its exact first source location, including the column. Skips, extra failures and errors outside a test block the gate. The gate checks for the presence of all three listed cases, the two direct town starts and the bakery's first caption. It does not detect a missing test outside this list. When a required failure passes, the gate asks for this list and the code to be updated. Only the bakery case is intermittent. The Director required the roost reload to pass during 4b on 17 December at about 03:01. Its failure allowance ended when the real runner returned to the count. Run `npm run test:browser` for the raw results.

Evidence paths below start at `~/ai-runs/aetherwild-demo/`. The joined base reports are in `phase2-2026-12-16/main-1/`. The decisions are in `phase2-2026-12-16/gate-rules-1/LEAD-NOTES.md` (17 December, 03:02). The later one on the roost reload is in `phase2-2026-12-16/mainnext-fixes-1/spec.md` (17 December, 07:11).

### Direct town starts

Under `Part 3 (town) in Chromium across both tiers` both direct starts fail at `test/browser/part-town.browser.test.ts:49:34`. After `advance(900)`, `expect(capStart.showing).toBe(true)` receives `false`.

- `plays through town on WebGPU high from ?fresh=1&part=town to roost`
- `plays through town on WebGL2 low from ?fresh=1&part=town to roost`

See `batch-1214c/BROWSER.md` lines 31–84, `batch-1214c/alone-01.log` and `alone-02.log`, and `batch-1214d/NOTES.md` line 3 for the base. See also `main-1/KNOWN-LIMITS.md` and `main-1/gate-browser-22.log` lines 43–79 for `7b673004`.

**End condition** — Plan B5, After Stop 2, requires fixing “both direct town caption failures independently of full Start”. If the runner drives the town captions in the rough stretch, test that start separately too.

### Bakery first caption (intermittent)

`Part 5 (bakery-1 — Plum's bakery) in Chromium > enforces hunt lines 5.01, 5.02, strict roof priority 5.03 over 5.02, and roof-height guard` may pass. The only accepted failure is at `test/browser/part-bakery-1.browser.test.ts:240:24` when the caption is exactly empty and the assertion expects it to contain “My oven's stone cold!”.

See `main-1/isolated-22.log`, `main-1/bd652db8-bakery-22.log` and `main-1/7b673004-bakery-22.log`. It failed on both of those builds and passed on `1a7ad1a1` and in earlier batches.

**End condition** — Plan B5's After Stop 3 bakery work. A single pass does not retire it.

The Game Director (17 Dec 2026, about 3:01 AM): “KNOWN-LIMITS, marked intermittent, with your evidence. It counts as matching the base only when it fails at line 240 with an empty first caption. Any other failure in that file is new. It ends with B5's After-Stop-3 bakery row, since the bakery is outside the first stretch.”

### Sky colour stays required

The approved threads set 3 (`1a7ad1a1`, World's m1-medium) supplies the expectation. In `src/world/sky/sky.ts` the renderer replaces the model light with a dawn override and `look.ts`'s `DAY_AIR`. The change in `src/core/sky/palette.ts` is thread glow. Its placeholder sky colours never set the visible gradient here.

The test checks the exact horizon, upper sky and zenith RGB values sent to the shader at both times. The roost camera faces the horizon. For the top quarter of the picture, the required blue-minus-red increase comes from the upper stops `#729fd9` and `#81befd` through the colour conversion in `look.ts`. The test also requires over 30% of the picture to change. Set `WILDSKY_PLANT_DAWN=1` on the sky test to draw day with dawn's gradient and see the assertion fail.

## used

The gate explicitly passes `--stage rough` to [used.mjs](../tools/direction/used.mjs). Each stage keeps the earlier requirements. An unknown section blocks immediately.

A registered check with no result on this build blocks at every stage when the proof folder holds a seal for the build. No row, a row for another fingerprint, a status other than pass or fail, or an empty result is no result. The line names the check (`used: check <id> ...`). A registered check whose result is `fail` blocks at every stage on that same seal. With no seal, a recorded fail stays a note until strict.

No `seal.json` is an ordinary gate run. The missing-result lines, and a recorded fail, stay notes at groundwork and rough, and they start to block at strict. With no seal, a `waivers.json` that cannot be read, or that is not a list, is only a note. The ordinary gate still passes. A missing `waivers.json` changes nothing.

A `seal.json` that is there but cannot be read, or that is not a seal for a build, is not "no seal". It blocks at every stage, and the line names the seal (`seal.json cannot be read` or `seal.json does not match a seal for this build`). A `seal.json` that is a link, broken or not, is a seal that cannot be read (`symlink`). It is not "no seal". The missing-result lines and a recorded fail block as well. A seal for a build is version 1, a 40-character hex commit, a time that is not in the future, and a 64-character hex site fingerprint. A seal of that shape still counts when `dist` does not match. That mismatch stays a note until strict. An evidence file that is present but stamped for another build (its version, commit, fingerprint or time does not match this seal) blocks at every stage. A check listed twice in that file blocks at every stage too (`check results repeats <id>`). A missing evidence file stays a note until strict. The missing-result lines still block.

The only way past a missing result or a recorded fail on a sealed build is `waivers.json` in the proof folder, a list. Each waiver has `check`, `fails` (what fails, or that it never ran), `why`, `by`, `at` and `fingerprint`, all present and not empty. It counts only when the fingerprint is this seal's, the check is registered, the check actually failed or did not run, and the check has a grade. A grade is a finding in `evidence.json` whose `id` or `check` is that check, or `severity` or `grade` on the check row or its `result`. The words are the same fold the evidence writer uses (`blocks play`, `confuses`, `must fix`, `noticeable rough spot`). A word other than those four, on a finding for that check or on the check row, refuses the waiver (`unknown grade`), even when another word on the same check would have counted. A grade of blocks play or confuses cannot be waived, open or resolved. A failed check with no grade cannot be waived until it has one. A waiver that does not count is printed (`used: waiver does not count: ...`) and the check still blocks. One that counts is printed every time. The line says what happened: `used: waived: check <id> failed: <fails>. Why: <why> (<by>, <at>)` when the result is fail, or `did not run` in place of `failed` when the check has no row. Another blocked reason is printed in that same place (`ran on another fingerprint`, `skipped or unknown result status`, `returned nothing`). The last line always ends with the number of waivers that counted (`used: N wiring problems, M waived`), so a green gate with a waiver does not read as a clean one. Maker, checker and watcher lines are not waived. When a seal file is present, a `waivers.json` that cannot be read, or that is not a list, blocks at every stage. `release.mjs` prints each counted waiver as `release: waived: ...` and writes those lines on the receipt as `waivers`. The evidence writer copies `waivers.json` into its scratch audit, so a graded fail with a waiver that counts can be written. A failed check with no waiver that counts still cannot.

| First required | What blocks the gate |
| --- | --- |
| Groundwork | The registry with all 16 defaults, the standards manifest including the Stop 1 kept list, and the visit marker rules supplied by `phase2/used-inputs`. A marked part must lack a sheet and an unmarked part must have one. When the proof holds a seal for the build, also a registered check with no result on that build, a registered check whose result is fail, a check listed twice, and an evidence file stamped for another build, unless a waiver for this seal counts for the missing result or the fail. A seal file that cannot be read, including a link, or does not match a seal for a build, blocks here too. So does a `waivers.json` that cannot be read or is not a list, when a seal file is present. With no seal that line is a note. |
| Rough (4b) | Beat sheets loaded, bindings in both directions, fired beats, `run.json` visits, the old-beat map, caption-to-recording map and any first-stretch part still marked. The same seal, missing-result, recorded-fail, duplicate-check, other-build evidence and waiver lines as groundwork. |
| Strict (Stop 2 sealed build) | With no seal file, a registered check with no result, and a recorded fail, start to block here. Also a missing seal, a seal that does not match `dist`, a missing evidence file, the evidence standards version, maker and checker (and a live watcher's observation), coverage and release receipts. An evidence file stamped for another build, and a check listed twice, already block at groundwork. Coverage includes the four fingerprints, motion-reader results, observer pairs and fresh-play capture. Receipts include `moves.json` and the initial site record. A waiver that counts is still printed here, and it clears only the missing result or the recorded fail. |

Findings before their required stage print as `used: report: ...` and do not count. A missing result or a recorded fail on a sealed build, a check listed twice, an evidence file stamped for another build, a seal file that cannot be read (including a link) or does not match a seal for a build, and, when a seal file is present, an unreadable or non-list `waivers.json`, are not in that group: they count at every stage. With no seal, an unreadable or non-list `waivers.json` is a note. A counted waiver is printed and is not a wiring problem. Plain `node tools/direction/used.mjs` and the release audit are strict. The marker implementation belongs to the inputs branch. The release prints every counted waiver (`release: waived: ...`) and stores those lines on the receipt.

**End condition** — The rest of the strict column (a missing evidence file, `dist`, coverage, receipts, and, when there is no seal, a missing result or a recorded fail) still starts when `gate.json` stops passing `--stage rough`. An evidence file that is present but stamped for another build already blocks, and so does a check listed twice. That flag is still there. Removing it was the written end of the old exception, and it has not happened. This change does not wait for that removal: on a sealed build, a missing result and a recorded fail block while the flag remains, unless a waiver for that seal counts. Update the gate invocation test when the flag does come out.

The Game Director (17 Dec 2026, about 3:08 AM): “Gate now on every branch: the registry with the 16 defaults, and the standards manifest (my kept rule, with the continuity check on the kept list).” “The story parts gate from 4b on. 4b brings the 26 sheets into the repo, its runner plays them, and the beat map, caption map and runner record are part of its done-when.” And of the run.json markers: “At 4b's check, it also fails when any first-stretch part (pick, ferry, way-in, town, roost) is still marked. The marker list only shrinks.”

### Kept check: open items

Codex's independent check of the kept check's last round ([kept.mjs](../tools/direction/kept.mjs), 17 Dec 2026, about 8:42 AM) found all nine current kept citations genuine, and four holes that no current kept row uses. They stay open until the owner starts a fix set. Until then, Stop 2's sealed-build receipts list each kept citation's source file, which must be decisions.md or an owner-words file, and confirm that no kept row uses the one-line question-and-answer form.

1. **Must-fix: a test file can supply an owner's pass.** Codex: “`tools/direction/kept.mjs:9,41–48` reads whichever file the citation names.” “This gap predates the three changes.”
2. **Must-fix: a labelled question can count as the answer.** Codex: “`tools/direction/kept.mjs:16,19–21,32–36` takes the first quotation after a colon outside parentheses.” “These are constructed examples. No current kept row uses this form.”
3. **Minor: the end of the clock can still be part of a longer token.** Codex: “`kept.mjs:13,16` allows the text following the captured time to start immediately with more letters.”
4. **Minor: removing Vitest removes the guard that checks for it.** Codex: “But `library/rh-gate/gate.mjs:63–79` only executes commands still in the step.”

**End condition** — The owner's fix set closes each hole with a planted test that fails on the current check. Remove this section then.

The Game Director (17 Dec 2026, about 8:54 AM): “Until the owner starts a fix set: put the four holes in KNOWN-LIMITS as this piece's open items, quoting Codex.”

## Ignored world files

Run `npm run check:world-files` before a local visit. [The inventory](../tools/game/world-files.json) lists destinations, SHA-256 hashes and original sources for a self-contained checkout. It includes the 56 files in `main-1/world-files.tsv` (47 greybox assets, six replacement ground models and three water files) and the two cached cast originals. The roost and scatter-height files are tracked.

For Skywright and Tassel, a greybox copy takes precedence over the morning cache. If both are missing, the check names and verifies the original in `aetherwild/art/3d/m1/characters/` beside the studio library. An installed file with a wrong hash still fails.

A plain copy of `bd652db8` lacked 72 files and showed “WildSky didn't finish loading” without saying why. That count came from a different checkout. A wrong installed copy can be worse than a missing one. The loader chooses an installed file before the source in its lock, then rejects a mismatched hash even if the source would work. Restore the exact version named in the diagnostic. The development server sends the same directions in its response and log.
