# Aetherwild — the plan (for your approval)

## Changes since your approval

You approved this plan on 2026-10-26. These changes came after, from your words (all in `docs/decisions.md`), plus two changes of mine to M1, marked below. Where the plan below differs, this list wins. `NEXT.md` has where things stand now.

**2026-10-26**

- **Devices.** You said: "I'm not buying Chromebooks or Ipads, BUILD the game, don't worry about outdated things it can't run on!" So no test devices are bought: the device order, the device lab, BrowserStack and the loaned school Chromebook are gone. The game targets current browsers with WebGPU on modern machines; old devices and the older graphics path (WebGL2) aren't goals (an engine that draws only through WebGL2 can still enter M1: see 2026-10-27). Speed is measured on this Mac (an Apple M5 Max), whose numbers show trends, not what an average laptop gets. The gate table is now the one in `docs/performance.md`, without the school-device, iPad and WebGL2 rows. This replaces the Chromebooks, older iPads and test devices in your "Devices" answer.
- **M1 is about 1 week of building, on this Mac** (my change, which I told you about in the side chat), then the judging, which runs in a fixed order until every build has every run and may take about five to seven more days (2026-10-30). Every engine team builds the same real piece of the opening (Rafi's roost with its Gearlings, Tassel, grass and sky). The builds are judged on visuals, feel, team speed and load time, with weights fixed on a scoring sheet before they start, and the winner's build becomes the start of the game. This replaces the 3-day entry test, the Skyloom Test Island and the old score.
- **Milestones.** M2's "one perfect minute" comes with its lowest-tier version, and the layered music fits its memory budget and stays in sync. M3's wonder moments are captured on this Mac at the top and the lowest quality tiers, its 60-minute run has no reloads, and the phone go/no-go report uses Xcode's iPhone simulator and browser device emulation (layout and controls only, no speed numbers). The blueprint's four scaling gates (M5+) are unchanged.
- **Engines.** Plain three.js is out ("we should use a Game engine so we don't have to built that part from scratch"). Which engines go in waits on research running in the side chat, and the engine teams' briefs wait for it. Unreal stays out. (The line-up is under 2026-10-27.)
- **Grass.** Grassworks is now a reference ("use grassworks as something to rebuild from so you understand how they did it"). The game gets its own grass that works the same way, in whichever engine wins, and tells separate islands apart.
- **OpenRouter** is only for what the subscriptions don't cover ("Use openrouter ONLY for the things extra we don't already have subscriptions to!"), and its balance isn't tracked. The key is saved and works.
- **Live Tassel's AI provider is open again.** You asked for the alternatives: "The price is going to matter there since Nerdy would be paying for users to use it as they play". The side chat is comparing them, with the cost per child per hour.
- **Gearlings get variety everywhere,** counting stations included: each has its own shape, colors, wind-up key and personality, and each still counts as one ("give them variety, it help keep their minds engaged! And doing the same thing over is no fun!"). The slice contract took this in as version 1.1.0. The ten are designed (`docs/concepts/2026-10-26/gearlings.md`): they share one face and a brass key collar, so a child knows a Gearling at a glance, and each holds still while it's counted. They move in five families (wheels, legs, rocking, a spring hop, and shuffle-and-float), each built from rigid parts that code moves; that replaces the shared crowd animation for Gearlings.
- **Your steps.** Done: Xcode's license, the OpenRouter key and the local test certificate. Dropped: Safari's remote automation (a security setting; Playwright's WebKit browser and Xcode's simulators cover Safari's engine), the test devices and BrowserStack. Still open, not urgent: Git LFS billing (step 7), and app or site permissions as they come up (step 9).
- **The commit and push checks** stay as they are ("keep the key check as it is now, stop working on it, save to GitHub and move on").
- **Hands and fingers.** You said: "When working on the rigging, movements and skeleton of the characters make sure to do their hands/finger as well / its important to look real and interact with the environment around them", and that hands should have "a natural bend or curve in them, like a natural human". So every character with hands gets finger bones (Rafi has been re-rigged with them). Hands rest gently curled the way real hands do, and fingers move with every action and meet the world: they press what's pushed, wrap what's gripped and hold Rafi's chalk. Close-up renders of the hands in every animation are reviewed before a character is approved, and M2's animation check covers hands too.
- **Feet, and splitting models into parts.** You said: "Remember it can create segments for movements so It look and works more natural, Like right now the feet, walking, boots look odd / But this can be used for many things". So each character's model is split into its parts with Tripo's segmentation, and each part moves with its own bone: boots stay rigid and bend only at the ball of the foot. Planted feet sit flat on the ground without sliding, and walks roll from heel to toe. A foot check measures every walk and run before a character is approved, and M2's animation check covers feet too. The Gearlings are built from Tripo's segmented parts, and scenery can be split into pieces the same way, so engines load and draw it more efficiently.
- **Places you walk into.** You said: "With the building and large objects while some can be static some need to be features you enter and explore / We need to make sure that we create those as part of the game", and then picked the side chat's list: "Use your recommended list of places I can walk into." So nine places are made to walk into and explore: Plum's bakery, Orin's clock tower and workshop, Lio's map room, the Crooked Windmill, the Tumble Mill, the Windwell's chamber, Captain Gale's sky-ferry (its deck and cabin, while it sails), Wren's tent, and the giant. Everything else, such as the other houses, the market and the docks, is outside only, with lit rooms showing through the windows, so Hum still lights up street by street. My change to M1 for this: Plum's bakery is walkable in the roost piece, so every engine is judged on doors, the camera indoors, changing light and loading rooms. The slice contract lists the nine (since version 1.2.0), with their insides in its asset list. How the places are built comes from research running in the side chat, and you said it isn't limited to Tripo: "If Tripo is not the right choice to build interactive, explorable buildings. Then we can research and use whatever is necessary. Again, we're not limited by anything. We need the best", then "send it to the other ai's to research and compare". So Codex, Gemini, Grok, Devin and Kimi each compare the options, and Devin builds the bakery three ways as a test.
- **Skills can move back a stage.** You said: "Yes: after two missed checks in a row, an independent or secure skill drops back to applied. The child never sees it." Before, a skill's stage only moved forward. Now a skill the child misses twice in a row comes back for practice, without the child ever being told. The slice contract took this in as version 1.3.0.

**2026-10-27**

- **No download limits.** You said: "That limit is honestly meaningless to me. I never chose the 5 MB download limit. I mean, 5 MB is honestly tiny. I'm watching a YouTube trailer, and it's 480 MB." Then: "Yes: drop the 20 MB limit and the 20- and 30-second wait limits too. Keep measuring the wait, and faster loading can still earn some points in the engine score." So the gate table's download row is gone: there's no limit on how much a build downloads or how long a child waits before playing. Both are still measured and reported, and in M1 a faster-loading engine earns some of the load-time points.
- **The engine line-up.** The side chat's research put five engines in M1: Babylon.js, PlayCanvas, Unity, Godot and Flax. Godot and Flax each get a one-day go/no-go first. Flax is a new tool with a royalty license, and you said: "Yes. Install Flax and accept its license so it can join the engine test." Needle, Wonderland and Cocos are out, and Unreal stays out.
- **An engine that draws only through WebGL2 can enter M1** (my choice). You said not to worry about outdated things the game can't run on, which drops supporting old devices and the older graphics path; it doesn't rule out an engine that uses that path in current browsers. Godot's web export has only WebGL2, so the frame-rate gate is now measured in current Chrome and Safari on whichever graphics path the engine draws with, and every engine meets the same gates.
- **How everything works and fits together** (2026-11-01). You said: "Things like the mechanics of the characters, their hand placements, their movements, mannerisms, their ability to pick up and use items: it should all look natural and NOT jarring and stiff", "they don't walk through solid objects", "Walls and doors and other objects connect properly when needed" and "If we don't have the tools, you just have to let me know, based on your research, which ones would be best and what you need. I'll get anything you need!" So:
  - Three gates join the table (`docs/performance.md`): characters (natural motion, hands meeting what they hold, no mesh passing into mesh, planted feet), movement (go anywhere the world invites, never through a solid, never trapped) and world (no gaps, no overlaps, everything resting on what holds it, doors fitting, real sizes). Each has automated checks plus a Claude visual review, and M1 judges every engine build on them.
  - Animation sources are open again. Tripo's presets aren't enough on their own (the critics found its "climb" is a run-up and vault, not a rung climb), so the other AIs are comparing mocap libraries, video-to-motion tools, text-to-motion tools, Cascadeur, rigging tools, character controllers and world checks. Anything that needs buying comes to you with my recommendation. You said yes to the buy list on 2026-11-01 ("Yes, all four"), so the animation sources are now Tripo's presets, Blender keyframes and procedural motion, plus recorded motion capture from ActorCore (its monthly plan; the Kids' Adventure pack came off the list when you asked what each tool is for) and MoCap Online (the Ladder and Mobility Pro packs), worked on in Cascadeur Pro and moved onto our characters with Auto-Rig Pro (Full, plus Quick Rig to keep the rigs our characters already have).
  - Swimming: the slice has no water to swim in (the brook is scenery and the cloud sea is a fall), so it waits for an island that has deep water, as your words say ("swim, fly or able to do whatever else is necessary for the game in that setting"). Gliding is the slice's flying.

**2026-11-25**

- **The engine is PlayCanvas** (its engine used from TypeScript code, 2.24.x, as in Riverheart), with Babylon.js the runner-up. You said: "We need to make a decision right now on which game engine we're going to use based on the data we have at the moment". So M1's build-off is replaced by a pick from the evidence already gathered, scored on M1's frozen sheet by six AI judges and attacked by a red team. Before the islands and characters are built on it, the first work proves it where it's thinnest: characters, movement, walking into buildings, a lost graphics device and frame time. If the character or movement proof fails or misses its time limit, the same piece is built on Babylon.js, and the game switches to it if it passes there. The top two scored within the sheet's tie band, and its feel tie-break, read to the letter, names Babylon.js, so PlayCanvas is my own call, made on what was measured here; `docs/decisions.md` has the scores and the reasons.

## In one minute

- **What I'll build:** Aetherwild, the browser-playable 3D adventure in your directive. A child's first-grade math is how they understand and repair a floating archipelago of living wilderness and clockwork.
- **How:** I run an AI studio. I (Claude) lead, keep the vision, and am the only one who merges work into the game. Codex, Devin, Kimi and Claude agents build. Claude agents also handle design, story, learning and art direction. Codex, Gemini, Grok and Kimi critique every step. Every model runs at its top level, and I use them all fully.
- **Where:** only your private repo, TonyG-VT/Aetherwild. Git and GitHub are the backup.
- **Order of work:**
  1. Set up the studio, with its safety guards (2–3 days).
  2. Pick the engine from working builds measured on real school devices (about 3 weeks).
  3. Make movement, the camera, Tassel and the opening feel excellent, with one perfect minute at final quality (about 3–4 weeks).
  4. Build the full vertical slice: Highwind Haven and Meadowwake (about 8–12 weeks).
  5. Children play it only after Nerdy's privacy team signs off. More islands come after that.
- **Reviews:** four Claude "directors" wrote the plan's parts. Codex, Gemini and Grok reviewed them independently. Two more Claude critics checked them too: one against your words, one for what could break.
  - The biggest catch, made by all five reviewers: the directors had designed different slices. This plan fixes that with one binding slice contract.
  - The critics' other main catches are folded in: safety guards on the connected services, testing devices the way children use them, adult testers, and an earlier privacy pack.
  - Where the reviewers disagreed is listed near the end, with what I picked.
- **From you now:** the short steps under "What I need from you" (about 15 minutes, plus ordering devices). After your yes, I come back only for a major issue, a major decision, or a new tool, subscription or money.

## What I checked (2026-10-26)

| What | Status |
|---|---|
| Claude (me) | Opus 5.5 at max. This account has 81% of its 5-hour room and 47% of its weekly room left (the week resets Oct 31). I use it fully, per your words, and tell you right away if it runs out |
| Helper AIs (all at their top model and level) | Codex GPT-6 Astra 99% left, Gemini 4 Argon High 99%, Grok 4.7 99%, Kimi K3.1 Pro 100%, Devin (Opus 5.5 Max) 100%. All signed in |
| GitHub | Your private repo TonyG-VT/Aetherwild exists and is empty. GitHub Desktop has a copy of it in Documents/GitHub/Aetherwild. I use only this repo |
| Xcode | Xcode 27.1 is now installed. Its license isn't accepted yet, and until it is, git and the build tools won't run (step 2 below) |
| Tripo (3D) | 10,250 API credits, auto top-up on |
| ElevenLabs (sound) | Pro plan, 518 of 610,000 monthly credits used, resets Nov 24; no pay-as-you-go |
| OpenRouter | Key not saved yet (step 3 below) |
| Blender 5.2, Unity 6.6, Tripo Orbit | Installed. Blender's bridge is off |
| Connected services | Netlify, PostHog, mail, Google Drive, Jira, Confluence and Rootly are connected to this app. The game uses none of them, and the safety file in step 1 blocks the tools that could publish, send or delete |
| Free tools still missing | git-lfs, gltf-transform, KTX-Software, gltfpack, ffmpeg, mkcert, gitleaks, Godot, Playwright browsers. I install them after your yes |
| Attachments | The blueprint, the IXL PDF and the Grassworks zip are still only in Downloads |
| Gemini and Grok settings | No change needed. Their reviews first failed because they tried to open the blueprint file in read-only mode; I pasted the text in instead. When they build, a flag on each run lets them read and write in their own folder only. Your permission to change their settings is noted, and I'll use it only if one needs more |

## What I need from you

### Now (about 15 minutes, plus ordering devices)

1. **Pick the run mode (1 minute).** Click the mode selector in the row under the message box (or press Cmd+Shift+M) and pick **Auto**. It works without asking you and blocks risky actions by itself, so it rarely stops. The app remembers it for this folder.
   - If you'd rather it never stops, "Bypass permissions" also works (first turn on "Allow bypass permissions mode" in Settings → Claude Code), but it skips those checks.
   - Your yes to this plan also lets me add one safety file to the studio folder. In either mode, it blocks the tools that could publish, send or delete on outside services (Netlify, PostHog, mail, Google Drive, Jira, Confluence, Rootly, and your own Chrome), so no mistake, and no trick hidden in a web page, can use them. It changes nothing else, and I test it before any unattended run.
2. **Accept Xcode's license (2 minutes, needed before I can start).** Open Xcode once (Applications → Xcode) → click Agree → type your Mac password if it asks → let it install its parts. This unblocks git and the build tools, and adds iPad and iPhone simulators for quick layout checks.
3. **Save a new OpenRouter key (2 minutes).** Live Tassel conversation and the extra AI critics run through it. The old key was pasted in chat, so make a fresh one:
   - openrouter.ai → Keys → Create Key → copy it.
   - I'll open a Terminal tab with the save command ready. Paste the key, press Return, paste it again, press Return. Nothing shows while you paste, and the key never goes in the chat.
   - Until then, live-Tassel tests wait and everything else continues.
4. **Let my tests drive Safari (1 minute).** iPads run only Safari's engine, so automated Safari tests catch iPad problems early.
   - Safari → Settings → Advanced → tick "Show features for web developers".
   - Then the new Developer tab in the same window → tick "Allow remote automation" (on older Safari it's in the menu bar: Develop → Allow Remote Automation).
5. **Type your Mac password when a Terminal tab asks (up to 3 times, during setup).** Each time I'll say what it's for first:
   - `safaridriver --enable`, for step 4.
   - `mkcert -install`. This makes your Mac trust my local test server, because the modern graphics path (WebGPU) only runs on secure pages. If macOS asks whether "node" may accept incoming network connections, click Allow.
   - Possibly one installer, for KTX-Software (texture compression).
   - Nothing shows while you type. Never type the password in chat.
6. **Order the test devices, with the fastest delivery.** The engine choice and every speed target need real school hardware, and no cloud service offers real Chromebooks or real speed numbers. Skip any you already own. When they arrive, charge them, install updates, join them to the same Wi-Fi as your Mac and tell me "devices are here". I'll send a short setup list (about 10 minutes per device, including a one-time certificate install so each device can open the test builds).

   | Tier | Devices |
   |---|---|
   | School (lowest tier, must hold 30 fps) | Lenovo 100e Chromebook Gen 4 (MediaTek Kompanio 520 or 528, 4 GB) · a 4 GB Intel N100 or N4500 touchscreen Chromebook, such as the Dell Chromebook 3120 2-in-1 · iPad 9th gen (refurbished) · iPad 7th gen (used; it can't update past iPadOS 18, so it tests the older graphics path that many school iPads still run) |
   | Mainstream | iPad (A16), 128 GB Wi-Fi · MacBook Air M1 or M2 with 8 GB · a Windows laptop with Intel Iris Xe or Arc graphics |
   | Showcase | an M-series iPad Air · a Windows PC with an NVIDIA RTX card (your Mac covers Mac showcase) |
   | Other tablets | Samsung Galaxy Tab A9+ · Amazon Fire HD 10 |
   | Phones (feasibility check in the slice) | an iPhone on iOS 26 or later (a small one such as the iPhone SE 3rd gen) · a mid-range Android phone (Samsung Galaxy A-series) |
   | Controllers | Xbox Wireless Controller · PlayStation DualSense |

   Use ordinary consumer devices, not ones a school manages.
7. **Add billing for large files on GitHub (money).** 3D sources, textures and audio will pass GitHub's free 10 GB. With the default $0 budget, pushes of large files are blocked after that.
   - github.com → your picture (top right) → Settings → Billing and licensing → Payment information → add a card.
   - Billing and licensing → Budgets and alerts → Git LFS budget → Edit → untick "Stop usage when budget limit is reached", keep the email alerts on → Save. The labels may differ slightly.
8. **BrowserStack Automate (subscription, recommended).** Real iPads, iPhones and Android devices in the cloud that my tests can drive, so we check layout and features on many more models than we can buy. (Speed is measured only on our own devices.)
   - browserstack.com → Pricing → Automate → "Desktop & Mobile" → 5 parallel tests → buy. If it only offers "Contact sales", use that.
   - Then I'll open a Terminal tab so you can save its access key in Keychain (it's shown at the top of the Automate dashboard).
9. **Allow these once each when the app asks.**
   - Computer use: Blender, Unity Hub, Unity, Godot, Tripo Orbit, Simulator, and Safari and Google Chrome (view only).
   - Built-in browser: your Mac's own test addresses (localhost and your Mac's .local name), threejs.org, doc.babylonjs.com, playground.babylonjs.com, developer.playcanvas.com, docs.unity3d.com, docs.godotengine.org, developer.mozilla.org, gpuweb.github.io, github.com, developers.tripo3d.ai, elevenlabs.io, openrouter.ai, browserstack.com.
10. **Keep the lid open during long runs.** The app keeps the Mac awake, on battery too, but a closed lid, Sleep or quitting the app stops the work. To have me keep going while you're away, type `/loop Continue Aetherwild from the backlog`.

Your GitHub Desktop copy stays yours, and I don't touch it. To see the latest work there, open GitHub Desktop → Fetch origin → Pull origin.

### Later (I'll remind you when each is due)

- **During M1, only if Nerdy can lend one:** a Chromebook that a school manages. School settings can switch graphics features off, and I'd rather find that out before the engine is picked. Without one, I test our own Chromebooks with the modern graphics path switched off.
- **At the end of M2 (about mid-December):**
  - **A first-grade (K–2) teacher**, about 3 hours each at M2, at M3 and before child playtests, to review the math, Tassel's lines and how numbers sound in the voice lines. Ask Nerdy or Varsity Tutors for one, or say yes to hiring one. Without one, I mark teaching quality "not yet checked by a human expert".
  - **5–10 adults who haven't seen the game**, and a fresh group again in M3. Each plays 30–45 minutes on your Wi-Fi while the game logs what happens; no video of them is needed. Friends or family work, or colleagues if you're happy for them to see it early. Some tests need people who have never seen the game, and you'll have seen my updates. Without them, I mark those tests "not yet checked by a person".
  - **Send the privacy pack I prepare to Nerdy's privacy team**, and tell me their answer. No child plays before that.
    - It covers every kind of data, where it goes, how parents and schools agree and can see or delete it, how long it's kept, and every AI or service that would touch it.
    - It also covers the research plan: each child gets a code that only the school can link to a name, so the game's estimates can be compared with a test. It says what an independent ethics review and school-district approval would need; those take time, so Nerdy may want to start early.
    - I update it in M3 if anything changes.
- **Before child playtests (I'll bring each with my recommendation):**
  - Who runs the sessions. My recommendation: Nerdy's research or UX team, at a partner school or a Nerdy office, using a kit I prepare.
  - Where the locked-down analytics project lives.
  - An independent early-math test to buy. I'll name it near the end of M3.
- **Only if needed:**
  - More room for Claude, Codex or any other AI when one hits its limit. I tell you right away so you can buy more, and meanwhile move its work to another AI.
  - More ElevenLabs credits, if the 610,000 run out before a monthly reset.
  - A human animator who works in Blender, if the M2 animation check shows AI-made motion isn't good enough for the main characters.

## Your answers (2026-10-25/26)

- **Devices:** "All, in quality tiers". Mac/PC computers, iPads and school Chromebooks; full spectacle on strong machines, automatically lighter (still smooth) on Chromebooks and older iPads; phones checked later.
- **Children's data:** "Learning data, after sign-off".
  - Nothing from real children until Nerdy's privacy team approves. After that, only data that doesn't identify the child.
  - Parents or schools agree first and can see or delete it.
  - It goes to its own locked-down analytics project, never the company's Production PostHog.
- **Scenery:** "Yes, hero vs scenery". Top Tripo quality for characters, interactive objects and interactive buildings; scenery can be lighter, procedural or reused.
- **Publishing:** "My Github account for now, I will share with Nerdy/VT when its ready". Nothing goes on Nerdy/VT accounts (no Netlify, no company PostHog) until you share it. Builds are served from this Mac.
- **The repo:** "You are to ONLY Touch my personal GITHUB/Repo https://github.com/TonyG-VT/Aetherwild.git" and "Github Desktop is also downloaded". It's private and empty. The game's folder here (`aetherwild/`) becomes its working copy, and everything for the game lives in it: the engine test builds, Grassworks, art, audio and docs. No other repo is created or touched.
- **Backups:** "I don't know what you mean by back up but Github and Git should be enough". Git and GitHub are the backup: I commit at every verified merge and push at least daily.
- **Claude's limits:** "just use it and don't worry about it! I told you not to worry about limits, i'll buy more! So Use it!" Claude is used fully, alongside the other AIs.
- **Grassworks:** "Just use the grassworks as needed, I don't even know what's going to happen with this game, let me worry about license, THATS NOT YOUR CONCERN!" Used as needed; licenses are yours.
- **Free tools:** "Install the free tools needed". Done in setup.
- **Villain:** "There can be a villain, if it adds to the story and makes it more compiling Most all games have one." I think it does, so the game has one: the Miscount (below).
- **Website:** "Don't worry about a website its not needed, Nerdy has that covered when that day comes." No web address to buy; test devices get a one-time certificate instead, and hosting for playtests is Nerdy's when the day comes.
- **Tripo:** "Tripo has been topped off. We now have 10250 credits, and it will auto top off when we get low" (balance confirmed: 10,250).
- **Cost:** "I explicitly said, 'Don't worry about the cost.' Nerdy is paying for this, and I can use whatever's necessary to build it to the level we need." Cost is not a factor in any design choice, review or critique. Money comes up only when something new must be bought, because only you can pay.
- **Companion name:** "Also change the name of PIP to something else! Do not reuse that name". New name (my pick): **Tassel**. The old name is retired everywhere, and an automatic check keeps it out of the game.
- **The two images in Downloads** ("Pip and the Lantern Seed.png", "The Gang .png"): "They are not!" (not for Aetherwild). Not used.
- **Tripo DCC bridges** (downloaded, not installed): I'm not installing them.
  - My pipeline gets models straight from Tripo's API, so they aren't needed.
  - The Blender one has a security hole: while it runs, any program on this Mac could use it to write files anywhere your account can.
  - If you ever want to send models from the Tripo website into Blender, tell me and I'll set it up safely. My first update includes a short write-up of the hole that you can forward to Tripo if you like.
- **Vendor policies:** "You do not need to worry about any policies, that is not your job. I will worry about anything like that. Just BUILD and use them!" So ElevenLabs makes all voices, music, sound effects, intro and cut-scene audio, and policy questions are yours. I removed every policy-based limit the directors had proposed.
- **Live AI** (your words): "AI writes and voices large sets of varied lines ahead of time. Each line is checked (numbers come from the game's math engine, plus reading level and safety), and the game picks lines by its own rules, so no AI runs while a child plays. I still build the safe AI gateway and test live AI with so Children can speak or type to Tassel, and live AI answers, so it's ready to switch on later." So the game ships pre-made, checked lines. I also build a working live-conversation Tassel (speak or type, live answers) behind the safe AI gateway. Adults test it, and it stays off for children until you switch it on.
- **Helper settings:** "I give permission to change the settings" (about Gemini's and Grok's settings). Logged; not needed so far.
- **Languages:** "English first (Recommended)". The slice and first playtests are in English, built so more languages can be added later.

## The game: choices I made (creative calls inside your identity; say if you want any changed)

Your directive lets me improve, replace or invent beyond the blueprint, inside the identity: "A magnificent floating archipelago containing living wilderness, interconnected clockwork technology, memorable communities, and mathematical systems that children progressively learn to understand and control." Here is what I picked.

- **The Skyloom is a real loom woven through the sky.**
  - Its glowing threads hold the islands up and carry wind, water and power as countable beads of light. Ten beads tie into one knot, and the knot is the slice's one object that stands for ten.
  - In the Great Drift the loom "lost count": threads went slack, beads spilled, machines went crooked. Skywrights keep count, so doing math literally re-weaves the world.
  - The tone is messy, never frightening: tangles, crooked sails, off-key tunes. The long story is waking the loom's sleeping clockwork Weaver, while the Miscount schemes to keep it asleep.
- **The villain: the Miscount.**
  - A pompous, sneaky nobleman in a towering hat and a long coat whose pockets clink with stolen beads. His name is the joke: he wants everyone to *miscount*.
  - His plan: if nobody can count, nobody notices what he takes. So he loosens the loom's counting-knots, which keeps making the Great Drift worse. His Muddlers, clockwork crows, flap about shouting wrong numbers ("Twelve! No, forty!").
  - That makes counting the child's power against him. The world never lies; only he and his crows do, and counting the real things always proves them wrong. Muddlers only show up on skills the child already handles, so beginners aren't confused.
  - He's funny, never scary, and nobody gets hurt. In the slice he's only glimpsed: his airship's shadow crosses the Windwell at dusk as he grumbles that this child can count.
  - Over the full game, the child learns why he hates counting: he was once the loom's Count-Keeper, laughed at for one mistake. They win him over by showing him that mistakes are how everyone learns, Tassel included.
- **Beads are real things the child can follow.**
  - A bead counted at the windmill is the same bead that later sits in the oven, the lamp or the bridge. If three are missing, the child can walk over and find where they went (sometimes into a Muddler's beak).
  - Wind and beads are shared and limited. One gust can't fill the ferry's sails and the pasture's vents at the same time, so the child decides how to split it: 4 and 6, or all 10 to one side.
  - Both towns change in ways the child can see from the hilltop, and townsfolk who want the same wind have something real to disagree about. The math is the child's way to settle it, and nothing is ever lost for good.
- **The world is always honest.**
  - Every amount does exactly what that amount would do: too few braces and the rotor still wobbles; one bead short and the bridge stops one segment early. There are no right/wrong buzzers.
  - Once a child is ready, they commit a plan in the world first (how many Gearlings to send, which notch to set), and the world then tests it. A wrong plan shows a visible mismatch they can fix.
  - The story always finishes.
- **Numbers live on the machines.**
  - Each machine shows its numbers in its own way: a brass gauge on the windmill, Rafi's chalk tallies at the roost, notches on the bucket lift, Lio's map for the pasture stones. They light up as the child moves the real objects, so "4 + 3 = 7" is always tied to what they did.
  - Later, numbers become a power: the child sets numbers on a machine to move things too big or far away to carry. A crane lifts exactly the crates they dial.
  - No worksheet screens.
- **Tassel:**
  - A loose end of the Skyloom that woke up: an apple-sized brass-and-glass bead in a knot of glowing thread, with big eyes and a long tassel tail that works as a wind vane for the loom's own breeze.
  - When the child asks for the way, the tail points and a ripple runs through the grass. There's no arrow or compass on screen.
  - Curious and easily delighted. It picks a "favorite number" each morning and ties itself into a little thinking knot while the child thinks, instead of talking.
  - After a repair, a short replay follows the beads back to what the child did. Tassel doesn't explain the child's thinking for them; it asks "How did you know?", and the child answers by tapping one of three little pictures, or by talking once live AI is on.
- **The first 30 minutes** (blueprint §20, rebuilt):
  1. The child arrives at dawn on a sky-ferry and meets Tassel. This playable arrival is the intro, fully scored and voiced. Later story moments play as short cut scenes inside the game, and a separate movie intro can be added at any time without changing the opening.
  2. They bring runaway Gearlings home to a roost of ten perches in two rows of five (3 home, 7 to find). This is the one time "fill the slots" is the whole task: it's the tutorial.
  3. They repair the Crooked Windmill with the blueprint's rotor braces: 4 in place, 3 found, 7 in all. Its wobble was causing every problem in town. Tassel fetches only tools, never the math pieces.
  4. Power returns. The windmill's beads reach the bridgehead: 7 of 10. But the child already sent some beads to warm Plum's oven, so they decide what to do: send more Gearlings to the wheel, or walk to the oven and bring those exact beads back.
  5. They cross the bridge and, at golden hour, crest a hill to see islands strung with threads of light beyond the clouds.
- **Meadowwake:** three places in any order, each a different system, verb and kind of math. Each restores one flow into an ancient machine, the Windwell.
  - **Whistling Stones** (wind and sound): order and compare.
  - **Tumble Mill bucket lift** (water and weight): take-away, and "the same as" on its counterweights.
  - **High Pasture** (wildlife): a herd on numbered stepping stones up to 20, counting on and back.
  - **The shared-wind choice:** the ferry and the pasture compete for the same gust, as described above.
  - **The Windwell:** wakes at dusk when the child ties 10 beads into a knot and adds 3 (13 as one ten and three). The hamlet lights up street by street, and Highwind Haven's lamp answers across the sky. This unlocks the Windfinder, and the Miscount's airship drifts past.
  - **Later visits:** the windmill comes back with harder ideas (6 + ? = 9, every way to make 10, knots of ten for the great sails). Townsfolk ask questions about the real state of the world, which the child can walk over and check.
  - **The stilt-legged giant** wades the cloud sea far below, and the child reaches it once at the end. In later islands it becomes a number the child builds: ten Gearlings lock into a wheel, and ten wheels into a leg that takes one giant step (tens and ones you can ride).
- **All eight moments of wonder in your directive** happen in play, each caused by the child's own reasoning, with the controls live and any camera help skippable (at most 8 seconds).
- **Townsfolk:** 10 named characters, each with a distinct silhouette, a daily routine, wants that sometimes clash, and a memory of what the child did. Background visitors such as traders and ferry passengers each look and act differently.
  - From the blueprint: Mara (engineering mentor), Bea (market), Orin (clockmaker) and Lio (cartographer).
  - New: Rafi (a 7-year-old Gearling keeper), Plum (baker), Captain Gale (ferry), Bramble (herder) and Hesper (Windwell keeper, the only one out at night).
  - "Tessa" becomes **Wren**, because "Tessa" sounds like "Tassel" to a six-year-old. The blueprint says "Names and roles may be revised".
- **Creatures:** Gearlings (knee-high, wind-up keys turn as they walk), copper-fleeced Bellwethers, shy sky-hares, clockwork bees, glowing moths, the Muddler crows, and the gentle giant.
- **How it plays:**
  - No health, death or stamina: a fall ends with Tassel returning the child to safe ground within 2 seconds.
  - Unlimited gliding. No timers anywhere.
  - No points, streaks or reward currencies. The rewards are the world changing, new abilities and characters remembering. Coins appear later only as a math object in the market, using real US coin values.
  - The player is a Skywright the child picks with one tap, with a name chosen from spoken options (no typing, so nothing identifies the child).
  - Controls work by touch (big targets, at least 2 cm; no drags or pinches required), keyboard and mouse, or controller. The camera works on its own, so a child can finish without touching it.
  - Every line is voiced and captioned. A child who can't read yet can play everything.
  - Every instruction is also shown through Tassel's gestures and little demonstrations, so play still works on a muted device, and the game shows a picture prompt to turn the sound on.
  - Weather can change a situation between attempts (rain fills the brook, so re-plan), but it never changes a number while the child is counting it.
- **Look:** a naturalistic world (real light, stone, brass, wool, clouds) with storybook-shaped characters. The signature image is threads of light strung across the sky between islands: taut when healthy, slack when drifted.
  - The style is locked before volume production, on golden test assets approved in the engine under five lighting conditions, on both a strong machine and a school one.
  - A banned list fights the generic AI look: mushy faces, noise detail, plastic sheen, goggles on everyone.
- **Sound:**
  - The archipelago is an instrument out of tune. Each restoration tunes a place and adds a permanent instrument to its music.
  - ElevenLabs makes all voices, music and effects.
  - Counting chimes are generated in code: one rising scale from 1 to 10, with a bell added on 5 and 10.
- **Title:** "Aetherwild" stays the working name. My shortlist: **Skymend** (my lead), Tassel and the Tangled Sky, Cogwild, Gearbloom, The Wind-Up Islands. I'll pick after the critics weigh in and show you.

## The learning: choices I made

- **IXL:** used only as an internal checklist, coded by letter (A–OO). IXL's wording, questions and brand never appear in the game, and an automatic check enforces it.
- **All 41 IXL topic groups get a real, tracked place in the game, and parents' reports cover all of them.**
  - Common Core Grade 1 is the backbone. Texas and Florida codes are checked and stored for every skill.
  - A standards switch decides which topics sit on each island's main path. Under the Texas or Florida settings, for example, money and skip counting by 2s and 5s move onto it.
  - Prerequisites change challenge depth and tool power, never which places the child can reach. An automatic check makes sure no core skill depends on an optional one.
- **The slice teaches 9 skills:**
  - counting to 20
  - counting on and back
  - comparing
  - adding and subtracting within 10, including unknown parts
  - partners of 10
  - the equal sign as "the same as"
  - teen numbers as a ten and ones
  - word problems drawn from the real state of the world

  Each skill is placed on a specific beat of the slice contract.
- **Concrete to symbols:** loose objects, then structured ones (racks, crates), then pictures, with the machine's numerals shown alongside from early on. Later, the child sets numerals to control machines.
- **Every task** comes from a seeded generator and is graded by a deterministic checker that names the likely misconception behind an error, such as counting one Gearling twice. Tassel responds to the cause, not just "wrong".
  - Evidence builds over several tasks before Tassel decides what the child misunderstands, because one wrong number can have several causes.
  - No AI ever judges correctness.
- **Mastery** uses the blueprint's six stages with exact rules:
  - Encountered → Supported → Applied → Independent (3 unassisted correct in a row, across different contexts) → Secure (plus spaced checks days apart) → Transferred (new contexts and plain numbers the child never practiced).
  - During the checks that decide Independent and above, the world's helpful cues (chimes per count, glowing empty slots) are switched off until the child commits. "Try until it looks right" can't pass them.
  - Credit falls with each level of help.
  - Speed never counts: it never changes credit, difficulty or anything a child or parent sees. Only rough timing is kept (such as "paused a long time"), to notice when a child is stuck and, after sign-off, to help check how the game is working for them.
  - The story never waits on mastery: doing it together with Tassel always finishes a mission.
- **Tassel's help ladder:**
  1. The world itself shows the problem.
  2. Tassel draws the child's attention to it.
  3. A strategy question.
  4. A visual scaffold.
  5. Breaking the child's own problem into smaller steps.
  6. Doing it together: Tassel points and fetches, and the child makes every math move.

  Tassel never says the answer and never talks mid-jump. It waits 8 seconds before any cue, speaks unprompted at most once every 30 seconds, and only offers help when the child is stuck. On skills the child already handles well, it sometimes gets dizzy in a gust and asks "Wait, did I count that right?" for the child to check.
- **Difficulty adapts to each child**, aiming for about 70–85% success. A switch to a fixed order lets us test whether adapting actually helps.
- **Toward paper:** a sketch pad in the game for marking ten-frames and number-line hops, plus a printable Skywright booklet whose paper puzzles unlock a creature in the game.
- **Proof that it teaches:**
  - Before any child plays: automated tests of every generator and checker (the second checker is written by a different AI than the first), checks that every count on screen matches the numbers, checks of every quest state, and "bot learners" with known misconceptions. Two of the bots try to cheat by watching the world's cues or abusing hints, and must never reach Independent. Reviews by the other AIs and the K–2 teacher come on top.
  - After sign-off: three child stages. First usability, then checking the game's estimates against an independent test, then a pilot with delayed and paper transfer tests.
- **Parents** see factual evidence behind an adult gate, such as "built 14 as 1 ten and 4 ones without help on 2 different days". Stage labels appear only if the game's estimates match the independent test closely (a correlation of at least 0.6). They never see speed, percentages or comparisons with other children.
- **Languages:** English first (your answer). Every line is stored by ID, so Spanish or others can be added later without rework. I'll check with you about more languages before child playtests.

## The technology: choices I made

- **Engine, chosen by working builds** (your directive §5):
  - **Step 1, the same 3-day entry test for every engine:** three.js (with WebGPU, Grassworks and Rapier physics), Babylon.js (with Havok physics), PlayCanvas (its open-source engine, built in code like the others), Unity 6.6 Web and Godot 4.7.
    - Each builds an empty scene plus one island chunk.
    - Measured on the real school devices: download size, load time, iPad 9 and iPad 7 memory over a 20-minute run, and frame rate on the Chromebooks using the older graphics path. Cloud devices and this Mac never count for speed.
    - Engines that pass get a full build.
  - **Unreal is out**: it has no official web export, and streaming it instead adds lag and uses a connection type school networks often block. It comes back only if that changes.
  - **Step 2, the "Skyloom Test Island" in every surviving engine.** It's one frozen spec in a shared kit. Only I change it, and every change goes to all teams at once.
    - The game's real core: beads that flow, a windmill brace, a bridge that unfolds in proportion, one coupling between systems, a Gearling count, Tassel and a Gearling that follows you.
    - The expensive things: grass, sky, a waterfall, day and night, rain, a small town with townsfolk, the crest view, and a settlement lighting up.
    - The hard cases: a second islet at a different height, reached by a crossing (loading new areas, and grass and wind across islands), and the busiest scene (ten Gearlings, townsfolk, a herd, Tassel and the player on screen at once).
    - Every team builds from the same assets, maps and routes, and writes the same benchmark report. Builds are compared at equal completeness, with logos and loading screens removed.
  - **Builders:** three.js by Claude agents, Babylon.js by Devin, PlayCanvas by a separate Devin session, Unity by Codex, Godot by Kimi. Each build gets its own folder in your repo. Builders never judge their own work.
    - Visuals are ranked blind by Gemini, Grok and fresh Claude critics.
    - One fresh agent that built none of them runs the same five development tasks in each engine, to measure how fast an AI team works in it.
    - Each engine is judged on a common baseline and on its best practical version.
  - **Score among engines that pass every gate:** performance 25, feel 20, visuals 20, team speed 20, load 10, risk 5. The scoring sheet is fixed before the builds start, and I decide by it. If the top two differ in a way a child would feel, you get a short side-by-side video and the builds to try, as an update. Tell me if one feels better to you; nothing waits on it.
- **One table of gates**, used by every team and every milestone:

  | Gate | Target |
  |---|---|
  | School-device frame rate | 30 fps steady (95% of frames under 36 ms, 99% under 40 ms) on both Chromebooks and the iPad 9, measured the way children play: on battery, battery saver on, after 30 minutes of play, other tabs open. The iPad 7 is measured too |
  | Busiest scene | the same target with ten Gearlings, townsfolk, a herd, Tassel and the player on screen at once |
  | iPad stability | 0 reloads in a 30-minute run with fast travel between areas while it rains and characters talk (60 minutes for the finished slice). If an iPad does crash, the game comes back one quality step lower at a safe spot, without alarming the child |
  | Download | at most 5 MB before the first interactive frame and 20 MB before first play. First play within 20 s on fast Wi-Fi (25 Mbps) and 30 s on slow (7.2 Mbps) |
  | What "first play" means | moving and doing one real thing, with collisions and the needed sounds ready (a loading screen doesn't count) |
  | Older graphics path (WebGL2) | everything works on it, and the game recovers if the graphics device fails mid-mission |
  | Math | 100% of test cases and replays match, in every browser |
  | Network | no calls to any other site: every build blocks them, and tests fail if one is tried |
  | Feel | controls respond within 1 frame on strong machines and 2 on school devices; the camera never fully hides the character and shows at least 30% of it in 99.5% of frames; every fall returns the child within 2 seconds; jump forgiveness tests pass |

- **Architecture:** TypeScript. Learning, world simulation, quests, dialogue, saves and telemetry live in engine-free packages behind small interfaces.
  - New lessons and islands are data files.
  - The game's math, quest state and learning model replay exactly in every browser. Their arithmetic uses whole numbers and lookup tables only, because the browser's own math functions can differ in the last digit between Chrome and Safari. Visual physics doesn't need to replay exactly.
  - Every math interaction is all-or-nothing: the world's change and the learning record are saved together, so a reload can never give credit without the repair, or the repair twice.
- **Quality tiers:** detected on the device from its graphics features plus a 2–3 second test, without fingerprinting and without sending anything.
  - A governor watches how hard the graphics chip and processor are working. It lowers resolution, shadows, grass and clouds, and slows distant townsfolk and animation, to hold the frame rate.
  - Memory has two budgets: what stays loaded, and the short peaks while moving between areas. Loads that would overflow wait.
  - If an iPad crashes and reloads, the game restarts one quality step lower at a safe spot with heavy effects off. A second crash in a row starts a safe mode.
  - Downloads: physics and pathfinding load after the first frame, and every download chunk has a byte budget checked on each merge. Before a class session, each device pre-loads the game, so a whole class doesn't download at once.
  - School devices get the same moments with simpler sky and grass. Wonder comes from composition, motion and music, not just effects.
- **3D pipeline:** Tripo v3.1 (top quality for heroes), then headless Blender scripts (cleanup, levels of detail, collision, attachment points, a shared skeleton), then compression for the web.
  - Detail budgets are set per tier: strong machines get full-detail heroes, and school devices get lighter versions made from the same Tripo source.
  - Busy scenes use simpler animation in the distance, shared crowd animation for Gearlings and herds, and flat stand-ins far away.
  - Before volume production, the pipeline must pass on the hard cases: a playable human, a differently shaped townsperson, a creature and a moving machine.
  - Objects whose count matters (ten-frames, braces, crates) are generated in code with tested exact counts, so an AI mesh can never show the wrong number.
  - Animations come only from Tripo's presets, Blender keyframes and in-engine procedural motion. Clockwork creatures are built from rigid parts that walk procedurally. Faces swap eye and mouth textures in time with the voice.
  - Model versions (Tripo, ElevenLabs, image models) are pinned, and a test set is re-run after any vendor update before new batches. Every asset records where it came from.
- **Audio:** every sound has a stable ID in a manifest that records the prompt, voice and model version, so it can be remade or swapped without code changes.
  - The layered music (each restoration adds an instrument) must fit iPad memory and stay in sync. Short looping layers or a streaming player, picked by an iPad 9 test in M2.
- **Saves and players:**
  - Each child on a shared device picks their own picture profile (no names), with their own learning record. A teacher class mode lists the profiles.
  - Saves are atomic and written constantly, and they survive game updates.
  - On iPads, adding the game to the Home Screen protects saves from Safari's storage clean-up. A save code or QR card restores progress anywhere, including on Chromebooks that wipe their data after each session.
  - Linking to real accounts (blueprint §18) and cloud saves come only after sign-off, with consent, view and delete built in.
- **Live Tassel (gateway):**
  - A server on this Mac holds every key.
  - Children talk by holding a button (it never listens on its own). Their speech becomes text on the server and the audio is deleted right away.
  - The AI never states its own amounts. The number check covers every way of stating one: numerals, number words, "third", "half", "pair", "both", "none", and sound-alikes such as "for/four" and "won/one". Every amount in a reply must come from the math engine and match the world, and anything else is rejected.
  - Each reply is also checked for length, reading level and safety before it's spoken in ElevenLabs voices with captions. Interruptions, slow replies and outages fall back to a pre-made line.
  - A kill switch, plus a suite of tricky test requests that runs on every change.
  - Built in M3 and tested by adults. Off for children until you switch it on.
- **Data:**
  - Child builds make no network calls at all until sign-off. Learning data stays on the device.
  - After sign-off, data goes only to the locked-down analytics project. Analysis runs there, and only totals that can't identify anyone leave it. The privacy pack names every AI or service that would touch the data, so Nerdy approves each one.
- **Safety and repo:**
  - Your private TonyG-VT/Aetherwild repo is the only repo. The game's folder here is its working copy; Grassworks and each engine's test build live inside it.
  - The safety file blocks the connected services' publish, send and delete tools, and helpers get none of those tools.
  - Helpers without a sandbox of their own (Kimi, and some Devin and Claude helper modes) run inside a macOS sandbox I set up. They can write only in their own folder and can't read your key files or the Keychain. I test it before the first run.
  - Agents treat everything they read (web pages, PDFs, downloaded files, asset details) as information, never as instructions. Research agents get read-only tools.
  - Every commit runs the .blend key check and a secret scan. A written plan covers replacing any key that leaks (Tripo, ElevenLabs, OpenRouter).

## How I'll run the studio

- **Team** (one owner per job):

  | Job | Who |
  |---|---|
  | Director, architecture, integration, every merge | Me (Claude) |
  | Story, townsfolk, dialogue, math interaction design, learning engine, UI and accessibility, character art direction, audio direction; the three.js build in the engine test | Claude agents |
  | World layout, movement and camera, physics and machines, environment art; the Babylon.js and PlayCanvas builds | Devin |
  | Rendering, sky and weather, build systems, images for style frames; the Unity build | Codex |
  | Performance harness, automated testing, asset pipeline; the Godot build | Kimi (Codex reviews its work) |
  | Research, curriculum and review of the privacy pack's text (never child data) | Gemini |
  | Concept and motion reference (not used in the game itself) | Grok |
  | Independent critics | Codex, Gemini, Grok, Kimi, plus fresh Claude red-team agents |

  Claude is used fully alongside the others. When any AI hits a limit, I move its work to another one and tell you, so you can buy more.
- **One slice contract binds everyone.** In M0 I write a single versioned contract for the slice: every mission's place, quantities, allowed actions, help, completion, evidence and save behavior.
  - Asset lists and acceptance tests are generated from it, and changes go through me. Tassel's timings live in it as data, and their tests are generated from it.
  - Every station passes a distinctness check (a different system, verb and kind of math) and the question "could this be solved without the world?"
- **Every unit of work:** a short brief with acceptance tests, then a prototype in its own copy of the repo, automated tests, critique by a different company's model, improvements, and production.
  - Work merges one at a time through a queue that tests the combined result.
  - Before anything merges, I read the change, run the tests, and look at the real build for anything visual. School-device checks for visual and speed changes run in a daily batch. A helper's "done" never counts until I've verified it.
  - The amount of work in flight is limited to what I can integrate.
- **Critique (your directive §9):**
  - Every merge gets a review by another company's model.
  - Two critics review a concept before any big production commitment.
  - There is a weekly Critique Day on real-play captures and a red-team at every milestone exit.
  - Critics must give evidence, on one scale: S1 blocks the merge, S2 must be fixed before the milestone ends, S3 can wait. A ledger credits only criticism whose fix was proven in a build, and competing ideas are settled by prototype duels judged blind.
- **Bugs come as one-command replays:** build version, device, settings, starting state and the exact inputs, never audio or free text. Any agent can reproduce a failure without the original conversation.
- **Continuity:**
  - The game's CLAUDE.md and the §7 documents keep the state: architecture, backlog, verified features, risks, design journal, test results, performance, builds, and NEXT.md.
  - Any new thread, or `/loop`, picks up in minutes from those files.
  - I commit at every verified merge and push to your repo at least daily.
- **Updates to you:** short, every 1–2 days of active work, with real gameplay screenshots or video, the numbers that matter and a "Choices I made" list.
  - Progress is shown with real gameplay. Clearly labelled concept images appear only when I'm showing you a creative choice; my first update includes a first look at Tassel and the Miscount.
  - Each one ends with "Nothing needed from you" unless something is.

## Milestones (dates are targets; the exit gates are the real test)

| Milestone | Target | What you'll see | Gate to move on |
|---|---|---|---|
| **M0 Studio setup** | Oct 27–29 | One short update | First push to your repo. The key check blocks a test file containing a fake key. The safety file blocks a harmless test tool in your chosen mode, and a sandboxed helper can't read a planted test secret. Tools installed. Every helper finishes a trivial job in its own folder. The slice contract is written and reviewed. A fresh thread picks up correctly from NEXT.md |
| **M1 Engine comparison** | about 3 weeks | The winner playable on your Mac; a side-by-side video if the top two differ in a way a child would feel | The winner passes every gate in the table on the real devices, in realistic runs, including the busiest scene and the second islet. Decision record written with all reports. I re-estimate M2 and M3 from the team's measured pace |
| **M2 Core feel** | about 3–4 weeks | A 2-minute video, plus "one perfect minute" (the bridge unfolding at final quality, and its school-device version) | The opening plays end to end (roost, windmill, beads, bridge). Movement, camera and Tassel pass their tests, and critics average at least 4/5 on movement and camera. Adults new to the game reach each goal without help. The animation check (Tassel, a townsperson, a Gearling, a herd animal, the player's climb and glide) and the pipeline's hard cases pass. The music fits iPad memory. Style locked. The privacy pack is ready for you to send |
| **M3 Vertical slice** | about 8–12 weeks | Videos at weeks 3, 6 and 9, then a full playthrough | All eight wonder moments happen in real play on strong and school devices. Adults new to the game finish the slice without help. 200 randomized bot runs with 0 stuck states. Zero math errors in a full audit. A 60-minute iPad run with no reloads. Live Tassel passes adult tests. Phone go/no-go report |
| **M4 Child playtests** | after Nerdy sign-off; about 3–4 months | A summary per round (no images of children) | Three stages: usability; the game's estimates checked against an independent test (a correlation of at least 0.4); a pilot with delayed and paper transfer tests. Children finish the opening without adult help |
| **M5+ More islands** | per region | One update per region | Starts when the blueprint's four scaling gates pass: gameplay quality (at least 75% of children choose to keep playing when offered a stop at 30 minutes; no blocker bugs), independent evidence of learning (an outside educator confirms gains; zero math errors), stability on representative devices (at least 99% of sessions crash-free; the gate table met), and an efficient pipeline (a new hero prop in the game within a day, a new townsperson within 3 days). Each region adds a new system and new math, passes a distinctness review, and meets the same bar |

## Verification (how every "done" is proven)

Every claim says what kind of evidence backs it: a formal check, sampled automated testing, a measurement on a real device, or human judgment. It also says what that evidence can't show.

- **Math:**
  - Property tests on 100,000 random cases per generator family, checked against a second checker written by a different AI. The same golden cases run in Chrome's and Safari's engines (and in C# if Unity wins).
  - At least 30 hand-made cases per checker, plus mutation testing.
  - Every counted object has an ID, and the rendered scene is checked to show exactly the intended quantity, visible and distinct from the station camera. Counting happens only while the things being counted hold still and stand clear of the grass.
  - The prerequisite graph has no loops, and no core skill sits behind an optional one. No hint gives the answer early.
- **Play:**
  - Bots drive the game through the real touch, mouse and controller paths. They finish every quest, and a chaos bot never gets stuck.
  - Falls from hundreds of edge points always return the child within 2 seconds.
  - Camera sweeps find no frames where the character is fully hidden.
  - A bot finishes the slice with camera input switched off.
  - Every station gives distinct results for too few, exactly right and too many.
  - Every mission's instructions work with the sound off.
- **Same math everywhere:** the same intended moves give the same quantities, results and learning credit across every quality tier, lighting, camera angle, and tap or drag.
- **Devices:**
  - Benchmark runs on the real lab devices, repeated 3 times; results that vary more than 5% are rerun.
  - Speed counts only from realistic runs (on battery, battery saver on, warm, other tabs open). Plugged-in, cool runs are reported separately, and numbers from this Mac only show trends.
  - iPad runs with zero reloads, including fast travel, rain and talking. Graphics failure is forced mid-count, mid-save and mid-load.
  - A whole class of devices loads the game at once.
  - Every report is tied to the exact build and assets it measured.
- **Saves:** 1,000 random tab kills give 0 corrupted saves and never double or lose a repair. Profiles on a shared device never mix.
- **Look and feel:** golden screenshots at four times of day, blind AI critics on fixed capture routes, and wonder moments captured on both a strong machine and a school device.
- **Voice:**
  - Every line is checked by speech-to-text against the script.
  - Timing checks around "equals" and "plus" make sure a sentence never sounds like the wrong math.
  - A stress check tells "fourteen" from "forty" and "fifteen" from "fifty", and the teacher spot-checks number lines.
  - Each character's voice is pinned and checked for drift.
- **Accessibility:** menus and parent screens meet WCAG 2.2 AA (automated scans plus a manual pass at M3). The accessibility report schools ask for (a VPAT) is ready before child playtests.
- **Safety:** a network capture shows child builds send nothing out. Key scans run before every commit and push.
- **Me:** I play the integrated build every week on a strong machine and a school device. Every milestone exit criterion links to a measurement or a capture.

## Where the reviewers disagreed, and what I picked

| Topic | What was said | My pick |
|---|---|---|
| The slice | The experience, learning and technical directors each described a different slice. All five reviewers called this the top blocker | One binding slice contract: the experience director's places and story, the learning director's skills and harder return visits, Grok's shared resources and traceable beads |
| Right/wrong vs. honest world | Experience: no gates. Learning: graded answers on a dial, and a brass plate after each mission. Grok and both Claude critics: that's a quiz. Gemini: a prediction step for children who are ready | The world always does what the amount would do. Once ready, the child commits a plan in the world, and that plan is what's graded. No quiz dial, no plates |
| When numerals appear | Learning: late. Gemini: kids need numerals while they work, or learning won't transfer to paper | Numerals live on the machines from early on, shown differently on each, and later become controls |
| Who explains the child's thinking | Experience: Tassel names the child's strategy. Grok: that steals the child's own "aha" | Tassel asks "How did you know?" and the child answers |
| Tassel's timing and mistakes | Experience and Learning set different numbers. Gemini: deliberate mistakes confuse beginners | One set of numbers: waits 8 s, at most one unprompted line per 30 s. Mistakes only on skills the child already handles well, clearly signalled |
| Counting chimes | Experience: jump an octave at 6. Gemini: that sounds like starting over | One rising scale, with a bell on 5 and 10 |
| Hint level 5 | Learning: a similar problem with different numbers. Gemini: that overloads six-year-olds' memory | Break the child's own problem into steps |
| Optional topics | Learning: optional and unreported. Grok: that shrinks the IXL list. Gemini: Texas and Florida make some of them core | Every IXL topic is tracked and reported. The standards switch moves topics onto the main path |
| Godot | Technical: a quick check only. Codex: that was biased | Every engine gets the same entry test. Unreal stays out |
| Who builds which engine | The technical and studio directors differed, and judges could score their own work (Codex) | Claude agents build three.js, Devin builds Babylon.js and PlayCanvas, Codex builds Unity, Kimi builds Godot. No builder judges its own engine |
| Speed targets | The sections used different numbers, and one target was impossible: 20 MB can't download in 20 s at 7.2 Mbps (Codex). The critics: measuring only cool, plugged-in devices hides real stutter | One gate table with the stricter numbers, measured the way children play |
| iPad test length | 20, 30 or 60 minutes | 30 minutes for the engine test, 60 for the finished slice |
| Tripo bridge | Technical: install it. Studio: install it switched off. The "what could break" critic: it has a security hole and isn't needed | Not installed |
| Permission mode | Studio: Bypass. The "what could break" critic: nothing guards the connected publish and send tools | Auto, plus a safety file that blocks those tools in any mode |
| Live AI | The directors limited it to rewording lines; all three outside reviewers said you asked for real conversation. The "what could break" critic: never send a child's speech to an AI | Your answer: real speak-or-type conversation, every number from the math engine, off for children until you switch it on |
| Timing data | Learning: never store response times, labelled as your rule, though you never said it. You did say "we need to know how it's working for them" | Rough timing only, to notice a stuck child. Speed never changes credit or anything a child or parent sees |
| Who analyzes playtest data | Studio: Gemini. The critics: your answer sends child data only to the locked-down project | Analysis runs inside that project. Nerdy approves every AI or service that touches the data |
| Privacy pack timing | Mid-M3 or the end of M3. Both critics: too late, since Nerdy's review time is unknown | End of M2 |
| Policy and license holds | Some directors paused ElevenLabs, limited Gemini and fenced off Grassworks on policy and license grounds | Removed, per your answers |
| Townsfolk and story | Grok: the townsfolk are "jobs with hats", with nothing to disagree about | Shared, limited wind and beads give them real competing wants, and the Miscount gives the story a villain (you said there can be one) |
| Exact replay | Technical: custom math everywhere. Codex: no clear boundary. The "what could break" critic: the learning model's formula can differ between browsers | Exact replay for the game's math, quest state and learning model only, using whole-number math |
| Animation | Experience: fill gaps with "curated clips". The critics: undefined, and you said Tripo and Blender | Tripo presets, Blender keyframes and procedural motion only, proven by an animation check in M2 |

## After your yes: first steps (M0)

1. Log your new words in `docs/decisions.md`, and the Aetherwild ones also in the game's own decisions file, which lives in your repo.
2. Copy the three attachments into the game's folder, plus a plain-text copy of the blueprint so helpers can read it.
3. Put the guards in place before any unattended run:
   - Write the safety file and test that it blocks in your chosen mode.
   - Set up the helper sandbox and test it with a planted fake secret.
   - Check each helper's own connectors, and switch off any that can publish or send for helper runs.
   - Write the key-leak plan.
4. Set up the repo (once Xcode's license is accepted): the game's folder becomes the working copy of your TonyG-VT/Aetherwild repo, with Git LFS, key-check and secret-scan hooks, then the first push.
5. Write the game's CLAUDE.md, the §7 documents and the slice contract. Save the four directors' full sections and the five reviews as background design docs; the contract wins where they differ.
6. Install the free tools and set up the local test certificate. Open the Terminal tabs for your steps 3, 5 and 8.
7. Run the helper smoke tests and a `/loop` test.
8. Start M1: the shared kit and the 3-day entry test for every engine.
