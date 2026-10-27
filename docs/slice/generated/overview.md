# Slice overview

Made by `tools/slice/contract.mjs` from the slice contract (`docs/slice/contract.yaml`), version 1.3.0. Don't edit it by hand: change the source and run `npm run slice:generate`.

16 missions in story order. Missions with the same order number can be played in any order; "requires" says what must come first. A station is the mission's system, verb and kind of math; a mission back at an earlier station names it.

The story finishes when the child lands on the giant: the arrival, the roost, the windmill and the bridge, the crest, Meadowwake's three flows and the shared wind, the Windwell at dusk, then, the next day, Mara's bigger repairs at the windmill (the tail vane, the great hub and the great sails), whose song brings the giant. Town questions and later visits are never required. Bots and adult testers count the slice finished at the giant, and they play the town questions and later visits too.

| Order | Mission | Where | Requires | Station | Graded | Met, not graded | Wonder moments |
|---|---|---|---|---|---|---|---|
| 1 | Dawn arrival (`arrival`) | Highwind Haven: Captain Gale's sky-ferry | — | — | — | — | — |
| 2 | Gearlings home (`roost`) | Highwind Haven: Rafi's Gearling roost | arrival | clockwork helpers; find and lead; count one by one to ten | — | S1, S2 | mechanical-creatures, characters-respond |
| 3 | The Crooked Windmill (`windmill`) | Highwind Haven: the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | roost | structures; carry and attach; put two groups together | — | S4, S1 | grass-rolls, characters-respond |
| 4 | Power returns, and the bridge (`bridge`) | Highwind Haven: the bridgehead, with the bead rack and the Gearling wheel | windmill | power; route and send; the missing part of ten | S6 | S2 | bridge-impossible-distance, own-reasoning, characters-respond |
| 5 | Crossing, and the crest (`crest`) | Meadowwake: the crest and its golden-hour view | bridge | — | — | — | crest-islands, mechanical-creatures |
| 6 | The Whistling Stones (`stones`) | Meadowwake: the Whistling Stones ridge | crest | sound; roll and arrange; compare and order | S3 | S1 | mechanical-creatures, own-reasoning, characters-respond |
| 6 | The Tumble Mill's bucket lift (`mill-lift`) | Meadowwake: the Tumble Mill, with its bucket lift, sluice gate and waterwheel | crest | water and weight; pour and ride; take away, and both sides the same | S5 | — | own-reasoning |
| 6 | High Pasture (`pasture`) | Meadowwake: High Pasture, with the Meadow Steps (stones 1 to 20) and three vents | crest | a grazing herd; ring bells; count on and back along a numbered path | S2, S1 | — | mechanical-creatures, own-reasoning, characters-respond |
| 7 | The Tumble Mill's sluice gate (`mill-gate`) | Meadowwake: the Tumble Mill, with its bucket lift, sluice gate and waterwheel | mill-lift | the mill-lift station again | S7 | — | own-reasoning, characters-respond |
| 7 | One gust, two needs (`shared-wind`) | Meadowwake: the cloud dock, with the ferry's mooring and the Windgate | pasture | weather; split; split ten between two needs | S6, S9 | — | grass-rolls, own-reasoning, characters-respond |
| 8 | The Windwell wakes (`windwell`) | Meadowwake: the Windwell, with its knotting post and mending eye | stones, mill-gate, shared-wind | the loom's threads; tie and thread; a ten and some ones | S8 | S1 | ancient-machine, settlement-glows, grass-rolls, own-reasoning, characters-respond |
| 9 | The tail vane (`tail-vane`) | Highwind Haven: the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | windwell | the windmill station again | S4 | — | own-reasoning, characters-respond |
| 10 | The great hub (`great-hub`) | Highwind Haven: the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | tail-vane | the windmill station again | S6 | — | own-reasoning, characters-respond |
| 11 | The great sails (`great-sails`) | Highwind Haven: the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | great-hub | the windmill station again | S8 | — | own-reasoning, characters-respond |
| 12 | Reaching the giant (`giant`) | Highwind Haven: the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | great-sails | — | — | — | mechanical-creatures |
| 13 | Questions about the real world (`town-questions`) | both islands, from the town square, with Bea's market, Orin's clock tower and Lio's map room | crest | townsfolk; walk over, count and answer; questions about the real state of the world | S9, S1, S2, S3, S4, S5, S6, S7, S8 | — | own-reasoning, characters-respond |

## Skills

| ID | Skill | Range |
|---|---|---|
| S1 | count to 20 | 1 to 20 |
| S2 | count on and back | 0 to 20 |
| S3 | compare | 0 to 10 |
| S4 | add within 10, including unknown parts | 0 to 10 |
| S5 | subtract within 10, including unknown parts | 0 to 10 |
| S6 | partners of 10 | 0 to 10 |
| S7 | the equal sign means "the same as" | 0 to 10 |
| S8 | teen numbers as a ten and ones | 11 to 19 |
| S9 | word problems from the real world | 0 to 20 |
