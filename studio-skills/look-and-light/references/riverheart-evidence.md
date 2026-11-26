# Riverheart's numbers (evidence only)

What Riverheart measured, 2026-11-24 to 2026-11-26, so a later job can compare scale and cost. None of it is a default: another game's bars come from its own approved look and the user's words. Measured in Playwright's Chromium on this Mac (Apple M5 Max) at 1920x1080 unless said.

## The style frame (look test, `~/Code/nerdy-games/riverheart/checks/look/LOOK-TEST.md`, `measure.json`, 2026-11-24)

- Frame mean gray 55.4%; the brightest 0.1% started at 94.1% and all of it was on the hero; peak 96.9% on the hero; brightest off the hero 91.9% (a highlight in an eye).
- Hero glass 84% gray; second-rank glass 58% at the top of its breath and 48% at the bottom; its rim 94%. Ink contrast 13 to 1 on the hero, 6.9 (5.0 at the dimmest) on the second rank.
- Light budget used (1.0 = a sunlit white wall, before tone mapping): hero body 2.4, core 3.5, halo 0.85; second rank body 0.5, rim 1.6, halo 0.16; a lamp 0.55; a lit window 0.45; bloom from 1.35. `checkBudget` margins: others at most 0.75 of the hero, the second rank at most half, pulses at least 3 s and at most 0.3 swing (`src/render/light-budget.ts`). Unit-test bars: second rank under half the hero's luminance and over 0.25 dimmer in gray, the rim over 3x its body, ink contrast over 7 and 4.5, no `#000000`, ink under 0.03 and outline under 0.05 luminance (`test/render/look.test.ts`).
- Later, on the game's page, the hero glass at 2.4x white read cream; at 1.2 to 1.6 with a hot core it measured 80% ("the palette's gold can't pass about 81% gray without turning cream", `~/ai-runs/riverheart/wed/notes/fix1-math.md`).
- Timing: 60 fps; GPU 2.6 ms (high tier), 1.5 ms (low tier), 4.0 ms (WebGL2); 5.2 ms at 3840x2160, 7.5 ms at 7680x2160. Warm-up behind the cover: 1.27 s cold (worst frame 1,193 ms hidden, 18.4 ms after the lift), 0.12 s cached.

## Darks and grounding (`checks/build-4/light/README.md`, `~/ai-runs/riverheart/wed/notes/fix2-land.md`, `land.md`)

- Grade: about 0.065 off every channel, nearly all of one under 0.1; shade floor about `0x61` per channel (`0x75` for a grey in the darker shade); drawn light at or under about 0.04 shows black.
- Shadow strength 0.86 held; 0.9 turned a beach navy-black.
- Build 4: a gate in shade from 9% to about 23% gray and its posts from 11-19% to 27-29% by a paler base colour; jetty piles 13-16% to 30-33%; her ground patch from up to 14% under 5% to none under 5% and at most 1.3% under 10%, never lighter, checked at night. A/B numbers re-measured by this skill's `patchdiff.mjs`: opening 18,267 px, p1 5.8, under5 0.6%, under10 2.0%; lesson 41,855 px, under5 2.0%, under10 5.7%.
- Build 3 to fix 2: a deck under patches went 22% under 10% gray (Build 3: 7.7%); toward blue-violet 5.8% and 0.2% under 5%.

## Motion (`checks/build-4/light/README.md`)

- Sunrise filmed at 60 fps: largest frame-to-frame change 0.3% (this skill's `flicker.mjs`: 0.29% of 858 frames); busy frames at 3-6 s were camera motion (60-65% of pixels changing, 54-60% with the sun held still).

## Costs (`src/world/README.md`, `docs/GRASS.md`, `ENGINE-CHECK.md`, `~/ai-runs/riverheart/wed/notes/fix1-land.md`)

- Painting view 9.1 ms GPU; hiding one part at a time: grass about 3 ms, trees about 2.4 ms (leaf cards under 1), river under 1 ms, mist about 0.5 ms, rocks, quay and falls together about 0.5 ms; ground, sky and camera passes the remaining 5 ms. World views 3.8 to 13 ms, all at 60 fps; the widest held 60 fps at 2560x1440. Same view on two runs: 8.8 and 11.5 ms.
- Grass: 580 to 660 thousand of 962 thousand blades drawn; the bounds fix cut the dock view by about a third. Trees: 11,202 / 39,604 / 60,656 cards against budgets of 14,000 / 48,000 / 72,000.
- Land fixes: 277-310 fps against 306-326 unlocked (about 0.2-0.4 ms).
- Engine check looks: PCSS + SSAO + fabric sheen 2.3x the cheapest on WebGPU, 2.9x on WebGL2; WebGL2 1.5-2x WebGPU; the cheapest (1-tap shadows, outlines on 140 shapes) 2.1 ms.
- Tier settings (`src/core/params.ts`): shadow map 2048 high, 1024 low; MSAA 4 and 1; render scale 1 and 0.8; pixel ratio cap 2 and 1. The world's own sun uses 4096 on both tiers (`src/world/world.ts`); the tier's shadow sizes serve the look test and preview pages.

## The look judge, build by build (`~/ai-runs/riverheart/wfrun/demo/out/raw/look2.1.json` to `look4.1.json`)

| Build | Problems | Musts | Minutes | Cost |
|---|---|---|---|---|
| 2 (2026-11-25) | 57 | 32 | 81 | $34.02 |
| 3 (2026-11-26) | 56 | 23 | 62 | $26.60 |
| 4 (2026-11-26) | 31 | 8 | 52 | $23.06 |

Light and look musts that came back build after build: the second-rank glass (white china in Build 2, grey steel in 3 and 4), the hero not the brightest (Build 3), skin flat orange in shade (Build 3), mist as a wall and sheet (Build 2, fixed by Build 3), nothing grounded (Build 2, fixed by Build 3), outlines 10-13 px in a long-lens shot (Build 4), light snapping to sunset in one frame (Build 4).
