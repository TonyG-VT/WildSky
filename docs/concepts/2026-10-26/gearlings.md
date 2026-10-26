# Gearlings, 2026-10-26

The ten Gearlings Rafi keeps at the roost, each its own character. The lead's earlier note said the Gearlings
would look identical where the child counts them, and the user answered: "I want to change this, give them
variety, it help keep their minds engaged! And doing the same thing over is no fun!" (`docs/decisions.md`).

How they were made: three Claude designers (Opus 5.5 at max) each drew up a set of ten from a different angle,
two Claude judges scored the sets, and a final designer built these ten from the best set and the best ideas
of the other two. The lead settled the questions the designers left open (below). `gearlings.json` holds the
designs as the designers wrote them, with each Gearling's full image description and the lineup's; where it
differs from this page, this page wins. The 3D
models, game files and chirps are being made from these designs, for `art/3d/gearlings/`; they aren't finished
yet, and a README there will describe them once they are.

Nothing here changes how the game works: the slice contract (`docs/slice/contract.yaml`) still says what the
Gearlings do, and these designs say what each one looks, moves and sounds like.

## The ten

| ID | Name | At first play | Color | Shape | Moves by | Key |
|---|---|---|---|---|---|---|
| gearling.01 | Cubby | home on the roost | green | a block between two big wheels | wheels | rounded square |
| gearling.02 | Yawn | home on the roost | copper | a round kettle with a spout, an arched handle and a droopy cap | legs | crescent moon |
| gearling.03 | Champ | home on the roost | brown | a pony on curved rockers | rocking | tulip |
| gearling.04 | Boing | on Plum's roof | red | a bean on a spring | spring hop | ring |
| gearling.05 | Dandy | on Plum's roof | yellow | a wide, flat-topped dome on a short stem | shuffle and float | acorn |
| gearling.06 | Nugget | in the dock barrel | pink | a plain egg | rocking | heart |
| gearling.07 | Zoom | in the long grass | white | a low boat under a tall triangle sail | wheels | fish tail |
| gearling.08 | Wag | in the long grass | sky blue | a puppy with floppy ears and a bone tail | legs | dog-bone |
| gearling.09 | Hike | in the long grass | silver-grey | a tall can on three long legs | legs | three-loop clover |
| gearling.10 | Tock | in the long grass | lavender | a narrow pyramid on one wheel with an upright pendulum | wheels | violin scroll |

## The lead's decisions

The designers left six questions that neither the user's words nor the contract settle. They are staging and
art calls, so the lead made them:

1. **Empty perches show a faint wind-up-key outline.** The contract's scaffold said "a faint Gearling outline",
   which no longer fits ten different Gearlings. The key is the one thing all ten share, and its outline doesn't
   say which Gearling goes where (the contract now says this).
2. **Every Gearling takes the same time** to walk from the roost to the gate after a toot and to run its lap at
   the Gearling wheel; only the style differs. How a Gearling moves never changes how long a child waits.
3. **The habits that react to the child stay**: Boing copying the child, Tock ticking in step, Wag sniffing
   shoes, Nugget peeking from behind legs, Zoom circling and Yawn waking as the child comes close. They are
   only for show: they never point the way, and they stop while anything is counted.
4. **Each Gearling carries its bun in its own carry spot** in Plum's question. The contract says the child sees
   "the Gearlings come and go" and each took one bun; the carry spot is how a Gearling takes its bun away.
5. **The roof pair come down two ways**: Boing follows the child down the trellis, one bounce per rung, and
   Dandy steps off the roof's edge and floats down under its canopy. (The kit says the roof pair come down
   after the child climbs down; this is how each does it.)
6. **Boing stays red.** Plum's roof has red clay tiles (the approved bakery reference and its 3D model), and the
   model's roof has a flat grey stone top, which is the walkable part of the roof. Boing waits on that stone top,
   where it shows against the stone and the sky rather than the tiles; Dandy's yellow shows anywhere. Boing's
   spot (`anchor.gearling.04`) is placed there, and Boing's finished model is checked on the roof.

## What all ten share

From the designers' notes:

### Silhouettes (as flat black shapes at 3 to 6 m)

- Shapes: a block between two big wheels; a round kettle with a spout, an arched handle and a droopy cap; a pony on curved rockers; a bean on a spring; a wide, flat-topped dome on a short stem; a plain egg; a low boat under a tall triangle sail; a puppy with floppy ears and a bone tail; a tall can on three long legs; a narrow pyramid on one wheel with an upright pendulum.
- Ways of moving: two-wheel balance, waddle, rocking gallop, spring hop, shuffle-and-float, rock-and-scoot, sail-roll, trot, three-legged pivot walk and one-wheel balance.
- In long grass their tops differ: a white sail; a silver can and clover key held up on long legs; a lavender point with a ticking pendulum; a puppy's ears popping up as it bounds.

### Same size

All ten are drawn about 40 to 46 cm tall to the top of the body (keys and Tock's pendulum not counted), with similar bulk. Each fits a 40 cm footprint when perched. Scale all ten together by one factor to the game's knee height. Hike's stretch (about 52 cm) and Boing's full bounce last only a moment while moving; on perches and in line-ups they're at normal height.

### Colors

Ten color words, one each: green (Cubby), copper (Yawn), brown (Champ), red (Boing), yellow (Dandy), pink (Nugget), white (Zoom), sky blue (Wag), silver-grey (Hike) and lavender (Tock).
- All are real materials and natural paints with satin or matte, worn finishes: verdigris, copper, chestnut paint, madder red, waxed canvas, knitted wool, sailcloth, enamel tin, pewter, lavender paint. They belong in a world of brass, copper, wood, wool, glass and stone, and don't look like plastic toys.
- Boing and Dandy stand out against the sky and against a slate or thatched roof. (Lead's note: Plum's roof has red clay tiles; see decision 6.) Nugget's pink shows the moment it rolls out of the dark barrel. The grass four are white, blue, silver and lavender against green, and three of them stand taller than the grass by shape.
- Shape alone tells every pair apart, for children who see some colors alike.
- None is black (the Muddlers), plum (the Miscount; Tock's lavender is pale and cool), brass-bodied with glowing thread (Tassel) or fleecy (the Bellwethers).

### Family likeness

Every Gearling has the same face: two round, glossy black eyes like a teddy bear's, each under a brass eyelid, and a small closed smile. Every key turns in a small brass collar. That is the at-a-glance "this is a Gearling" cue, and it's unlike Tassel's big ringed brown eyes.

### Counting safety

- One closed shape and one face each.
- No lids, doors, pouches or open spouts, so nothing can hide inside a Gearling. Yawn's lid is fixed and hidden under its nightcap, and its spout tip is closed.
- Nothing hangs loose (no tassels, pompoms, flags, chains or bells) and nothing glows.
- None is barrel-shaped (Hike's canister has no hoops) or bun-shaped.
- No part has a face or could pass for another Gearling. There are no rows of dots, stripes or rivets, and no numbers.
- Every habit plays only between counts. On a perch or in a gate line-up each holds still in its perch pose: Boing squashed down as if holding its breath, Yawn not snoring, Tock propped on its pendulum, Dandy's canopy half closed, Zoom's mast folded.
- Following is only for runaways: once a Gearling perches, it stays until a toot calls it. None has a favorite perch, so the perch-filling order holds.
- The only thing a Gearling ever carries is one of Plum's buns, in its own carry spot, during Plum's question.

### Keys

Ten bow shapes: rounded square, crescent moon, tulip, ring, acorn, heart, fish tail, dog-bone, three-loop clover and violin scroll. They sit in six places: the back, standing up on the back or top, tilted on the head, the stern, the tail and the side. Each turns its own way:
- in clicks
- winding down, then spinning awake
- a half-turn per rock
- a flip per landing
- lazily, then whirling as it floats
- turn and pause
- with how fast it rolls
- with how happy it is
- one turn per step
- in time with a pendulum

Every key is a separate part in a collar.

### Chirps

Ten kinds of sound: ratchet and drawer clack, yawn-hum and snore, creaky whinny, jaw-harp twang, umbrella fwoomp, cork-pop boom, sail snap and pulley squeak, bellows bark, hinge creak, and wood-block tik-tok. None is a bell, chime, ringing tone, whistle, toot or rising run of notes, so none can be confused with the counting chimes, the bells on 5 and 10, or Rafi's toots.

### Names

Cubby, Yawn, Champ, Boing, Dandy, Nugget, Zoom, Wag, Hike, Tock. Each is one or two syllables with no r sounds or hard blends, and each starts with a different sound. They're checked against Tassel, Wren and every townsperson, the Miscount, the Muddlers, the place names, number words (nothing near forty, nine, dozen, fifty or twenty) and the retired name (none starts with P, ends in -ip or contains it). Keep them out of the Skywright name options.

### Building

- Tripo makes each body from its concept image; in Blender each splits into the rigid parts listed under it.
- Remake thin parts as simple parts instead of keeping Tripo's: Boing's spring, Dandy's ribs and canopy panels, Zoom's mast and sail, Tock's pendulum, Hike's and Wag's legs, Yawn's handle, every key, and the shared eyes and eyelids. One face kit lets all ten share one blink.
- Five motion families can share code: wheels (Cubby, Zoom, Tock), rigid legs swinging from a hinge (Yawn, Wag, Hike), rocking (Champ, Nugget), a spring hop (Boing) and shuffle-and-float (Dandy). Far from the camera, any of them can drop to a body bob plus the key's turn. This replaces the plan's shared Gearling crowd animation.
- Two quick checks before building: render all ten as small flat black shapes and confirm each is easy to tell apart, and make sure the dock barrel is big enough for Nugget (a 40 cm egg).
- If an image model muddles the lineup, make it as two images of five with the same camera, light and roost.

## Each Gearling

### gearling.01 Cubby, home on the roost

A sensible little green block on two heavy stone wheels that always parks perfectly straight.

- **Body and motion:** A solid, squarish body about 28 cm on each side, with softly rounded edges and no lid, door or seam, rides between two big solid stone wheels about 40 cm across, one on each side like round cheeks: about 40 cm tall and 38 cm wide. It balances on its two wheels: it tips forward a little to roll, tips back to stop, then settles with one small nod, and it turns on the spot by rolling its wheels opposite ways. Its key sticks straight out of the middle of its back and turns in crisp quarter-turns, click... click..., always stopping square. Perch pose: parked square to the perch, wheels locked, key level; the same in a line-up at the gate. In Plum's bun question it carries its bun on its flat top. Lap at the Gearling wheel: a smooth, steady roll and a tidy stop. Rigid parts: body (tilts on the axle), two wheels, key, two eyelids.
- **Materials and colors:** Copper weathered to a soft, chalky verdigris green, with bright polished copper caps on its corners; wheels of smooth slate-grey stone with brass hubs; brass eyelids and key collar; round, glossy black glass eyes. Satin and matte finishes, the patina a little uneven like real old copper. Reads as a green block with grey wheels.
- **Key:** A pewter loop shaped like a rounded square, like a tiny window frame, on a short shank in a brass collar in the middle of its back. The only square key, and the only one that turns in clicks and always stops square.
- **Personality and habit:** Tidy, careful and sensible, with a soft heart: it likes everything just so. Habit: it always parks perfectly straight, square to whatever is beside it, and gives one satisfied nod. If it ends up even a little crooked, it backs up with a fussy ratchet and tries again, sometimes twice. The child sees this right on the roost's perches.
- **Sound:** A neat ratchet 'krrk-krrk', then a satisfied wooden 'clack', like a drawer shutting.
- **Why it's there at first play:** When the gust came, Cubby did the sensible thing and put its brakes on. Its heavy stone wheels never budged, and it's still on its perch, parked perfectly straight.

### gearling.02 Yawn, home on the roost

A sleepy copper kettle in a wool nightcap that dozes off whenever it stops, then wakes with a jolt as if it had been awake all along.

- **Body and motion:** A round, squat kettle body about 30 cm across and 26 cm tall on two short, stubby legs, with a short curved spout in front for a nose (its tip rounded shut, not an open spout) and a fixed arched handle over the top: about 44 cm to the top of the handle. A cream wool nightcap is pulled over the top where a lid would be, so there's no lid to open, and the cap's floppy tip droops forward over one eye. It walks with a rocking side-to-side waddle, the cap's tip bobbing with each step. Its key, in the middle of its back, turns slowly as it walks, winds down and stops when it dozes off, and gives one quick spin when it wakes with a start. Perch pose: settled low on its legs, eyes half closed, perfectly still (it never snores while anything is being counted); the same in a line-up at the gate. In Plum's bun question it carries its bun on top of its nightcap, under the arch of its handle, which keeps it from falling. Lap at the Gearling wheel: a yawning waddle. Rigid parts: body with spout, handle and nightcap, the nightcap's tip (hinged), two legs, key, two eyelids.
- **Materials and colors:** Warm rosy copper with soft hand-polished wear and a few gentle dents; a walnut grip on the handle; a cream undyed wool nightcap with no pompom or tassel; brass eyelids and key collar; round, glossy black glass eyes. Satin copper, matte wool. Reads as a copper kettle in a cream cap.
- **Key:** A brass crescent moon on a short shank in a brass collar in the middle of its back. The only moon, for the sleepiest Gearling, and the only key that winds down to a stop and then spins awake.
- **Personality and habit:** Gentle, dozy and kind. Habit: whenever it stops, it nods off and snores, the tip of its nightcap lifting and dropping with each snore. When the child comes close it wakes with a jolt, cap tip flipping up, and looks around as if it had been awake all along. Its big, slow yawns are catching.
- **Sound:** A low, sagging 'hmmm-waaah' yawn-hum; asleep, a soft 'hrrr... pff' snore. It never whistles or steams.
- **Why it's there at first play:** Yawn slept right through the gust on its perch. The child hears it snoring before they see it.

### gearling.03 Champ, home on the roost

An eager painted rocking pony that rocks as hard as it can to get places, and sometimes gets nowhere at all.

- **Body and motion:** A rounded carved pony about 42 cm to the tips of its ears and 40 cm long, with a nodding head, a carved wooden mane and a short carved curl of a tail. Its four short legs are fixed to two long curved rockers. It travels by rocking: each forward rock scoots it a little way, like a slow gallop, with its head nodding on every rock. When it's excited it rocks hard on the spot and goes nowhere. Its key stands straight up from the middle of its back, where a saddle would be, and turns half a turn on each forward rock. Perch pose: rockers level, head up, perfectly still; the same in a line-up at the gate. In Plum's bun question it carries its bun on its rump, behind the key. Lap at the Gearling wheel: a proud rocking gallop. Rigid parts: body with legs and rockers (one piece), head (nods), tail, key, two eyelids.
- **Materials and colors:** Smooth beechwood painted a warm chestnut brown, with a cream carved mane and tail and a few simple cream folk-painted leaves on its flanks (no dots, stripes or tally-like marks); rockers of honey-colored bare wood; a soft red-painted key; brass eyelids and key collar; round, glossy black glass eyes and a touch of rosy cheek. Satin paint worn pale at the edges, like a well-loved toy. Reads as a brown pony on golden rockers.
- **Key:** A carved wooden key with a tulip-shaped bow, painted soft red, standing straight up from its back in a brass collar. The only flower, and the only key that turns in half-turns, one for each forward rock.
- **Personality and habit:** Eager, big-hearted and a bit of a show-off. Habit: when it's excited it rocks wildly on the spot without going anywhere, then stops, tosses its head and looks around proudly, as if it had just done something grand. It gives the child a little nod every time they pass.
- **Sound:** A creaky wooden whinny, 'hee-hee-heee', like a rocking chair giggling, over the hollow clop-clop of its rockers.
- **Why it's there at first play:** When the gust blew the others away, Champ rocked as hard as it could to chase after them and never left its perch. It's still puffing, very proud, and sure it chased the wind away.

### gearling.04 Boing, on Plum's roof

A red jumping bean on one big spring: a copycat who's brave going up and nervous coming down.

- **Body and motion:** A smooth, gently curved bean-shaped body about 28 cm tall on one chunky coil spring with a round foot pad: about 42 cm tall standing, 36 cm squashed and 48 cm at full stretch. It only hops: small bounces as it wanders, big boings when it's excited, leaning the way it wants to go. Its key sticks up from the top of its head, tilted back like a cowlick, and flips a quarter-turn with a little jiggle on every landing. Perch pose: squashed down on its spring and perfectly still, as if holding its breath; it does the same in a line-up at the gate. In Plum's bun question it carries its bun in a shallow dip on top of its head, in front of the key ring; the bun hops a little with each bounce and lands back. Lap at the Gearling wheel: a run of quick bounces. Rigid parts: body, spring (remade in Blender as a coil that code squashes along its length), foot pad, key, two eyelids.
- **Materials and colors:** Madder-red satin paint over wood, softly worn at the edges, with one polished brass band round its middle; brass spring, foot pad, eyelids and key collar; round, glossy black glass eyes. Reads as a red bean on a gold spring.
- **Key:** A big, plain round brass ring, like a little hoop, on a short shank in a brass collar on top of its head. The only plain ring, and the only key that turns on landings instead of steps.
- **Personality and habit:** Bouncy, eager and a born copycat; brave going up, nervous coming down. Habit: it copies the child. Jump and it does a huge boing, stop and it freezes mid-pose, turn and it turns. Out and about it can't keep still and bounces on the spot while it waits, but on a perch or in a line-up it squashes down and holds its breath.
- **Sound:** A springy jaw-harp 'boyoyoyoing' that wobbles up and down.
- **Why it's there at first play:** Boing copied the gust's big leaps, bounced up Plum's brass-rung trellis rung by rung, and then looked down. Up was easy; down is scary. It's waiting on the roof for a friend to go down with, and once the child climbs up, it follows them down, one bounce per rung.

### gearling.05 Dandy, on Plum's roof

A dreamy yellow umbrella-cap who watches the clouds and floats gently down from anywhere high, like a dandelion seed.

- **Body and motion:** A stout, cream-colored stem-body about 22 cm tall on two small round feet, under a wide, gently domed canopy about 38 cm across with a broad, almost flat top, growing from its head like a mushroom cap: about 40 cm to the top of the canopy and 46 cm to the top of its key. No arms. It walks with quick little shuffling steps, canopy bobbing. When it steps off anything high, it spreads its canopy and floats slowly down, turning like a seed. Its key sits on the very top of the canopy, like an umbrella's tip, and turns lazily as it walks and in a fast whirl as it floats. Perch pose: its canopy panels tip halfway down, like a half-closed umbrella, so it fits one perch and never covers a neighbor; the same in a line-up at the gate. In Plum's bun question it carries its bun on the flat top of its canopy, beside the key. Lap at the Gearling wheel: a quick shuffle, canopy bobbing. Rigid parts: stem body, two feet, canopy hub, six stiff canopy panels on hinged ribs (remade in Blender), key, two eyelids.
- **Materials and colors:** Sunflower-yellow waxed canvas canopy on fine brass ribs, with a scalloped cream edge; cream-painted wooden stem-body; brass feet, eyelids and key collar; round, glossy black glass eyes. Matte canvas and satin paint, softly weathered. Reads as a big yellow cap.
- **Key:** A turned wooden acorn with a brass cap, on a short brass shank in a collar at the very top of the canopy. The only wooden knob, and the only key that whirls fast while it floats.
- **Personality and habit:** Dreamy and gentle: a cloud-watcher who loves high places and breezes. Habit: it tilts its canopy into every breeze and closes its eyes, and whenever it's up somewhere high, it steps off and floats down instead of climbing.
- **Sound:** A soft 'fwoomp', like an umbrella popping open, then a dreamy 'aaah'.
- **Why it's there at first play:** The gust caught its canopy like a dandelion seed and floated it up onto Plum's roof. It's been watching the clouds ever since, so lost in them that it doesn't hear anyone calling from below. Only when the child climbs up and comes close does it notice them and smile; when the child climbs back down, it steps off the edge and floats down by the trellis.

### gearling.06 Nugget, in the dock barrel

A shy, giggly, rose-pink knitted egg that rocks instead of walking and loves snug, echoey places.

- **Body and motion:** An upright egg, wide end down, about 40 cm tall and 28 cm wide, with a heavy rounded bottom so it always rocks back upright: no legs, no wheels, nothing sticking out but its key. It moves by rocking from side to side and scooting forward a little with each rock, faster when it's happy, and it never falls over. Its key, low on its back, turns a little on each rock and pauses between rocks: turn, pause, turn, pause. Perch pose: settled into its perch, not rocking; the same in a line-up at the gate. In Plum's bun question it carries its bun in a soft dip on top of its head; the bun wobbles with each rock but never falls. Lap at the Gearling wheel: a happy rock-and-scoot. Rigid parts: body (rocks and slides), key, two eyelids. The simplest build of the ten.
- **Materials and colors:** Rose-pink chunky knitted wool fitted snugly over the whole egg as one covering, not a loose cosy, with one thin polished brass band round its middle; a round polished brass face plate with soft rosy cheeks; brass eyelids and key; round, glossy black glass eyes. Matte wool, satin brass. Reads as a soft pink egg.
- **Key:** A brass loop shaped like a heart, on a short shank in a brass collar low on its back. The only heart, and the only key that turns and pauses with each rock.
- **Personality and habit:** Shy, giggly and cuddly; it loves small cozy places and echoes. Habit: it booms 'bwoomp' into anything hollow to hear the echo, rocks harder and giggles when it's happy, and when it feels shy it rocks behind the child's legs and peeks out.
- **Sound:** A deep, hollow 'bwoomp', like a cork popping out of a big empty jug, then a bubbly giggle.
- **Why it's there at first play:** The gust rolled it into the barrel by the dock, and inside, its 'bwoomp' boomed so wonderfully that it stayed there, booming and rocking the barrel, so a child can hear it and see the barrel wobble on its own. When the child pushes the barrel over, Nugget rolls out, rocks upright and giggles.

### gearling.07 Zoom, in the long grass

A little land sailboat with a big white sail that sets off with every breeze.

- **Body and motion:** A chubby, rounded wooden hull about 34 cm long and 16 cm high with a closed deck, on three small wheels (one in front that steers, two at the back), with a short mast and one big triangular sail: about 46 cm to the top of the sail. Its face is at the front of the hull. It rolls smooth and quick, swinging its sail round to catch the wind and leaning into turns; when a gust comes, it surges ahead. Its key points straight back from the stern like a rudder and spins faster the faster Zoom rolls. Perch pose: mast and sail folded back along its hull, so it sits low and never covers a neighbor; the same in a line-up at the gate. In Plum's bun question it carries its bun on its deck in front of the mast, like cargo. Lap at the Gearling wheel: a leaning roll with its sail full. Rigid parts: hull (leans), three wheels (the front one steers), mast and sail as one stiff, gently curved panel (remade in Blender) that swings and folds, key, two eyelids.
- **Materials and colors:** Honey-varnished wooden hull with a brass rail and brass-rimmed wheels; a white canvas sail with one soft ochre-yellow band along its bottom edge; brass eyelids and key collar; round, glossy black glass eyes. Satin varnish, dry matte canvas. Reads as a white sail over honey wood.
- **Key:** A brass fish's tail with two broad flukes, on a short shank in a brass collar at the stern, where a rudder would be. The only tail-fin key, and the only one whose speed follows how fast it rolls.
- **Personality and habit:** Breezy, bold and excitable, with a big heart: it loves the wind more than anything. Habit: whenever a breeze ripples the grass, its sail fills and it shoots ahead, then swings back in a wide circle to check you're still there. Now and then it forgets to lower its sail, and a gust rolls it backwards, looking embarrassed.
- **Sound:** A snappy sail 'fwap!' and a creaky little pulley squeak, 'wee-ik'.
- **Why it's there at first play:** The gust filled its sail and blew it far out into the long grass, and it's been tacking back and forth there like a boat on a green sea, having far too much fun to stop. Its white sail shows above the grass. When the child comes near, it sails a ring round them and tags along.

### gearling.08 Wag, in the long grass

A sky-blue tin puppy whose wind-up key is its tail, spinning faster the happier it is.

- **Body and motion:** A small, rounded four-legged puppy shape about 40 cm to the top of its head and 38 cm long with its tail key, with a round head, floppy ears and a little nose. It trots on four short one-piece legs that swing from its hips and shoulders, like an old wind-up toy dog, ears flapping and head nodding; in long grass it bounds, so its ears pop up above the grass. When it stops, it sits on its haunches. Its key is its tail: it sticks out behind and spins as Wag trots, fast when it's happy, slow when it isn't sure, and a blur when it's overjoyed. Perch pose: sitting on its haunches, tail key still; the same in a line-up at the gate. In Plum's bun question it carries its bun on its back, between its shoulders. Lap at the Gearling wheel: an eager trot. Rigid parts: body, head, two ears (hinged), four legs (remade in Blender as simple parts), key, two eyelids.
- **Materials and colors:** Sky-blue painted tin like an old enamel toy, with a few soft scuffs showing the metal; brass joints and nose; floppy walnut-brown leather ears; brass eyelids and key collar; round, glossy black glass eyes. Satin paint, soft leather. Reads as a blue puppy.
- **Key:** A brass dog-bone on a short stem in a brass collar, sticking out behind as its tail. The only bone, and the only key whose speed shows how it feels.
- **Personality and habit:** Friendly, loyal and nosy. Habit: it sniffs the child's shoes, tilts its head when the child stops, and follows anyone who comes near. When it's really happy, its tail key spins so fast it blurs.
- **Sound:** A soft, puffy 'ruff-ruff' from a little leather bellows, like an old toy dog.
- **Why it's there at first play:** Wag chased the gust like a ball, lost it in the long grass, and it's still sniffing around for it. It follows anyone who comes near, so it trots after the child at once.

### gearling.09 Hike, in the long grass

A curious little explorer on three long legs that stops at every bump, stretches up tall and peers around.

- **Body and motion:** A rounded pewter canister about 20 cm across and 22 cm tall, with a flat top, softly rounded edges and plain straight sides, standing on three long, straight, splayed legs with round brass feet, like a little stool: about 44 cm tall, and about 52 cm for a moment when it stretches up. It walks by pivoting on one leg and swinging the other two round, swaying left and right as it goes and always turning back to face forward: a wobbly, determined walk. At a bump or a rock it draws its legs in under itself to stretch up tall and peer over the grass. Its key stands up from the back of its flat top and turns one full turn per step. Perch pose: legs splayed wide, body low and still; the same in a line-up at the gate. In Plum's bun question it carries its bun on its flat top, in front of the key. Lap at the Gearling wheel: a quick three-legged walk. Rigid parts: body, three legs (remade in Blender as clean cylinders, hinged at the top), key, two eyelids.
- **Materials and colors:** Soft silver-grey pewter, gently hammered, with no bands or hoops so it never looks like a barrel; three pale birch legs with brass feet; brass eyelids and key collar; round, glossy black glass eyes. Satin metal, pale wood. Reads as a silver tin on pale legs.
- **Key:** A brass key with a three-loop clover bow, one loop for each leg, on a short shank in a brass collar on top of its canister. The only clover, and the only key that makes one full turn per step.
- **Personality and habit:** Curious, brave and a bit of a know-it-all about which way to go. Habit: at every bump or rock it stops, stretches up tall on its legs, looks left and right with its eyelids wide open, then sets off a slightly different way.
- **Sound:** A creaky, curious 'creeeak... huh?' like a stiff wooden hinge, and a soft 'tump' as each foot lands.
- **Why it's there at first play:** Hike had always wanted to see what was in the long grass, and the gust gave it the push. It's been stretching up and peering over the grass ever since, and its long legs keep it in sight. It follows the child because it thinks the child is off exploring too.

### gearling.10 Tock, in the long grass

A lavender wooden metronome on one wheel whose pendulum ticks in time with the child's footsteps.

- **Body and motion:** A tall, tapering four-sided wooden pyramid with a flat top, about 34 cm tall and 24 cm wide at its base, balanced on one wheel about 14 cm across set into its base: about 42 cm in all. A slim brass pendulum with a small flat weight rises from its back like an upright tail, a little higher than its top, and ticks side to side as it rolls to keep it balanced. It leans forward to roll and back to stop; when it parks, the pendulum swings down behind it to rest on the ground like a kickstand. Its key, on its right side, turns smoothly in time with the pendulum, speeding up in the middle of each swing and slowing at each end, so key and pendulum keep the same beat. Perch pose: pendulum down as a kickstand, upright and still; the same in a line-up at the gate. In Plum's bun question it carries its bun on its flat top. Lap at the Gearling wheel: a smooth, swaying roll. Rigid parts: body (leans), wheel, pendulum (remade in Blender; swings side to side and folds down), key, two eyelids.
- **Materials and colors:** Soft lavender paint on wood, worn pale at the edges, with slim brass trim on its corners; a brass pendulum; a dark walnut wheel with a brass rim; a dark walnut key; brass eyelids and key collar; round, glossy black glass eyes. A plain front with no scale or marks. Matte paint, kept pale and cool, well away from the Miscount's dark plum. Reads as a lavender pyramid.
- **Key:** A curled scroll like the top of a violin, carved in dark walnut, on a brass shank in a collar on its right side. The only spiral key, and the only one on a side.
- **Personality and habit:** Cheerful and musical: a little drum major who keeps the beat. Habit: its pendulum ticks in time with the child's footsteps, faster when they run and still when they stop. Whenever the counting chimes ring and it isn't busy running a lap, it stops still and listens.
- **Sound:** A crisp wooden 'tik-tok', then a happy hollow 'tonk', like a wood block.
- **Why it's there at first play:** The long grass swished and hissed in the wind with such a good beat that Tock rolled in to keep time, and it's still out there ticking along to the gusts. Its upright pendulum shows above the grass. When the child comes near, it falls in behind them, ticking in step.

## The designers' choices

In the final designer's words:

- I built on Set 1, the set both judges scored highest, and kept six of its Gearlings: Cubby, Boing, Dandy, Nugget, Zoom and Tock.
- I brought in the four best ideas from the other two sets. From Set 2: Yawn, the sleepy kettle in a nightcap; Wag, the tin puppy whose key is its tail; and Hike, the explorer on three long legs. From Set 3: Champ, the rocking pony.
- I dropped Lofty and Swirl because their chirps were whistles. A child could mix those up with Rafi's whistle toots, and the toots get counted.
- I dropped Inchy because, half-hidden in grass, its two ends could look like two Gearlings. Hike now does Inchy's best trick: stretching up to peek over the grass.
- I dropped Moss, the tortoise, because Yawn and Champ are funnier for six-year-olds.
- For the second roof Gearling I chose Dandy over Set 2's Cozy. Cozy's hands looked too much like hooks, and hands would bring in the user's words about hands and fingers. None of the ten has arms or hands.
- Dandy now waits on the roof until the child climbs up, so the climb still matters. It's so busy watching clouds that it only notices the child once they come close. (The designer had the child sit beside it; the lead dropped that, because the contract's way to bring a Gearling along is walking near it.)
- Every Gearling has the same friendly face: round, glossy black eyes like a teddy bear's under brass eyelids, and a small smile. Every key turns in a brass collar. That's how a child knows at a glance it's a Gearling.
- All ten are about the same size, 40 to 46 cm as drawn, and the game scales them together to knee height.
- Each has its own color: green Cubby, copper Yawn, brown Champ, red Boing, yellow Dandy, pink Nugget, white Zoom, blue Wag, silver Hike and lavender Tock.
- I made Boing red and Champ brown so there's only one green. I moved Tock from heather purple to a pale lavender, well away from the villain's plum. Paint and metal look worn and real, not like plastic toys.
- Each has its own key, and the keys turn ten different ways. Hike's crank became a real wind-up key with a three-loop clover bow, one loop per leg. Yawn got a crescent moon because it's the sleepy one.
- There are ten different chirps, and none is a bell, chime, whistle or toot. I changed Wag's clicky bark to a soft 'ruff' so it doesn't sound like Cubby's ratchet.
- Every funny habit happens only between counts. On a perch or lined up at the gate, each one holds still: Boing squashes down and holds its breath, Yawn doesn't snore, Tock props itself on its pendulum, Dandy half-closes its canopy and Zoom folds its sail.
- Nothing can hide inside a Gearling. Yawn's lid is fixed under its nightcap and its spout is closed, and none has a door, pouch or opening.
- Champ keeps the funniest joke: it rocked hard to chase the others, never moved, and thinks it chased the wind away. There's no talk of being fastest, because speed never matters in this game.
- Each Gearling has a spot to carry one of Plum's buns, such as a flat top, a deck or a dip on its head, because Plum's question says each Gearling took one.
- The image prompts show each Gearling alone in a plain standing pose, with no shadows, small gaps where parts meet, and no names, so Tripo can turn them into clean models.
- The ten move in five kinds of ways (wheels, legs, rocking, a spring hop, and shuffle-and-float), so the movement code can be shared.
- Rafi's names for them are Cubby, Yawn, Champ, Boing, Dandy, Nugget, Zoom, Wag, Hike and Tock. They're short and easy to say, each starts with a different sound, and none sounds like Tassel, a townsperson, a number or the retired name.
- Set 1: Cubby, Boing, Dandy, Nugget, Zoom and Tock. Set 2: Yawn, Wag and Hike. Set 3: Champ. Grafted in: Set 2 Boing's copycat habit, Set 2 Zoom's joke about forgetting to lower its sail, Set 1 Inchy's peek over the grass (now Hike's stretch), and Set 1's shared face on all ten.
