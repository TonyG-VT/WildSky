# One beside: proof

The rule that at most one friend walks the road with the boy, and that a second friend is active only inside a
named job, is `src/companions/one-beside.mjs`. Who walks and who waits comes from `content/game/crew-roster.json`,
which ships with a stand-in pair and `stand_in: true`. This folder proves the rule two ways: tests, and one staged
film with a picture. Neither claims the live walker, the physics or the navigation, and neither picks who the friend
is: the roster's pair is a stand-in until the owner answers and the lead fills in the real ids.

Node 22 for every command: `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`, run from the repo root.

## Checks (no browser)

```
node engine-tests/companions/beside-proof/check.mjs [--json FILE] [--keep]
```

1. **Tests.** Run `node --test engine-tests/companions/test/one-beside.test.mjs` for the 21 tests alone.
   The game's Vitest configuration skips this file.
2. **Planted faults.** The runner tries a clean copy and 18 altered copies in a temporary directory. Each fault
   must cause a test failure with the full test count. The last three remove job name validation, both road
   timer resets, and the check for a road friend already working at a job. Use `--keep` to retain the scratch
   directory under `TMPDIR`. The JSON report gives its path.
3. **Roster.** The file still says `stand_in: true`.
4. **Paths.** All changes stay inside the lane. The four follow files and `companion-settings.ts` stay untouched.
5. **Library.** Both camera modules match their entries in `library.lock.json`.

The runner exits 0 when all five checks pass. A period with an empty road id allows only zero travellers.
If the roster assigns the same friend to a job and the road, either request order counts that friend once
on the road. Leaving the road requires a new request to activate that friend again. Leaving, switching ids
or rewinding the clock starts a fresh interval for the route watch and preserves recorded failures.

## Film and picture (headless Chromium, WebGPU)

```
node engine-tests/companions/beside-proof/film.mjs --out DIR [--stills] [--boy FILE]
```

`DIR` must be outside the repo. It writes:

| File | What |
|---|---|
| `one-beside.mp4` | 12 s, 1920x1080, 30 frames a second, one game-clock step and one draw a frame |
| `one-beside-1280.mp4` | the same film delivered at 1280x720 |
| `one-beside-picture.png` | 2560x1440, the last camera pose, taken when both friends' eyes are open |
| `one-beside-strip.jpg` | 16 frames in a 4x4 grid |
| `one-beside-camera.json` | the camera's place and target every frame |
| `film.json` | everything found: the rule's answers, sources and their sha256, errors, requests, shake, camera numbers |

It fails (exit 1) on any page or console error, any request to another address or for a missing file, a device
that isn't WebGPU, an answer from the rule other than the six it expects, a roster without `stand_in: true`, a
shake verdict other than PASS on either copy, or a picture under 1920 wide. Each frame must also keep the
post, board and footing inside the frame above the caption. `film.json` records their smallest margins in
`minPostMarginsPx`. Exit 2 when it couldn't start.

What the page does (`page/main.js`): it reads the roster through the rule for the period in `staging.json`
(`after-roost`), asks the rule for the road friend, opens the named job (`mill`), asks for its second friend, and
then asks three things the rule must refuse (the job friend on the road too, travel with 3, a carry). It stages
exactly what the rule answered: the road friend beside the boy, the job friend at a plain stand-in post off the road.
Nobody travels: both friends play their idle at speed 1 (what the game's motion picks for a still Gearling), and only
the camera moves. The caption along the bottom comes from the rule's answers and says the pair is a stand-in, not
the owner's choice.

Where each friend's files come from is `models.json`, by the id the roster gives; the game's own follower list
(`FOLLOWERS`) is not read. The crawler comes from `git show 3d323b2` of its lane branch, the grabber from
`library/aw-gearling-grabber/` checked against the repo's `library.lock.json` (1.0.0). The boy is the game's own
file, `dist/morning-assets/child.glb` (the same bytes as aw-skywright 1.0.0), loaded as
`src/game/morning/workshop.ts` loads him: in-place idle, the plain head cover, the sole contact's plain path and
the hip filter. Each Gearling runs on the game's runtime, `src/actors/gearlings/gearling.js`. The look (sky, sun,
tone curve, ground) is the Gearlings' engine test page's.

`--stills` makes PNGs at the camera keys instead of the film, for checking the framing.
