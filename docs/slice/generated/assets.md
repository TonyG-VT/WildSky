# Slice asset list

Made by `tools/slice/contract.mjs` from the slice contract (`docs/slice/contract.yaml`), version 0.9.0. Don't edit it by hand: change the source and run `npm run slice:generate`.

Hero assets get top Tripo quality; scenery can be lighter, procedural or reused (the user's answer: "Yes, hero vs scenery"). Counted objects are placed by code in exact numbers, and their countable parts are made in code, never baked into an AI-made mesh. Mission names in lists are separated by semicolons.

## Characters (hero)

| ID | Name | Role | Missions |
|---|---|---|---|
| tassel | Tassel | the companion (see tassel) | Dawn arrival; Gearlings home; The Crooked Windmill; Power returns, and the bridge; The Whistling Stones; The Tumble Mill; High Pasture; One gust, two needs; The Windwell wakes; The windmill's harder ideas; Questions about the real world |
| miscount | the Miscount | The villain. In the slice he is only glimpsed: his airship's shadow crosses the Windwell at dusk as he grumbles that this child can count. | The Windwell wakes |
| mara | Mara | engineering mentor | Dawn arrival; The Crooked Windmill; Power returns, and the bridge; The windmill's harder ideas |
| rafi | Rafi | a 7-year-old Gearling keeper who chalks tallies at the roost | Dawn arrival; Gearlings home; Power returns, and the bridge; Questions about the real world |
| bea | Bea | market keeper with a balance scale | Dawn arrival; Questions about the real world |
| orin | Orin | clockmaker; the clock tower bongs the wrong count until the windmill is fixed | Dawn arrival; The Crooked Windmill; Questions about the real world |
| plum | Plum | baker | Dawn arrival; The Crooked Windmill; Power returns, and the bridge; Questions about the real world |
| gale | Captain Gale | sky-ferry captain | Dawn arrival; One gust, two needs |
| lio | Lio | cartographer; keeps the map that numbers the pasture stones | High Pasture; Questions about the real world |
| wren | Wren | naturalist with a tally board of creatures (the blueprint's naturalist, renamed so no name sounds like Tassel) | The Whistling Stones; Questions about the real world |
| bramble | Bramble | herder of the Bellwethers | High Pasture; One gust, two needs; Questions about the real world |
| hesper | Hesper | Windwell keeper, the only one out at night | The Windwell wakes; Questions about the real world |

## Creatures (hero)

| ID | Name | What | Where |
|---|---|---|---|
| gearling | Gearlings | knee-high clockwork helpers whose wind-up keys turn as they walk; identical at counting stations, with personality only in how they move | Dawn arrival; Gearlings home; Power returns, and the bridge |
| bellwether | Bellwethers | copper-fleeced grazers that follow the herd bell and mow wherever they stop | High Pasture |
| sky-hare | sky-hares | shy hares that ride updrafts; they come back when the Whistling Stones sing | The Whistling Stones |
| clockwork-bee | clockwork bees | flowers bloom where they pass | ambient |
| glow-moth | glowing moths | gather at lamps at night | The Windwell wakes; ambient |
| muddler | Muddlers | the Miscount's clockwork crows (see muddlers) | ambient |
| giant | the stilt-legged giant | a gentle giant that wades the cloud sea far below; seen from the bridge, reached once at the end | Crossing, and the crest; Reaching the giant |

## Interactive objects and buildings (hero)

### Dawn arrival (`arrival`)

- the sky-ferry

### Gearlings home (`roost`)

- the roost (10 perches in 2 rows of 5)
- Rafi's chalk board
- the barrel
- the brass-rung trellis

### The Crooked Windmill (`windmill`)

- the windmill (tower, rotor with 7 sockets, scaffold)
- 7 rotor braces
- the brass gauge
- the dock crane and crank
- the clock tower's hands
- Orin's winding key
- the flour sacks

### Power returns, and the bridge (`bridge`)

- the windmill's bead spool (2 rows of 5)
- Plum's gate and lever
- Plum's oven with 3 bead cups
- the bead thread through town
- the bridgehead rack (2 rows of 5)
- the Gearling wheel and its gate
- Rafi's whistle
- the folded bridge (10 segments)
- the glider

### Crossing, and the crest (`crest`)

- the three glowing threads

### The Whistling Stones (`stones`)

- whistle-stones with 1 to 10 holes (made in code)
- the ridge's sockets
- the wind gate
- Wren's tally board

### The Tumble Mill (`mill`)

- the bucket lift (platform, rope, pulley, bucket with scoop marks, notches 0 to 10)
- the spill tap and notch
- the sluice gate with two counterweight sides and buckets
- the waterwheel
- Hum's fountain

### High Pasture (`pasture`)

- the Meadow Steps (20 numbered stones, made in code)
- the herd bell and back bell with the ring-count notch
- three vents
- Lio's map

### One gust, two needs (`shared-wind`)

- the Windgate and its splitter (notches 0 to 10)
- the ferry's 4 sails
- the vents' puffs
- the two wind threads
- Hum's baskets

### The Windwell wakes (`windwell`)

- the Windwell (rotor, broken thread, mending eye)
- the knotting post (10 cups)
- 20 beads and their knots
- Hesper's lantern dial
- the Miscount's airship (seen as a shadow)

### Reaching the giant (`giant`)

- the glowing wind-current

### The windmill's harder ideas (`windmill-return`)

- the tail vane (up to 10 sockets)
- the brace depot with brass and copper piles
- the hoist basket and chute
- the great hub (10 sockets)
- the great sails
- the winch with its hopper and dial

### Questions about the real world (`town-questions`)

- Bramble's notched crook
- Lio's map
- Wren's tally board
- the clock tower's bells and bell board
- Plum's bun tray and order slate
- Rafi's chalk board
- Bea's scale and goods
- Hesper's lantern dial and lamp threads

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

- beads: 10 from the spool, plus one per Gearling lap
- the oven's bead cups: 3
- the rack's slots: 10, in two rows of five
- bridge segments: 10
- Gearlings lined up at the wheel's gate: up to 10, with a lamp each on the gate

### The Whistling Stones (`stones`)

- whistle-stones: 3 to 6
- holes in each stone: 1 to 10, made in code
- sockets on the ridge: one per stone

### The Tumble Mill (`mill`)

- scoops in the bucket: 0 to 10
- landing notches: 0 to 10
- scoops in each counterweight bucket: 0 to 10

### High Pasture (`pasture`)

- the Meadow Steps: 20 stones, numbered as the generator says
- rings of the bell: one stone each
- vents: 3

### One gust, two needs (`shared-wind`)

- wind-beads in a gust: 10
- the ferry's sails: 4, and the beads in each
- the vents: 3, and their puffs (2 each)
- the splitter's notches: 0 to 10

### The Windwell wakes (`windwell`)

- beads on the floor: 20
- the knotting post's cups: 10, in two rows of five
- knots: ten beads each
- the thread's marks: one per bead

### The windmill's harder ideas (`windmill-return`)

- braces in the hoist basket: up to 10
- tail-vane sockets: up to 10
- great-hub sockets: 10
- beads and knots in the winch's hopper: up to 19

### Questions about the real world (`town-questions`)

- Bellwethers up the hill: up to 20
- the herd's stone and the steps to where it will stop: up to 20
- hares on the ridge and at the burrows: up to 10 each
- bells hanging and bells waiting in the clock tower: up to 10 in all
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

### The Tumble Mill (`mill`)

- the brook
- the mill tower

### High Pasture (`pasture`)

- High Pasture's tall grass and hill

### One gust, two needs (`shared-wind`)

- the cloud dock

### The Windwell wakes (`windwell`)

- Hum's streets and lamps
- Highwind Haven's lamp far across the sky

### Reaching the giant (`giant`)

- the cloud sea below Meadowwake
- the far islands

## Audio

### Dawn arrival (`arrival`)

- the intro score
- wind
- a wobbling drone
- a bell ringing the wrong count
- Tassel's first lines

### Gearlings home (`roost`)

- counting chimes 1 to 10 with bells on 5 and 10
- Gearling chirps
- Rafi's lines

### The Crooked Windmill (`windmill`)

- the rotor's groan and balance
- the Haven theme
- Mara's lines

### Power returns, and the bridge (`bridge`)

- beads rolling
- segments locking with counting chimes
- the low bell of ten
- Plum's and Mara's lines

### Crossing, and the crest (`crest`)

- the crest music
- wind

### The Whistling Stones (`stones`)

- a note per hole
- the rising home song
- the wind's leak

### The Tumble Mill (`mill`)

- scooping and pouring
- the pulley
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
- the Miscount's grumble
- Tassel's memory of the Weaver

### Reaching the giant (`giant`)

- the giant's strides
- the closing music

### The windmill's harder ideas (`windmill-return`)

- a chord per way to make 10
- the great sails unfurling

### Questions about the real world (`town-questions`)

- a voiced question family per asker
- with number slots filled from the world

## Ambient, across the slice

- Creatures: clockwork bees, glowing moths, Muddlers
- People: background visitors (traders, ferry passengers), each looking and acting differently
- People: townsfolk going about their daily routines
- World: grass and flowers moving in the wind
- World: sky, clouds and the cloud sea, by time of day
- World: rain, only between attempts at stations that allow it
- Audio: wind and ambience for each place
- Audio: each place's music, which gains a permanent instrument with each restoration
