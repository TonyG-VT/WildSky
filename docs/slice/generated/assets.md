# Slice asset list

Made by `tools/slice/contract.mjs` from the slice contract (`docs/slice/contract.yaml`), version 3.0.0. Don't edit it by hand: change the source and run `npm run slice:generate`.

Hero assets get top Tripo quality; scenery can be lighter, procedural or reused (the user's answer: "Yes, hero vs scenery"). Counted objects are placed by code in exact numbers, and their countable parts are made in code, never baked into an AI-made mesh. Mission names in lists are separated by semicolons.

## Characters (hero)

| ID | Name | Role | Missions |
|---|---|---|---|
| tassel | Tassel | the companion (see tassel) | Dawn arrival; Gearlings home; The Crooked Windmill; Power returns, and the bridge; The Whistling Stones; The Tumble Mill's bucket lift; The Tumble Mill's sluice gate; High Pasture; One gust, two needs; The Windwell wakes; The tail vane; The great hub; The great sails; Questions about the real world |
| miscount | the Miscount | The villain. In the slice he is only glimpsed: his airship crosses the Windwell at dusk, his towering hat and long coat show at the rail, his pockets clink with stolen beads, and he grumbles that this child can count. | The Windwell wakes |
| mara | Mara | engineering mentor | Dawn arrival; The Crooked Windmill; Power returns, and the bridge; The tail vane; The great hub; The great sails |
| rafi | Rafi | a 7-year-old Gearling keeper who chalks tallies at the roost | Dawn arrival; Gearlings home; Power returns, and the bridge; Questions about the real world |
| bea | Bea | market keeper with a balance scale | Dawn arrival; Questions about the real world |
| orin | Orin | clockmaker; the clock tower stutters and can't strike until the windmill is fixed | Dawn arrival; The Crooked Windmill; Questions about the real world |
| plum | Plum | baker | Dawn arrival; The Crooked Windmill; Power returns, and the bridge; Questions about the real world |
| gale | Captain Gale | sky-ferry captain | Dawn arrival; One gust, two needs |
| lio | Lio | cartographer; keeps the map that numbers the pasture stones | High Pasture; Questions about the real world |
| wren | Wren | naturalist with a tally board of creatures (the blueprint's naturalist, renamed so no name sounds like Tassel) | The Whistling Stones; Questions about the real world |
| bramble | Bramble | herder of the Bellwethers | High Pasture; One gust, two needs; Questions about the real world |
| hesper | Hesper | Windwell keeper, the only one out at night | The Windwell wakes; Questions about the real world |

## Creatures (hero)

| ID | Name | What | Where |
|---|---|---|---|
| gearling | Gearlings | knee-high clockwork helpers whose wind-up keys turn as they walk; each has its own shape, colors, wind-up key and personality, at counting stations too, and each still counts as one | Dawn arrival; Gearlings home; Power returns, and the bridge; Questions about the real world |
| bellwether | Bellwethers | copper-fleeced grazers that follow the herd bell and mow wherever they stop | High Pasture; Questions about the real world |
| sky-hare | sky-hares | shy hares that ride updrafts; they come back when the Whistling Stones sing | The Whistling Stones; Questions about the real world |
| clockwork-bee | clockwork bees | flowers bloom where they pass | ambient |
| glow-moth | glowing moths | gather at lamps at night | The Windwell wakes; ambient |
| muddler | Muddlers | the Miscount's clockwork crows (see muddlers) | High Pasture; The great sails; Questions about the real world |
| giant | the stilt-legged giant | a gentle giant that wades the cloud sea far below; seen from the bridge, reached once at the end | Crossing, and the crest; Reaching the giant |

## Interactive objects and buildings (hero)

### Dawn arrival (`arrival`)

- the sky-ferry

### Gearlings home (`roost`)

- the roost (10 perches in 2 rows of 5)
- Rafi's chalk board
- the barrel
- the brass-rung trellis
- Plum's bakery (roof, trellis and yard)

### The Crooked Windmill (`windmill`)

- the windmill (tower, rotor with 7 sockets, scaffold)
- 7 rotor braces
- the brass gauge
- the dock crane and crank
- the clock tower (brass rungs, hands and bells)
- Orin's winding key
- the flour sacks

### Power returns, and the bridge (`bridge`)

- the windmill's first bead spool (10) and finite second spool (16)
- Plum's ovens and low lever, with 11 beads heating them in batches of 3 and 8
- the bead thread through town
- three flat-belt stations and their collecting trays
- three bridge racks (10 cups each) and three spans (10 leaves each)
- an opaque cover at the second and third racks
- Rafi's whistle
- separate mill storage for misses and all extra rack output
- a resettable test strip with up to nine reusable wooden sample beads
- the glider

### Crossing, and the crest (`crest`)

- the three glowing threads

### The Whistling Stones (`stones`)

- whistle-stones with 1 to 10 holes (made in code)
- the ridge's stepped sockets
- the wind gate
- Wren's tally board

### The Tumble Mill's bucket lift (`mill-lift`)

- the mill tower
- the bucket lift (platform, rope, pulley, bucket with scoop marks, notches 0 to 10)
- the spill tap and notch
- the sluice door

### The Tumble Mill's sluice gate (`mill-gate`)

- the sluice gate with two counterweight buckets on equal arms
- the gate's crossbar with its equation
- the waterwheel
- Hum's fountain

### High Pasture (`pasture`)

- the Meadow Steps (20 numbered stones, made in code)
- the herd bell and back bell with the ring-count notch
- three vents
- Lio's map

### One gust, two needs (`shared-wind`)

- the Windgate and its splitter (notches 0 to 10)
- the ferry's sails
- the vents' puff marks
- the two wind threads
- Hum's baskets

### The Windwell wakes (`windwell`)

- the Windwell (rotor, broken thread, mending eye and its cradle)
- the knotting post (10 cups)
- 16 beads and their knots
- Hesper's lantern dial (tens and ones wheels)
- the Miscount's airship, with the Miscount at its rail

### The tail vane (`tail-vane`)

- the tail vane (up to 10 sockets)
- the brace depot
- the hoist basket and chute
- the hilltop weathervanes
- the ferry's mast vane

### The great hub (`great-hub`)

- the great hub (10 sockets)
- the hub's control post with brass and copper dials
- the brace depot with brass and copper piles
- the tuning lever

### The great sails (`great-sails`)

- the great sails
- the winch with its big and small wheels and its dial
- Mara's bead bin (20 beads)
- the windmill's knotting post (10 cups)
- the dock crane's winch
- the ferry's mast winch

### Reaching the giant (`giant`)

- the glowing wind-current

### Questions about the real world (`town-questions`)

- Bramble's notched crook
- Lio's map
- Wren's tally board
- the clock tower's bells, hooks and bell board
- Orin's bell cart
- Plum's bun tray, cloth and order slate
- Rafi's chalk board
- Bea's scale (equal arms), equal-mass goods and slate
- Hesper's lantern dial (tens and ones wheels) and lamp threads

## Walk-in places (hero)

Each of these needs its inside built as well as its outside. Everything else, such as the other houses, the market and the docks, is outside only. Lit rooms show through their windows, so Hum can still light up street by street. The list adds places to explore and changes no mission: every mission's numbers, actions, help and completion stay as written. How each place is built (its doors, its inside, the camera indoors) is settled by the research on walk-in places.

| ID | Place | Where | Note |
|---|---|---|---|
| in.bakery | Plum's bakery | Plum's bakery, with the oven and the lever on the windmill's bead thread | the oven's beads are part of the bridge mission |
| in.clock-tower | Orin's clock tower and workshop | the town square, with Bea's market, Orin's clock tower and Lio's map room | climb up among the gears |
| in.map-room | Lio's map room | the town square, with Bea's market, Orin's clock tower and Lio's map room | — |
| in.windmill | the Crooked Windmill | the Crooked Windmill on the hill above town, with its scaffold, brace depot and hoist, and later Mara's knotting post and bead bin | up inside to the gears and the great hub |
| in.mill | the Tumble Mill | the Tumble Mill, with its bucket lift, sluice gate and waterwheel | the bucket lift and the waterwheel |
| in.windwell | the Windwell's chamber | the Windwell, with its knotting post and mending eye | — |
| in.ferry | Captain Gale's sky-ferry | Captain Gale's sky-ferry | the deck and cabin, while it sails |
| in.tent | Wren's tent | Wren's tent and tally board | — |
| in.giant | the giant | on the stilt-legged giant | the child lands on it at the end |

## Counted objects (placed by code)

### Gearlings home (`roost`)

- Gearlings: 10 (3 at home, 7 runaways in groups of 2, 1 and 4)
- perches: 10, in two rows of five
- Rafi's tally marks: one per Gearling home

### The Crooked Windmill (`windmill`)

- rotor braces: 7 (4 in place, 3 to find)
- rotor sockets: 7
- the brass gauge's lamps: one per brace

### Power returns, and the bridge (`bridge`)

- beads kept in the ovens and bridge: 41 (10 from the first spool, 16 from the finite second spool and 15 from successful main runs)
- oven beads: 11 in two batches (3, then 8)
- arriving beads at the three racks: 7, 2 and 6
- the three racks: 10 cups each, completed by belt orders of 3, 8 and 4
- bridge leaves: 10 per span, across three spans
- flat-belt output: one bead per completed forward circuit, never above the saved order

### The Whistling Stones (`stones`)

- whistle-stones: 3 to 6
- holes in each stone: 1 to 10, made in code
- sockets on the ridge: one per stone

### The Tumble Mill's bucket lift (`mill-lift`)

- scoops in the bucket: 0 to 10
- landing notches: 0 to 10
- the spill notch's marks: 0 to 10 scoops to pour

### The Tumble Mill's sluice gate (`mill-gate`)

- scoops in each counterweight bucket: 0 to 10
- the numbers on the gate's crossbar: one over each bucket

### High Pasture (`pasture`)

- the Meadow Steps: 20 stones, numbered as the generator says
- rings of the bell: one stone each
- vents: 3

### One gust, two needs (`shared-wind`)

- wind-beads in a gust: 10
- the ferry's rigged sails: one bead each
- the vents' empty puff marks: one bead each
- the splitter's notches: 0 to 10

### The Windwell wakes (`windwell`)

- beads on the floor: 16
- the knotting post's cups: 10, in two rows of five
- knots: ten beads each
- the thread's marks: one per bead

### The tail vane (`tail-vane`)

- braces in the hoist basket: up to 10
- tail-vane sockets: 5 to 10, with the braces in place

### The great hub (`great-hub`)

- great-hub sockets: 10
- brass and copper braces in the hoist: up to 10 in all

### The great sails (`great-sails`)

- beads in Mara's bin: 20
- the knotting post's cups: 10, in two rows of five
- the winch's pegs: one knot peg and nine bead pegs
- the sails' marks: one per bead

### Questions about the real world (`town-questions`)

- Bellwethers up the hill, or led down: up to 20
- the herd's stone and the steps to where it will stop: up to 20
- hares on the ridge and at the burrows: up to 10 each
- bells hanging and empty hooks in the clock tower: up to 10 in all
- buns on Plum's tray: up to 10
- Gearlings out helping and at the roost: 10 in all
- goods on each side of Bea's scale: up to 10
- beads on a lamp's thread: 11 to 19, as a knot and loose beads

## Scenery

### Dawn arrival (`arrival`)

- Highwind Haven's docks
- town and grassy banks
- the cloud sea
- far islands through cloud

### Gearlings home (`roost`)

- long grass

### The Crooked Windmill (`windmill`)

- the hill above town

### Power returns, and the bridge (`bridge`)

- rooftops along the bead thread
- the cloud sea

### Crossing, and the crest (`crest`)

- the far islands and their threads of light
- the cloud sea
- Meadowwake's hills
- the dark hamlet of Hum

### The Whistling Stones (`stones`)

- the ridge
- long grass

### The Tumble Mill's bucket lift (`mill-lift`)

- the brook

### The Tumble Mill's sluice gate (`mill-gate`)

- the mill race

### High Pasture (`pasture`)

- High Pasture's tall grass and hill
- a Muddler's nest in the hedge

### One gust, two needs (`shared-wind`)

- the cloud dock

### The Windwell wakes (`windwell`)

- Hum's streets and lamps
- Highwind Haven's lamp far across the sky

### The great sails (`great-sails`)

- a Muddler's nest on the windmill's roof

### Reaching the giant (`giant`)

- the cloud sea below the islands
- the far islands

## Audio

### Dawn arrival (`arrival`)

- the intro score
- wind
- a wobbling drone
- a stuttering clock
- Tassel's first lines

### Gearlings home (`roost`)

- counting chimes 1 to 10 with bells on 5 and 10
- Gearling chirps
- Rafi's lines

### The Crooked Windmill (`windmill`)

- the rotor's groan and balance
- the clock's first chimes
- the Haven theme
- Mara's lines

### Power returns, and the bridge (`bridge`)

- beads rolling
- the flat belt and collecting tray
- racks and spans locking
- the final ring
- Plum's and Mara's lines

### Crossing, and the crest (`crest`)

- the crest music
- wind

### The Whistling Stones (`stones`)

- a note per hole
- the rising home song
- the wind's leak

### The Tumble Mill's bucket lift (`mill-lift`)

- scooping and pouring
- the pulley
- the platform's ride

### The Tumble Mill's sluice gate (`mill-gate`)

- scoops in the buckets
- the gate swinging level
- the wheel
- the fountain

### High Pasture (`pasture`)

- herd bells
- hooves
- mowing
- Bramble's lines

### One gust, two needs (`shared-wind`)

- the gust
- sails filling
- vents breathing
- Gale's and Bramble's lines

### The Windwell wakes (`windwell`)

- the waking
- Hum's music layer
- the Miscount's grumble and clinking pockets
- Tassel's memory of the Weaver

### The tail vane (`tail-vane`)

- the hoist
- the vane spinning true

### The great hub (`great-hub`)

- a chord for each way to make 10
- the hub spinning true

### The great sails (`great-sails`)

- the winch
- the great sails unfurling

### Reaching the giant (`giant`)

- the giant's strides
- the closing music

### Questions about the real world (`town-questions`)

- each asker's questions
- voiced whole for every number set the asker can use

## Ambient, across the slice

- Creatures: clockwork bees, glowing moths
- People: background visitors (traders, ferry passengers), each looking and acting differently
- People: townsfolk going about their daily routines
- World: grass and flowers moving in the wind
- World: sky, clouds and the cloud sea, by time of day
- World: rain, only between attempts at stations that allow it
- Audio: wind and ambience for each place
- Audio: each place's music, which gains a permanent instrument with each restoration
