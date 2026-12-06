# Pictures for the vision pitch (2026-11-06)

The pictures in the doc "Aetherwild: The World Is the Answer Key" (https://claude.ai/artifact/Bkvffjne4EV6NptLPNSsER) and its PDF.

So pictures sit two to a PDF page without big gaps, the doc uses 16:9 crops of three paintings: `concept-tassel-wide.jpg` (from `../../concepts/2026-10-26/tassel.jpg`, rows 60 to 924), `concept-windwell-wide.jpg` (rows 20 to 884), `concept-sky-harbor-wide.jpg` (rows 70 to 934) and `concept-bridge-wide.jpg` (rows 90 to 954), each `ffmpeg -vf "crop=1536:864:0:Y,format=yuvj444p" -q:v 1`. The giant can't go to 16:9 (any 16:9 crop cuts the child's face or the giant's feet), so `concept-giant-trim.jpg` keeps its top 952 rows (`crop=1536:952:0:0`), which is just short enough for the pages to lay out.

| File | What | How it was made |
|---|---|---|
| `concept-archipelago.jpg` | The Skyloom archipelago at golden hour, the child and Tassel on the sky-ferry, the giant far off | Concept art: Codex (GPT-6 Astra, effort ultra), its image tool |
| `concept-bridge.jpg` | One bead short: the bridge stops short of the far island, the missing bead in the grass, Tassel's tail pointing at it | Concept art: Codex (third try of the second prompt) |
| `concept-windwell.jpg` | The Windwell wakes at dusk: one knot of ten beads and three more (13) rise into its lantern | Concept art: Codex |
| `concept-giant.jpg` | The giant built of tens: legs made of wheels of linked Gearlings, an older Skywright riding at its shoulder | Concept art: Codex |
| `concept-sky-harbor.jpg` | Years later: an older Skywright at the helm, a chart table with a glowing grid and a plotted route | Concept art: Codex |
| `3d-cast.jpg` | The Skywright, Rafi, Tassel and four Gearlings (Champ, Boing, Nugget, Wag) | Blender 5.2 Cycles render of the game's own models in `art/3d/m1/characters/` |
| `3d-roost.jpg` | The roost: ten perches in two rows of five, seven Gearlings home, three on their way, Tassel and the Skywright | Blender render of `art/3d/m1/props/roost-frame`, `perch` and the characters |
| `3d-tassel.jpg` | Tassel close up, 16:9 | Blender render of `art/3d/m1/characters/tassel.glb` (`render-setup/tassel.json`) |
| `miscount-wide.jpg` | The Miscount on his airship, widened to 16:9 so it sits on a page with other pictures | `../../concepts/2026-10-26/miscount.jpg` (portrait), centered sharp over a blurred, stretched copy of itself, with a soft join (ffmpeg) |
| `concept-windmill-angle.jpg` | Fourth grade: the apprentice turns the windmill a quarter turn to face the wind; the floor dial's pointer has moved exactly one quarter of the way round, and four matching sails swing round | Concept art: Codex (second version). The doc uses `concept-windmill-angle-wide.jpg`, rows 115 to 979 |
| `concept-bakery-scoops.jpg` | Fifth grade: twelve empty quarter-cup scoops in three rows of four beside a bowl holding three cups of flour; Tassel on the rim, Plum at the oven | Concept art: Codex (third version). Its tool made this one 16:9 (1672 × 941), so it needs no crop |
| `concept-market-scale.jpg` | Sixth grade: on Bea's level scale, a sealed sack and seven small weights balance nineteen (a row of ten and a row of nine) | Concept art: Codex (second version). The doc uses `concept-market-scale-wide.jpg`, rows 100 to 964 |
| `world-dock.jpg` | The world today (a work in progress): the hero on the sky-dock | `art/3d/m1/renders/dock.png`, unretouched, saved as JPG |
| `world-path.jpg` | The world today: the hero on the path to the roost, islands beyond | `art/3d/m1/renders/start.png`, unretouched, saved as JPG |
| `world-looking-out.jpg` | The world today: the hero at the roost, looking out at the other islands | `art/3d/m1/world/renders/far.png`, unretouched, saved as JPG |

The user picked the three "world today" pictures (4, 5 and 9 of a sheet of nine current renders) on 2026-11-06: "You can show the world as it sits at the moment, like the image of the hero on one of the islands looking out at the others, notating that its still a work in progress", then "Show 4,5, and 9 / From that image set".

The earlier concept art of Tassel and the Miscount is in `../../concepts/2026-10-26/`.

- `prompts/` holds Codex's exact prompts. Each run also had the two 2026-10-26 concept pictures attached as the style reference.
- `render-setup/` holds the render script and scene files. Run them from the repo with:
  `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python render-setup/beauty.py -- render-setup/cast.json`
  (the `out` path in each scene file points to a scratch folder; change it first).
- The script poses each model from one of its own clips. It renders with a see-through background and a floor that only catches shadows, then lays the picture over a painted dawn sky.
