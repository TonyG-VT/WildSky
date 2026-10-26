# Learning director's section

Written on 2026-10-26 by a Claude agent (Opus 5.5, max) while the plan was being made, and saved here as a record. History only: where it differs from `docs/plan.md` (approved 2026-10-26) or the slice contract, those win.

---

summary:
The learning map turns all 41 IXL topic groups into 40 skill nodes on a prerequisite graph. Common Core Grade 1 is the backbone, Texas and Florida tags are stored as data that can be switched, and every node is marked core or enrichment and assigned an interaction system and a home region plus at least two transfer contexts. IXL is used only as an internal checklist coded by letter (A-OO). Its wording, questions and brand never reach the game, and a CI check enforces that. The vertical slice teaches nine exact skills through seven missions in Highwind Haven and Meadowwake. The missions are built so the same objects carry harder and harder ideas: the Crooked Windmill's hub and braces, the Gearling roost and the market balance. Every task comes from a seeded generator and is graded by a deterministic checker that names the misconception behind an error, so Tassel responds to the cause rather than just the wrong answer. Mastery uses the blueprint's six stages with exact rules. Credit is weighted by how much help the child needed. Independent needs three unassisted correct answers in a row across contexts, Secure adds spaced checks, and Transferred needs success on tasks the child has never practiced. Story never waits on mastery, and response speed is never stored or scored. Adaptivity keeps an Elo-style skill estimate, adjusted for uncertainty, and aims for 70-85% predicted success. It includes spaced review, a rule for when a child is stuck, and a switch to a fixed order so we can test whether adaptivity actually helps. Tassel teaches through a six-level, voice-first hint ladder with strict rules for staying quiet and never giving the answer. It is built on structured 'teaching intents', so it works with authored lines and also with a checked live-AI wording layer if the owner approves one. Correctness is checked by property tests, golden test sets, checks that the counts shown on screen are right, model checking of every quest state, and scripted bot learners with seeded misconceptions, plus reviews by other AI agents and a human first-grade educator. Until Nerdy's privacy team signs off, only adults and bots play and learning data stays on the device. After sign-off, child testing runs in three stages: usability, then checking in-game estimates against an independent test, then a pilot with delayed and transfer tests.

decisions:
- topic=IXL's role || choice=All 41 IXL groups (A-OO) stay in scope as an internal checklist coded by letter only. Every skill name, item, line and visual is our own. CI fails if 'IXL' or any IXL skill title appears in a build, a voice script or shipped data. || why=Starter prompt B10.6 says to ask before reusing IXL's wording, questions or brand. Blueprint §7 says to use it as 'a broad inventory, not a rigid list of exercises'. || basis=owner-said
- topic=Standards backbone || choice=Common Core Grade 1 plus Kindergarten bridges is the backbone. Every node also carries Texas (TEKS) and Florida (B.E.S.T.) codes as data, and a 'standards profile' config flips core and enrichment flags without touching content. || why=Blueprint §7 asks for a prerequisite graph 'informed by standards' and for core to be kept apart from enrichment. Common Core covers most of the inventory. Which state profile counts as primary is asked separately. || basis=technical-call
- topic=Prerequisite graph || choice=40 nodes in 11 strands, with prerequisite edges stored in learning/graph/skills.v1.json and schema-validated. Edges set challenge depth, representation and tool capability, never physical access to regions. || why=Blueprint §5: 'prerequisites govern challenge depth and tool capability rather than arbitrary invisible walls'. Blueprint §7 asks for a validated graph. || basis=owner-said
- topic=Core vs enrichment || choice=Core nodes are mastery-tracked and carried by the main restoration lines. Enrichment covers money, financial literacy, calendar, patterns, Venn diagrams, rulers, skip counting by 2s and 5s, ordinals, number words, thirds, faces/edges/vertices and 2-digit regrouping. These are optional discoveries, side restorations and tool upgrades. They are logged as evidence but never gate anything and are never reported as gaps. || why=Blueprint §7 asks to 'Distinguish core grade-level learning from enrichment and optional exploration'. Blueprint §5 already labels Brass Harbor's money 'enrichment'. || basis=owner-said
- topic=Regional carriers || choice=Each region's main line carries core content: Brass Harbor carries place value and cargo logistics, with money in optional market play. Pattern Peaks carries sorting and data, with patterns optional. Every core node has a home region and at least 2 other contexts using different systems or regions. || why=Keeps production on core Grade 1 while all enrichment stays in. Blueprint §23 calls for 'concepts across distinct contexts'. || basis=creative-call
- topic=Vertical-slice skills || choice=Nine mastery-tracked skills: S1 counting and cardinality to 20; S2 counting on and back on a path within 20; S3 comparing within 10; S4 joining within 10, including change-unknown; S5 separating within 10, including subtraction as an unknown addend; S6 partners of numbers up to 10 and of 10; S7 the equal sign within 10; S8 teen numbers as a ten and ones; S9 contextual problems in the Grade 1 mastery cells. Exposure only: start-unknown, compare problems with misleading wording, make-ten for 8+n and 9+n, three addends. || why=Blueprint §20 lists 'counting/comparing, addition within 10, subtraction within 10, introductory number relationships, simple contextual problems and early place-value representations'. The cut follows the OA Progression's Grade 1 mastery cells. || basis=owner-said
- topic=Exposure-only problem types || choice=Start-unknown and misleading-wording compare problems appear only with scaffolds, give evidence but never count toward stages, and never block anything. || why=The OA Progression says Grade 1 works with them but need not master them until Grade 2. Gating on them would stall children. || basis=technical-call
- topic=Gearling Roundup || choice=Gearlings roost in a 2x5 Roost Frame (ten-frame structure). Children count herds, call exactly n home, count on from a shuttered group, and lead herds along a trail of numbered stepping stones from 0 to 20. Answers are set on a speaking brass gate dial, not a button grid. || why=Blueprint §20 names 'guide runaway Gearlings home by counting'. The details are ours and build in linear number paths and 5/10 structure. || basis=creative-call
- topic=Crooked Windmill as a multi-level object || choice=The same hub, braces and crates carry five levels: W1 adding to (4 installed + 3); W2 change-unknown (the hub needs 9 and 6 are in, so fetch the rest); W3 every way to fill a 10-socket hub with two colors of brace, each way adding a chime to the windmill's song; W4 counterweights (5+3 = 6+?); W5 teens (the crane lifts only full crates of ten, so 14 is 1 crate and 4 loose). || why=Blueprint §8 and §20 name the mission and ask that 'the same objects can express progressively harder ideas'. || basis=creative-call
- topic=Other slice missions || choice=Pairing Tray at Bea's market (compare by matching), unlocking Balance Sight: tethers that pair objects one to one and later fade to numerals. Skydock Balloon (subtraction: unload crates until it floats). Weighbridge across the Meadowwake stream (equality). Power Link (the restored windmill's 10 pulses split among Highwind's oven, bell tower and lamps, so the town lights up). Optional Singing Bridge (repeating patterns, enrichment). || why=Blueprint §10 names Balance Sight and Power Link and §8 the Singing Bridge. Directive §10 asks for 'A distant settlement begins to glow as its power returns'. || basis=creative-call
- topic=Thread Echo || choice=Tassel, being a piece of the loom, can replay a translucent 'echo' of recent events. It shows the hidden starting state in start-unknown problems and replays a child's own count with a number floating over each tap, so the child can spot a double count themselves. || why=Start-unknown problems and self-checking are hard to make physical (curriculum report §F). This makes them part of the world. || basis=creative-call
- topic=The world is the answer key || choice=Contextual problems come from NPC routines about the real world state, for example how many Gearlings are still in the barn. The child can always check by going there. || why=Makes word problems intrinsic and checkable rather than quiz items (blueprint §23, 'Quiz-like mathematics → intrinsic physical systems'). || basis=creative-call
- topic=Predict, then test || choice=From the Applied stage on, missions ask for a plan before the action: how many crates must come off, how many braces to fetch. The plan is the graded answer and the world tests it. At earlier stages children may simply act. || why=Matches the blueprint's own loop, 'PLAN → ACT → TEST' (§6). It makes assessment part of play without a question screen. || basis=creative-call
- topic=Earned shortcuts || choice=Tools unlock through story, and finishing with help counts. Tool upgrades unlock at the Independent stage. For example, Balance Sight shows numerals instead of tethers, a full Roost Frame reads as 'ten' without recounting, and the Windfinder shows how many stones remain as knots you can count. Upgrades are never needed to make progress. || why=Blueprint §10: 'Knowledge must feel like increased agency.' Shortcuts mirror the real path from counting all, to counting on, to working facts out. || basis=creative-call
- topic=Help-Tassel moments || choice=At most once per mission, Tassel makes a typical mistake (counts a Gearling twice, puts the sum on the wrong side) for the child to catch. A catch counts as strong evidence of understanding. || why=Children try harder to learn for a character they teach (the protégé effect, Chase et al. 2009), and spotting an error shows deep understanding. || basis=creative-call
- topic=Representation ladder || choice=R0 loose 3D objects, R1 structured objects (racks, crates, paired rows), R2 pictorial overlays (dots, tick marks, path labels, tethers), R3 symbols (numerals and an equation plate tied to the model). Each mission ends with a brass-plate 'seal' linking the solved model to its number sentence. || why=Concreteness fading supports transfer (Fyfe et al.). DragonBox players' in-game success did not transfer to paper. || basis=technical-call
- topic=Math-critical geometry || choice=Gearlings at count stations, braces, crates, sockets, weights and pulses are placed procedurally with exact counts. Nothing auto-snaps or auto-aligns in a way that would hide the error being assessed. Tripo art only skins them. || why=Accurate physical representations are a blueprint §18 test requirement, and auto-correction hides misconceptions. || basis=technical-call
- topic=Mastery stage rules || choice=Stage names come from the blueprint. Rules: Encountered = first evidence. Supported = 2 completions with any help. Applied = moving average of credit (weight 0.3 on the newest) at least 0.5 over at least 4 items. Independent = 3 unassisted first-try correct in a row across at least 2 templates or contexts, at least 1 of them at R2 or R3. Secure = Independent plus unassisted correct spaced checks at 1 day or more and 6 days or more later, one of them at R3. Transferred = unassisted correct on 2 held-out transfer items, one a new context and one in plain symbols. || why=Blueprint §9 sets the stages. 3 in a row predicts the next answer at least 80% of the time (Kelly et al. 2015), and spacing helps 5-7-year-olds generalize. || basis=technical-call
- topic=Assistance credit || choice=1.0 unassisted first try; 0.8 corrected by the child without a hint; 0.6 after L1; 0.4 after L2; 0.2 after L3; 0 after L4 or L5, which still finish the story. || why=Blueprint §9 asks us to track assistance and independence. Credit falls with help so stage evidence reflects what the child can do alone. || basis=technical-call
- topic=Speed || choice=Response latency is not stored in any schema. Speed never adds or removes credit and never sets difficulty. A test proves that identical answers with different timing give identical learner states. || why=Blueprint §15 says 'no mandatory timed math', and the lead's brief says speed never counts toward mastery. Leaving the field out makes misuse impossible. || basis=owner-said
- topic=Optional timing || choice=No timer, countdown or speed mode anywhere from M2 to M4. Fluency within 10 is built through untimed retrieval: shuttered groups invite counting on, and earned shortcuts reward knowing a fact. Any optional timing idea is revisited only after M4 data, and only as opt-in, private, against the child's own best and never scored. || why=Math anxiety already appears in grades 1-2. The blueprint forbids mandatory timing but does not require an optional mode. || basis=creative-call
- topic=Story vs mastery || choice=No story gate needs a stage above Encountered. L5 'together' always finishes a mission. The quest runtime and the learner model share no state except the item request. || why=Blueprint §9: 'A child may complete a mission with assistance and continue exploring while later tasks check independent understanding.' || basis=owner-said
- topic=Adaptivity || choice=Elo-style estimate per skill: P = 1/(1+e^-(θ-d)), θ += U(n)(R-P), d -= U(m)(R-P), U(n) = 1/(1+0.05n). New items aim for 0.70-0.85 predicted success and review items 0.85-0.95. Each session is about 60% current focus, 25% spaced review and 15% mixed practice (only skills at Applied or above). Stuck rule: 6 items in a row at credit 0.2 or less, or 3 in a row needing L4 or higher. A fixed-order switch allows A/B testing. || why=Elo works with little data (Pelánek 2016). Higher success rates gave more practice and gains. Adaptivity did not beat a fixed order in Physics Playground, so we test it. || basis=technical-call
- topic=Hint ladder and quiet rules || choice=L0 world feedback, L1 notice, L2 strategy question, L3 scaffold overlay, L4 Tassel works a parallel problem with different numbers, L5 together with the child doing every action. Tassel never speaks while the child is moving or placing things, says at most 1 unprompted line per 30 s, waits 8 s after a new problem before any cue, only offers help when the child is idle, and never says the answer before the child produces it. || why=Blueprint §4.3: Tassel 'must not simply reveal answers or constantly interrupt.' Help that adjusts to each attempt is the hallmark of good tutoring for young children. || basis=owner-said
- topic=Teaching intents (live-AI ready) || choice=The pedagogy engine sends structured intents (level, skill, error code, allowed numbers, forbidden numbers). Authored voiced lines play them. A live-AI layer may reword them only if the owner approves, only on a server holding the keys, and through a validator that rejects forbidden or invented numbers and falls back to the authored line. Child playtests use authored lines until the owner decides. || why=Blueprint §14: 'AI must not invent math facts, quest requirements or mastery judgments.' Starter prompt B10.5 is still open with the lead, so the design must work either way. || basis=needs-owner
- topic=Voice-first and swappable audio || choice=Every instruction is spoken, at most 12 words and one idea, with an icon, optional captions and tap-Tassel replay. Numerals always come with a quantity and the spoken word. Lines are referenced by ID through an audio manifest, so the voice source can change without rework. Reading-dependent nodes (number words) are flagged as literacy and never used as math evidence. || why=Blueprint §15 asks for 'read-to-me narration' and to 'Distinguish reading difficulty from mathematical assessment'. The ElevenLabs terms question is still open. || basis=owner-said
- topic=Parent/educator view || choice=On the device, behind an adult gate, it shows factual evidence statements, for example 'built 14 as 1 ten and 4 ones without help on 2 different days'. Stage labels are marked as in-game estimates until M4 Stage 2 validates them. It never shows speed, percent correct or comparisons with other children. || why=Blueprint §18 lists parent/educator reporting. Showing unchecked estimates could mislead parents. || basis=technical-call
- topic=Children's data || choice=Now: learning data stays on the device and child builds make no network calls. After Nerdy privacy sign-off: only non-identifying learning events, with parent or school agreement first and the ability to view and delete, sent to their own locked-down analytics project and never the company's Production PostHog. || why=Owner: 'Learning data, after sign-off'. || basis=owner-said
- topic=Learning core is engine-agnostic || choice=Generators, checkers, learner model and pedagogy engine live in a pure TypeScript package (learning-core) with JSON golden test vectors. Each engine connects through one LearningBridge API. If Unity wins, it uses a jslib bridge or a C# port that must pass the same vectors. || why=Blueprint §16: 'Separate educational content from renderer and quest code'. M1 compares engines with the same learning station. || basis=technical-call
- topic=Reward feedback || choice=The rewards for learning are world restoration (machines wake, the town lights up, NPCs remember) and Tassel naming the strategy the child used. No points, currencies or streaks are tied to math performance. || why=Expected tangible rewards undermine children's motivation (Deci et al. 1999) and praising process raises persistence. Blueprint §6 makes the world's response the payoff. || basis=creative-call
- topic=In-world money denominations || choice=Brass Harbor coins have values of 1, 5, 10, 25 and 100, and their size does not follow their value. Plain coin drawings appear in transfer checks. || why=Enrichment group HH covers US coin values, and 'coin size = value' is a known misconception that matching sizes to values would hide. || basis=creative-call
- topic=Independent review roles || choice=Codex reviews math correctness and generator code. Kimi critiques the misconception catalog. Grok plays a child-view and quiz-likeness critic. Gemini reviews only, and nothing it writes ships. Claude synthesizes. Each reviewer must report at least 3 issues or justify finding none, and disagreements are settled by prototype tests. || why=Directive §9: 'Do not reward agreement.' Verified Gemini API terms mean nothing Gemini makes ships without Nerdy legal. || basis=technical-call

design:
# Learning Director: how children learn first-grade math in Aetherwild, and how we prove it

The core idea: every math act changes the world, and every change in the world can be checked by a deterministic rule. The child plans, acts and tests (blueprint §6). The checker judges the plan, and Tassel responds to the reasoning behind it.

## A. Learning map

**Rules.** IXL appears only as letter codes in an internal coverage matrix (`learning/graph/coverage.json`). Its wording, questions and brand never ship (CI greps builds, voice scripts and data for 'IXL' and IXL skill titles). The backbone is Common Core Grade 1 with Kindergarten bridges, and Texas and Florida codes are stored as tags. **C** means core: mastery-tracked and carried by main restoration lines. **E** means enrichment: optional discoveries, side restorations and tool upgrades, which give evidence but never gate anything. Every core node has a home region and at least 2 transfer contexts in other systems or regions. Edges control depth and tool capability, never physical access (§5).

Systems: CP Count & Place, CB Compare & Balance, CO Combine, SE Separate, CD Compose & Decompose, BU Bundle & Unbundle, NL Number-Line Movement, PR Power Routing, ME Measure, SC Schedule, EX Exchange, OR Observe & Record, PP Pattern & Predict, SF Shape Forge, PA Partition. Regions: Hav (Highwind Haven), Mea (Meadowwake), Gea (Geargrove), Ten (Tenwind Foundry), Har (Brass Harbor), Sur (Surveyor's Reach), Pea (Pattern Peaks), Pri (Prism Gardens).

| Node | Skill (our words) | Standards | C/E | IXL | Systems | Home → transfer |
|---|---|---|---|---|---|---|
| N1 CARD | one-to-one counting, cardinality, make a set, to 20 | K.CC.4-5, 1.NBT.1 | C | A,E | CP | Mea → Hav, Gea |
| N2 SEQ | count forward/back from any number, to 20 then 120 | 1.NBT.1 (TX 1.5A, FL NSO.1.1) | C | A,B | NL, CP | Mea → Har, Ten |
| N3 STRUCT | see 5- and 10-groups without counting all | K.OA.3-5 bridge (TX 1.2A) | C | A | CP, BU | Mea → Ten |
| N4 NUM | hear, read and build numerals to 120 | 1.NBT.1 | C | B | CP, BU | Mea → Har |
| N5 WORDS | number words and digits (literacy-flagged) | 2.NBT.3 (FL core) | E | B | OR | Har |
| N6 ORD | ordinal positions first-tenth | none in G1 | E | A | NL, SC | Hav → Mea |
| N7 SKIP | by 10s (C); by 2s and 5s (E) | K.CC.1; 2.NBT.2, 2.OA.3 (TX/FL core) | C/E | C | PP, BU | Ten → Pea, Har |
| C1 CMP10 | compare ≤10: match → count → how many more/fewer; = < > | K.CC.6-7, 1.OA.1 | C | D | CB | Hav → Mea |
| C2 CMP100 | compare 2-digit numbers by tens first; ordering 3+ numbers and plotting (E) | 1.NBT.3 | C/E | BB | CB, BU | Har → Sur |
| O1 JOIN10 | add to and put together, result unknown, ≤10 | K.OA.1-2, 1.OA.1 | C | E,H | CO | Mea → Hav, Gea |
| O2 SEP10 | take from and take apart, result unknown, ≤10 | 1.OA.1 | C | I,L | SE | Hav → Mea, Gea |
| O3 PARTS | partners of n ≤10, and of 10 | K.OA.3-4 → 1.OA.6 | C | F,G | CD | Mea → Gea, Ten |
| O4 CNTON | count on to add; count back or up to subtract | 1.OA.5 | C | F,J | NL, CO | Mea → Gea |
| O5 PROPS | any order, ±0, subtraction as unknown addend, fact families | 1.OA.3-4 | C | F,I,J,M | CD, CB | Mea → Gea |
| O6 CHANGE | change-unknown and addend-unknown, ≤10 | 1.OA.1, 1.OA.8 | C | H,L,O | CO, SE | Mea → Hav |
| O7 CMPWP | compare situations ≤10, consistent wording (misleading wording = exposure) | 1.OA.1 | C | N,O | CB | Hav → Mea |
| O8 FLU10 | ±10 without counting all (accuracy and strategy, never speed) | 1.OA.6 | C | G,K,M | all, PR | every region |
| O9 EQUAL | '=' means 'same as'; true/false; unknown anywhere, ≤4 terms | 1.OA.7-8 | C | Y,Z | CB | Mea → Ten |
| T1 TEEN | 11-19 as one ten and some ones | K.NBT.1, 1.NBT.2b | C | AA | BU | Mea → Ten, Har |
| T2 MAKE10 | make ten to add; use ten to subtract | 1.OA.6 | C | P,S | CD, PR | Ten → Gea |
| T3 DERIVE | doubles, near doubles, related facts | 1.OA.6 | C | P,S | CO, PP | Gea → Ten |
| T4 CALC20 | ±20 with strategies; three addends | 1.OA.2, 1.OA.6 | C | Q,T,V | PR | Ten → Gea |
| T5 WP20 | all G1 situation cells ≤20 (start-unknown = exposure) | 1.OA.1-2 | C | R,U,W,X | all | Gea, Ten → all |
| P1 PV | tens and ones to 120; decades; 1 ten = 10 ones (expanded form E) | 1.NBT.2 | C | AA | BU | Har → Ten |
| P2 TENS | 10 more/less without counting; ± multiples of 10 | 1.NBT.5-6 | C | CC | NL, BU | Ten → Har |
| P3 ADD100 | 2-digit + 1-digit and + tens (C); 2-digit + 2-digit with regrouping, 2-digit word problems (E) | 1.NBT.4; 2.NBT.5 | C/E | DD | PR, BU | Har → Ten |
| M1 ATTR | direct comparison of length, height, width, weight, capacity | K.MD.1-2, 1.MD.1 | C | EE | ME, CB | Sur → Mea |
| M2 ORDER | order 3 by length; indirect comparison | 1.MD.1 | C | EE | ME | Sur → Hav |
| M3 UNITS | identical units, no gaps or overlaps | 1.MD.2 | C | EE | ME | Sur → Pri |
| M4 RULER | inch/cm rulers, unit word problems | 2.MD.1, 2.MD.5 (FL core) | E | EE | ME | Sur |
| TI1 TIME | hours and half hours, analog and digital (a.m./p.m. and 5-minute times E) | 1.MD.3 | C/E | FF | SC | Sur → Hav |
| TI2 CAL | days, months, seasons | none (NGSS 1-ESS1-2) | E | GG | SC | Hav → Pea |
| D1 SORT | sort into ≤3 categories | K.MD.3 | C | II | OR | Pea → Mea |
| D2 DATA | tallies, picture and bar graphs, tables ≤3 categories (4 categories E) | 1.MD.4 | C/E | II | OR | Pea → Hav |
| D3 VENN | two-circle sorting | none | E | MM | OR | Pea → Pri |
| PA1 PATTERN | repeating and growing patterns | 3.OA.9 | E | JJ | PP | Pea → Mea |
| G1 SHAPE2D | defining vs non-defining attributes; sides, corners | 1.G.1 | C | KK | SF | Pri → Hav |
| G2 COMP2D | compose 2D shapes | 1.G.2 | C | KK | SF | Pri → Sur |
| G3 SHAPE3D | identify and compose solids (faces/edges/vertices E) | 1.G.2 (2.G.1) | C/E | LL | SF | Pri → Hav |
| G4 SHARES | halves, fourths; more shares = smaller shares (thirds E) | 1.G.3 | C/E | NN | PA | Pri → Hav |
| MO1 MONEY | coin values, count, exchange, enough?, compare | 2.MD.8 (TX/FL core) | E | HH | EX | Har |
| MO2 FINLIT | earning, saving, spending, giving | none (TX 1.9) | E | OO | EX | Har → Hav |

All 41 letters are covered, and a test enforces it. **Edges:** CARD→CNTON, CMP10, JOIN10, SEP10, UNITS, DATA. SEQ→CNTON, NUM, SKIP, TENS, ORD, CAL. STRUCT→PARTS, FLU10, MAKE10, TEEN. PARTS→MAKE10, FLU10, PROPS, CHANGE. JOIN10 and SEP10→CNTON, CHANGE, EQUAL, CMPWP. CMP10→CMPWP, CMP100, DATA. CNTON→MAKE10, CALC20, ADD100. PROPS→EQUAL, CALC20. EQUAL→WP20. TEEN→MAKE10, PV. MAKE10 and DERIVE→CALC20→WP20, ADD100. PV→CMP100, TENS, ADD100, MONEY. TENS→ADD100. SORT→DATA, VENN, SHAPE2D. SHAPE2D→COMP2D→SHAPE3D, SHARES. SHARES→TIME (a half hour is a half turn). ATTR→ORDER→UNITS→RULER. SKIP→MONEY, DATA. PATTERN→SKIP. Soft analogy links that never gate: COMP2D~PV, UNITS~SHARES.

## B. Vertical-slice curriculum (Highwind Haven + Meadowwake)

| Slice skill | Nodes | Range | Taught in |
|---|---|---|---|
| S1 count, cardinality, make a set | N1, N3, N4 | 1-20 | Gearling Roundup |
| S2 count on/back on a path | N2, O4 | 0-20 | Roundup trail, Windmill W1 |
| S3 compare | C1, O7 | ≤10 | Pairing Tray, Weighbridge |
| S4 join, incl. change-unknown | O1, O6 | ≤10 | Windmill W1-W2 |
| S5 separate, incl. unknown addend | O2, O5, O6 | ≤10 | Skydock Balloon |
| S6 partners of n and of 10 | O3 | ≤10 | Windmill W3, Power Link |
| S7 equal sign | O9 | ≤10 | Weighbridge, Windmill W4 |
| S8 teens as ten and ones | T1 | 11-19 | Windmill W5 |
| S9 contextual problems | O6, O7 | ≤10 | NPC routines plus Thread Echo |

**Missions (creative calls).**
1. **Gearling Roundup** (Mea; CP, NL). Count a scattered herd. Early levels use touch-and-move into the 2x5 Roost Frame. Later levels use sleeping Gearlings that can't be moved, so double counts can happen and be seen. Then call exactly *n* home, count on from a shuttered roost marked '5', and lead the herd *k* stones along a numbered trail. Grassworks influence trails show the path. Answers go on a brass gate dial that speaks each number.
2. **Crooked Windmill** (Mea; CO, CD, BU). W1: 4 braces in, 3 in the grass, how many in all? W2: the hub needs 9 and 6 are in; predict, then fetch from the brace rack. Extras don't fit and missing ones make the rotor wobble. W3: every way to fill the 10-socket hub with blue and gold braces, each new way adding a chord to the windmill's song. W4: counterweights 5+3 = 6+?. W5: the crane lifts only full crates of ten, so the great sails' 14 braces are 1 crate and 4 loose, with 'forty' (4 crates) as a contrast.
3. **Pairing Tray** (Hav market, Bea; CB). Pair cups with saucers and ask 'How many cups won't get a saucer?'. This unlocks **Balance Sight**: tethers pair any two groups in the world, and become numerals once the child reaches Independent.
4. **Skydock Balloon** (Hav docks; SE). The balloon lifts at most 7 crates and 10 are loaded. The child predicts how many must come off, then unloads. The balloon sinks or floats as the check.
5. **Weighbridge** (Mea stream; CB). The bridge lowers level only when both pans are equal, with forms like *a+b = c+?*, *? = a+b* and true/false. It reuses the windmill's weights.
6. **Power Link** (Hav; PR intro). The restored windmill sends 10 visible pulses, and the child sets valves to split them among the oven, bell tower and lamps. The town lights up when every need is met exactly.
7. **NPC routines plus Thread Echo**. Tessa's and Mara's questions are about the real world state, which the child can walk over and check. Tassel's echo replays hidden starting states (start-unknown exposure) and the child's own counts.

Optional: the Singing Bridge, with repeating patterns (enrichment).

**Same objects, harder ideas:** the hub and braces go from counting 7, to 4+3, to 6+?=9, to every way to make 10, to 14 = a crate and 4. The balance goes from more/fewer, to how many more, to 5+3 = 6+?. The herd goes from counting, to making a set, to counting on, to comparing two herds, to a full roost of ten plus extras.

**Representations:** R0 loose objects, R1 structured (racks, crates, paired rows), R2 overlays (dots, ticks, path labels, tethers), R3 symbols (dial numerals, an equation plate tied to the model, whose terms light up with their objects). Stage picks the level: Encountered and Supported use R0-R1, Applied R1-R2, Independent R2-R3, and Secure and Transferred checks use R3 or a new context. Each mission ends with a brass-plate **seal**: the plate shows the child's own solution as a number sentence for them to complete. Seals link representations at evidence weight 0.5 and are not assessment.

**Generators** (seeded, in `learning-core/gen/`):

| Generator | Parameters | Constraints |
|---|---|---|
| gen.count | n 1-20; layout scatter, line or rack; task count, make-n or count-on-from-hidden k; 0-3 distractor objects | objects static while counting; all visible from the station camera; ≥0.6 m apart |
| gen.path | start 0-15; hop 1-5; forward or back; labels on every stone, every 5th, or none | stays inside 0-20 |
| gen.situation | Table 1 cell (10 mastery cells plus flagged exposure cells); total ≤10; language variant; context skin | parts ≥1 (zero only after O5); answer ≠ a given number unless the cell requires it |
| gen.parts | whole 2-10; find one or find all; two colors | socket count = whole |
| gen.equal | form (a+b=c+?, ?=a+b, true/false, a+b=b+a); values ≤10; ≤4 terms | operational distractors (a+b, a+b+c) always generated |
| gen.teen | n 11-19; build, read or hear-and-build; contrast pair | crates only take exactly 10 |
| gen.power | source 5-10 pulses; 2-3 consumers | needs add up exactly to the source |

**Checkers and misconceptions.** Each checker is a pure function `(itemSpec, finalWorldState, actionLog) → {correct, errorCode, strategy}`. Tassel's first response is listed; the ladder escalates from there.

| Code | Detected when | Tassel |
|---|---|---|
| CNT-SKIP | count = n-1 and an object was never touched | the untouched Gearling wiggles: 'Did everyone get a turn?' |
| CNT-DOUBLE | the same object counted twice | Echo replays the count: 'That one got two numbers.' |
| CNT-CARD | recounts instead of setting the dial for 'how many?' | 'The last number we say tells how many.' |
| CNT-OVER | make-n: placed more than n | 'We needed seven. Let's check together.' |
| CNTON-START | count-on answer = a+b-1 | 'Start after six. Seven, eight, nine.' |
| CMP-LOOK | picks the more spread-out group as 'more' | tethers pair them: 'Who has extras?' |
| CMP-DIFF | answers 'how many more' with the larger number or the sum | 'How many cups don't get a saucer?' |
| OP-CUE | uses the operation the wording suggests rather than the one the situation needs | 'Do we need more braces, or fewer?' |
| OP-GIVEN | answers with a number already given | 'That's how many we had. Then what?' |
| SUB-BACK | count-back answer = a-b+1 | 'Each hop takes one away.' |
| EQ-OPER | a+b=c+? answered with a+b or a+b+c | the bridge tips: 'Equal means both sides match.' |
| EQ-ORDER | says c=a+b is false | 'Both sides make eight. Equal works both ways.' |
| PART-OFF1 | a partner of 10 off by one | ten-frame overlay on the hub |
| TEEN-REV | 'fourteen' built as 40 or 41 | 'Fourteen is one ten and four more.' |
| TEN-UNIT | counts a crate as 1 | 'A crate holds ten. Ten, eleven…' |
| SEP-TARGET | removes the target number instead of the difference | the balloon floats with three: 'We wanted seven to fly.' |

Strategy (counts all, counts on, sees groups, recalls) is logged as evidence. Counting all is never treated as an error.

## C. Evidence-centered design spec (one file per system: `learning/ecd/<system>.md`)

Template fields: purpose and fiction; competencies (nodes and weights); observables → evidence rules (correctness, strategy, credit); task variables and ranges; generator; checker signature; misconception catalog (code, detection, line per stage band, follow-up item); scaffolds L1-L5 for this system; checks on physical accuracy; accessibility (voice, color-independent cues, tap-tap for every drag, ≥64 CSS px touch targets, a child-specific minimum is UNVERIFIED); telemetry fields; validation plan; automated exit tests. A spec is approved by an independent review before any content is built.

Filled in for the slice:

| System | Competencies | Key observables → evidence | Task variables | Checker rule | Error codes |
|---|---|---|---|---|---|
| CP | N1, N3, N4 | tap order; recounts; dial value; touch-and-move vs counting in place | n, layout, task, distractors | dial = n, or placed = n | CNT-* |
| NL | N2, O4 | stones stepped; start counted or not | start, hop, direction, labels | end stone = start ± hop | CNTON-START, SUB-BACK |
| CB | C1, O7, O9 | pairing actions; prediction; balance state | sets, wording, equation form | correct difference or level state | CMP-*, EQ-* |
| CO | O1, O6 | prediction before fetching; braces fetched | cell, total, skin | sockets filled = need | OP-*, CNTON-START |
| SE | O2, O5, O6 | prediction; crates removed | cell, load, capacity | remaining = capacity, removed = difference | SEP-TARGET, OP-* |
| CD | O3, O5 | distinct ways found; commuted pairs | whole, mode | each way sums to the whole | PART-OFF1 |
| BU | T1, N3 | crate vs loose; numeral order | n, mode | crates×10 + loose = n | TEEN-REV, TEN-UNIT |
| PR | O3, O8 | valve settings | source, needs | every need met exactly | PART-OFF1, OP-GIVEN |

## D. Mastery model

| Stage | Rule (per skill) |
|---|---|
| Encountered | first evidence of any kind |
| Supported | 2 completions at any help level |
| Applied | moving average of credit (weight 0.3 on the newest) ≥0.5 over ≥4 items, with ≥2 items at credit ≥0.6 |
| Independent | 3 unassisted first-try correct in a row, across ≥2 templates or contexts, ≥1 at R2 or R3 |
| Secure | Independent, plus unassisted correct spaced checks ≥20 h (new session) and ≥6 days later, one at R3 |
| Transferred | unassisted correct on 2 held-out transfer items: one new context, one plain symbols |

Credit: 1.0 unassisted; 0.8 corrected by the child; 0.6 after L1; 0.4 after L2; 0.2 after L3; 0 after L4 or L5. Exposure cells and seals never count toward a stage. Demotion is invisible to the child: 2 failed spaced checks in a row drop the skill to Applied, and one failure brings the next check forward. Maintenance checks come at about 14 and 30 days (the best intervals for ages 6-7 are UNVERIFIED). Speed: no latency field exists, and a timing test proves it has no effect. **Story is separate:** quest flags and learner state share nothing but the item request, and L5 always finishes the mission.

**Choosing the next challenge:** filter to nodes whose prerequisites are at Applied or above. Pick the skill by the 60/25/15 mix. Pick the template and representation by stage, rotating contexts. Pick the numbers so the Elo-predicted success is 0.70-0.85 (0.85-0.95 for review). Starting difficulty comes from a design formula (cell + range + representation + distractors). Learned difficulties are trusted only after about 100 learners per template. If the stuck rule fires, step back to a prerequisite at R0-R1, Tassel models it, and the child is offered something to explore before coming back.

## E. Tassel's teaching behavior

| Level | Trigger | Behavior |
|---|---|---|
| L0 world | always | the world shows the math (wobble, sink, tip, a chime per count) |
| L1 notice | 1st error, or a request | flies to the object; tail points; ≤6 words |
| L2 question | 2nd error, or a request | a strategy question, no numbers that give the answer |
| L3 scaffold | 3rd error, or a request | overlay, fewer distractors, smaller steps, Thread Echo |
| L4 model | 4th error, or a request | works a parallel problem with different numbers aloud, then hands the original back |
| L5 together | 5th error, or a request | step by step; the child does every action and says the result |

Rules: requested help climbs one level per tap with ≥4 s between levels. After a success the next item starts one level lower, and after a failure one level higher. Tassel says nothing while the child is moving or placing things. It waits 8 s after a new problem, says at most 1 unprompted line per 30 s, and stays silent during free exploration unless asked. When the child is idle (20 s below Independent, 40 s at Independent or above) it only *offers* help with a tail flick, and the child chooses. Every line type has ≥3 variants and never repeats twice in a row. Praise names the process ('Counting on worked!') and never the child's traits. There are no buzzers, losses or guilt lines. Everything is voice-first: one idea per line, ≤12 words, an icon, optional captions, tap Tassel to replay. If the child replays instructions 3 or more times, that is flagged as a comprehension need, not a math error. Lines come from **teaching intents** (`{level, skill, errorCode, allowedNumbers, forbiddenNumbers}`) and are played from the authored, voiced bank. If live AI is ever approved, a server holding the keys may reword an intent, and a validator falls back to the authored line if the wording contains a forbidden or invented number, runs over 12 words, or fails safety checks.

## F. Verifying educational correctness

1. **Generator property tests** (vitest + fast-check, 10,000 seeds per configuration): an independent oracle agrees with the checker, numbers are in range, there is exactly one correct answer class unless the item is declared multi-answer, distractors never equal the answer, and each misconception distractor matches its rule.
2. **Checker golden vectors**: ≥30 hand-made cases per checker, covering every error code. Stryker mutation score ≥85%.
3. **Physical accuracy**: the engine's entity counts equal the item's numbers, sockets equal the need, the equation plate matches the model, and raycasts show 100% of counted objects visible from the station camera.
4. **Prerequisite logic**: the graph has no cycles, every node is reachable, 41/41 letters are covered, every core node has ≥2 contexts, and items use only their node's prerequisites.
5. **Hints**: no L1-L4 line contains the answer slot. Every error code has lines at 3 stage bands with audio and captions. A speech-to-text check confirms spoken numbers match the script.
6. **Quest states**: exhaustive model checking of each mission's state machine, including lost braces and reloads mid-step. Target: 0 dead ends and 0 ambiguous end states.
7. **Persistence**: random attempt sequences survive save → load unchanged, schema migrations are tested, and corrupted saves recover.
8. **Mastery evidence**: bot learners with known profiles (counts all, equal sign as 'do it', double-counter, guesser, steady learner, fast learner) play the real build through an automation API. Targets: seeded misconception detected (recall ≥0.90 within 6 items, false positives ≤0.05); stage recovered within one for ≥90% of bots; guessers reach Independent in <1% of 1,000 runs; nobody reaches Secure without spaced checks.
9. **Reviews**: an independent agent review of every ECD spec and slice mission, with play recordings. A human first-grade educator reviews at M2, at M3 content freeze and before M4.

## G. Playtesting and validation

**Now (M0-M3):** only adults and scripted bots play. Child builds make no network calls (CSP `connect-src 'self'`, and a test checks for zero outside requests). The device stores `aw-save-v1` in IndexedDB: quest and world state, settings, the learner model, and up to 2,000 attempt records (skills, template, numbers, representation, outcome, credit, highest hint, error code, day and session number). No names, voice, free text, response times or device IDs are stored. Adult test builds can export the log only by a manual adult action.

**After Nerdy privacy sign-off (proposal for the privacy team to decide):** non-identifying `attempt_v1` events carrying the same fields plus build and device tier. The server drops IP addresses, and events go to their own locked-down analytics project, never Production PostHog. A random code shown in the parent area lets a parent or school view and delete the data, if Nerdy approves. Raw-event retention is Nerdy's to set.

**Stages:**
1. **Usability:** 3 rounds of 6 children, 20-30 min, moderated, parent present, assent first. Passes if ≥5 of 6 finish the Roundup with help from Tassel only, ≥80% recognize interactable objects in a 5-second test, and Fun Toolkit ratings are recorded.
2. **Estimate validity:** about 80 children. In-game slice estimates against an individually given independent early-math measure (TEMA-3 or a comparable one; current edition UNVERIFIED). Correlation ≥0.40 is required before parents see stage labels; the target is ≥0.50.
3. **Pilot:** ≥60 children at ≥2 sites, 4-6 weeks, a pre-registered analysis. Pre-test, post-test, delayed post-test after 4 weeks, and transfer tasks on paper and with physical objects. Effects are read against Kraft's benchmarks, and engagement is never treated as proof of learning.

**Privacy pack:** data inventory; data-flow map; privacy notice draft (for parents, plus a short voiced version for children); parent consent form with a school version; child assent script; separate recording release (off by default); retention and deletion schedule; security summary; vendor list; playtest protocol and observer sheet; procedure if a child discloses harm.

## H. Learning milestones
M0 builds the graph, specs and test harness. M1 proves the learning core works unchanged in every engine. M2 makes two missions that measurably teach bots and pass review. M3 delivers the full slice curriculum and the privacy pack. M4 runs the three child stages. M5 and later extend the map region by region at the same standard. Exit criteria are in the milestones.

milestones:
- name=M0 Studio setup || goal=Set up the learning foundations as files and tests before any content is built. || who=Claude (Learning Director) writes specs. Codex builds the test harness. || deliverables=['learning/graph/skills.v1.json: 40 nodes, edges, CCSS/TX/FL tags, core or enrichment flags, IXL letter coverage', 'learning/ecd/TEMPLATE.md plus a misconception catalog v0 (≥16 slice codes)', 'learning-core TypeScript package skeleton: generator, checker, learner-model and teaching-intent interfaces', "CI: vitest + fast-check + Stryker; content lints (no 'IXL', no retired companion name, no answer leaks, line length ≤12 words)", 'Tassel pedagogy rules v1 (ladder, quiet rules, voice-first)'] || exit_criteria=['Graph passes schema validation, has no cycles and has every node reachable', '41/41 IXL letters mapped', 'CI runs on every commit and all lints show 0 violations']
- name=M1 Engine comparison || goal=Prove the learning core plugs into every engine candidate unchanged. || who=Engine lanes integrate. Claude reviews. || deliverables=['LearningBridge API (world events in; item specs, overlays and intents out)', 'Gearling count station on the Skyloom Test Island in every candidate', 'JSON golden test vectors; jslib bridge or C# port for the Unity lane'] || exit_criteria=['Identical item sequences for 20 fixed seeds in every candidate', '100% of golden vectors pass', 'Tap-tap and drag both work at the station', 'Raycasts show 100% of counted objects visible from the station camera']
- name=M2 Core-feel prototype || goal=Two missions that teach, in the chosen engine. || who=Codex implements learning-core (Claude's weekly room is low until Oct 31). Claude specs. Kimi, Grok and Gemini review. || deliverables=['Gearling Roundup (4 levels) and Crooked Windmill W1-W3 playable', 'Hint ladder L0-L5 with authored placeholder voice', 'CP, NL, CO and CD checkers; learner model; adaptivity with a fixed-order switch', 'Bot learner suite (6 personas)', 'ECD specs for CP, NL, CO and CD; review round 1; educator review 1 if provided'] || exit_criteria=['Misconception recall ≥0.90 within 6 items, false positives ≤0.05', 'Guesser bots reach Independent in <1% of 1,000 runs', '0 answer leaks; 0 quest dead ends in model checking', 'An adult new to the game finishes both missions with captions off, using only voice and icons']
- name=M3 Vertical slice || goal=Full slice curriculum S1-S9 across 8 systems, verified, plus the privacy pack. || who=Claude leads. Codex and Kimi implement. Independent agents and the educator review. || deliverables=['Missions 1-7 plus the optional Singing Bridge; symbolic seals', 'Parent/educator evidence view on the device', 'Full automated suite (F1-F8)', 'All 8 slice ECD specs approved', "Privacy pack for Nerdy's privacy team"] || exit_criteria=['Every slice skill has ≥3 templates, ≥2 contexts and ≥1 held-out transfer template', 'Every error code has lines at 3 stage bands with ≥3 variants, audio and captions', 'All suites green; mutation score ≥85%', '2 review rounds with all P0/P1 issues closed; educator sign-off, or recorded as UNVERIFIED', 'Privacy pack delivered to the owner']
- name=M4 Child playtests after Nerdy privacy sign-off, and iteration || goal=Show that children can play it, that the in-game estimates are valid, and that they learn. || who=Adults recruited by Nerdy or the owner run the sessions. Claude designs, analyzes and iterates. || deliverables=['Stage 1 usability (3x6 children)', 'Stage 2 validity study (about 80 children)', 'Stage 3 pilot (≥60 children, ≥2 sites, pre-registered)', 'A plain-language results report for the owner'] || exit_criteria=['Stage 1: ≥5 of 6 finish the Roundup with help from Tassel only; ≥80% recognize interactables', 'Stage 2: correlation ≥0.40 before parents see stage labels (target ≥0.50)', 'Stage 3: pre, post, delayed and transfer results reported with effect sizes, whatever they show']
- name=M5+ Expansion to the other regions || goal=Extend the map region by region at the slice standard. || who=Claude leads the learning specs. The AI team builds. || deliverables=['Approved ECD specs before content for every new system', "New nodes' generators, checkers and misconception catalogs", 'Transfer contexts linking back to earlier regions'] || exit_criteria=["Each region's core nodes meet the M3 bar", 'Learner-model regression suite still green', 'Scaling gate per blueprint §21: gameplay quality, independent educational evidence, device stability']

verification:
- Generator property tests: 10,000 seeds per configuration; an independent oracle agrees with every checker; numbers in range; one correct answer class; distractors never correct
- Checker golden vectors (≥30 per checker, every error code) and a Stryker mutation score ≥85%
- Scene-count tests: entity counts, sockets and equation plates match the item spec; 100% of counted objects visible from the station camera
- Graph tests: no cycles, all nodes reachable, 41/41 IXL letters, ≥2 contexts per core node, items use only prerequisite skills
- Hint lints: no answer in L1-L4; full line, audio and caption coverage; speech-to-text check that spoken numbers match the script
- Exhaustive model checking of every mission's quest states: 0 dead ends, 0 ambiguous end states
- Save/load round-trip tests on random histories, plus schema migration and corruption-recovery tests
- Timing test: identical answers with different timing give identical learner states
- Bot-learner simulation: misconception recall ≥0.90, false positives ≤0.05, guessers reach Independent <1%, stage recovered within one for ≥90%
- Build greps: no 'IXL' or IXL skill titles, no retired companion name; child builds make zero outside network requests
- Independent agent review rounds (Codex, Kimi, Grok, Gemini) on each ECD spec and mission recording; reviewers must report issues
- Human first-grade educator review at M2, M3 content freeze and before M4
- M4 Stage 2 correlation with an independent measure; M4 Stage 3 delayed and transfer tests

needs_from_owner:
- item=Send the privacy pack to Nerdy's privacy team and pass on their answer || kind=action || why=Your rule is that nothing comes from real children, playtests included, until Nerdy's privacy team approves. We can't contact them ourselves, because nothing goes on Nerdy/VT accounts. || exact_steps=1. When M3 ends we'll give you one folder: the data list, privacy notice draft, consent and assent forms, and playtest plan. 2. Email it to Nerdy's privacy team and ask them to approve or mark changes. 3. Paste their reply into this chat. || if_missing=No child playtests happen. M4 cannot start, and learning evidence stays limited to bots and adults.
- item=A first-grade educator to review the math and teaching || kind=access || why=The blueprint asks for a graph validated 'by standards, educators and learner testing'. AI reviewers can't fully replace a K-2 teacher's judgment of children's thinking and language. || exact_steps=1. Ask Nerdy's curriculum team or Varsity Tutors for a certified K-2 teacher, or tell us to plan for hiring one (that is a new paid service, so it needs your yes). 2. They do 3 reviews of about 3 hours each, at M2, M3 and before M4. We prepare the packets. 3. Tell us their name and email so we can send them. || if_missing=Agent reviews only. The plan marks teaching quality as UNVERIFIED by a human expert.
- item=Help recruiting families or schools for child playtests after sign-off || kind=action || why=M4 needs about 18 children for usability, about 80 for the validity study and 60 or more at 2 or more sites for the pilot. Only you or Nerdy can reach families and schools. || exact_steps=1. After Nerdy signs off, ask Nerdy who can invite families or partner schools. 2. Give them our one-page invitation and consent forms. 3. Tell us the dates and places they agree to. || if_missing=Only usability-sized testing is possible, so the in-game estimates can't be validated.
- item=Approval to buy an independent early-math test for M4 || kind=money || why=To prove the game's estimates and the learning are real, we must compare against a published test the game didn't create (for example TEMA-3; current edition UNVERIFIED). || exact_steps=Near the end of M3 we'll name the exact test, seller and what it's for. You reply 'yes' and make the purchase, or tell us who at Nerdy can. || if_missing=Stage 2 and 3 rely on tasks we wrote ourselves, which overstate effects and won't convince schools.

questions_for_owner:
- question=Which standards should count as 'core' for the math map? || options=['Common Core Grade 1, with Texas and Florida as switchable profiles', 'Common Core only', 'One specific state as the main target'] || recommendation=Common Core with switchable Texas and Florida profiles. All content stays in either way. The switch only changes which topics, such as money and skip counting by 2s and 5s, are tracked as core. || why_not_settled=Your sources list the IXL topics but not which standards or states Nerdy is aiming at, and that decides what is core.
- question=Should a formal effectiveness study (the kind schools look for, needing 10 weeks or more and 350 or more students) follow the pilot? || options=['Yes, plan it after M4, with Nerdy finding schools and an outside evaluator', 'No, stop at pilot evidence', 'Decide when M4 ends'] || recommendation=Plan for yes and design it during M4, so pilot data feeds it. Commit when M4 ends. || why_not_settled=Blueprint §21 asks for 'independent educational evidence' but not how strong, and it needs Nerdy's schools and an outside evaluator.
- question=Should narration and Tassel's voice be English only for the slice and playtests, or also Spanish? || options=['English only for now, with the system ready to add languages', 'English and Spanish from the vertical slice'] || recommendation=English for the slice, with every line already stored by ID so Spanish can be added. Decide before M4 recruiting, because it decides which children can join without being tested on English instead of math. || why_not_settled=Your sources don't say which languages the game supports, and blueprint §15 asks us to keep reading and language difficulty apart from math.

risks:
- risk=Children succeed in the game but can't do the math elsewhere (the DragonBox pattern) || mitigation=The child does every key action; symbolic seals; held-out transfer items for Transferred; plain-number transfer tasks in the M4 pilot; shortcuts only after Independent
- risk=The spectacle (grass, weather, NPC life) distracts from the math at stations || mitigation=Fixed station camera, background dimmed and blurred, ambient chatter muted at stations, plain identical counted objects; usability measures in Stage 1
- risk=Bots are not children, so early model calibration is wrong || mitigation=Cautious starting difficulties and thresholds; parents see evidence statements only, with stage labels after Stage 2; difficulties refit after about 100 learners per template
- risk=No approved voice source for children (ElevenLabs terms are unresolved), which breaks voice-first teaching || mitigation=Lines stored by ID with a swappable audio manifest; the source is swapped once the owner decides; no child sessions without an approved voice source
- risk=Privacy sign-off takes a long time || mitigation=Draft the privacy pack at M2 instead of M3; keep validating with bots, adults and the educator meanwhile
- risk=Reading or English difficulty gets measured as math || mitigation=Every item voiced and replayable; number-word nodes flagged as literacy; repeated replays flagged as comprehension, not math errors
- risk=Quiz-like math creeps in || mitigation=Review rubric asks 'could this be solved without the world?' and any 'yes' is a P0 redesign; predict-then-test structure; answers set on in-world controls, never button grids
- risk=Physical objects create impossible states (braces fall off the island, reload mid-step) || mitigation=Respawn and restore rules on every math object; exhaustive model checking of quest states in CI
- risk=Adaptivity doesn't beat a fixed order || mitigation=Fixed-order switch from M2; compared within the M4 pilot before adaptivity is relied on
- risk=Speed or timing sneaks into scoring through engine or analytics defaults || mitigation=No latency field in any schema; timing test in CI; analytics schema reviewed
- risk=Fluency within 10 lags without timed drills || mitigation=Shuttered groups and earned shortcuts reward recalling facts; Power Link and NPC routines give frequent untimed retrieval; fluency watched in M4
- risk=Tassel's line bank becomes huge and uneven (systems x error codes x stages x variants) || mitigation=Lines generated from structured intents, pre-rendered for every number combination in range, with automated coverage and length lints plus educator spot checks
- risk=Enrichment regions take production time away from core || mitigation=Core-first ordering in the graph; each region's main line carries core nodes; enrichment ships as optional layers
