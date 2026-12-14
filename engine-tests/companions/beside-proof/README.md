# One beside: proof

The rule that at most one friend walks the road with the boy, and that a second friend is active only inside a
named job, is `src/companions/one-beside.mjs`. Who walks and who waits comes from `content/game/crew-roster.json`,
which ships with a stand-in pair and `stand_in: true`. This folder proves the rule two ways: tests, and one staged
film with a picture. Neither claims the live walker, the physics or the navigation, and neither picks who the friend
is: the roster's pair is a stand-in until the owner answers and the lead fills in the real ids.

Node 22 for every command: `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`, run from the repo root.

## Checks (no browser)

```
node engine-tests/companions/beside-proof/check.mjs [--json FILE]
```

1. **tests**: `node --test engine-tests/companions/test/one-beside.test.mjs`. All 12 pass; none skipped. (vitest
   only runs `test/**/*.test.ts` and `tools/game/test/**/*.test.ts`, so these run under Node's own test runner.)
2. **mutants**: a scratch copy outside the repo passes as it is, and each of 15 planted faults makes the tests fail
   (two friends on the road, a carry accepted, a failed route that brings the friend back, the rule clearing
   `stand_in`, and so on: the list is in `check.mjs`).
3. **roster**: `stand_in` is still `true`.
4. **paths**: the branch changes only this lane's paths, and never the follow lane's four files or
   `src/game/morning/companion-settings.ts`.
5. **library**: the two camera parts copied here from the studio library (`library/`, recorded in
   `library.lock.json`) still match the library (`library check`).

Exit 0 when all five pass.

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
shake verdict other than PASS on either copy, or a picture under 1920 wide. Exit 2 when it couldn't start.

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
