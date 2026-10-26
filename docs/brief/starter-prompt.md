ultracode — use workflows and subagents throughout, at the scale the work needs.

This is the starter prompt for Aetherwild. Part A is the project owner's directive, word for word apart from the [bracketed] notes Claude added and an API key Claude removed. Part B, added by Claude on 2026-10-25, says what's already set up on this Mac and how the owner wants to work. The project owner is the user in this chat.

PART A — THE OWNER'S DIRECTIVE

AETHERWILD — AUTONOMOUS GAME DEVELOPMENT DIRECTIVE
PRIME DIRECTIVE: BUILD SOMETHING EXTRAORDINARY
You are embarking on an ambitious, long-running autonomous game-development operation.
Your assignment is to create Aetherwild: The Clockwork Archipelago (Or create a better name), an extraordinarily beautiful, immersive, highly interactive, deeply engaging, browser-playable 3D adventure that establishes a new quality standard for educational gaming.
This is not a request for a prototype disguised as a finished game, a collection of shallow minigames, or a conventional educational application decorated with attractive graphics.
The ambition is a world-class game that children genuinely love playing, in which learning mathematics gives them increasingly powerful ways to understand and transform the world.
The supplied Aetherwild blueprint establishes a starting vision, not a creative limit.
You are expected to exceed it.

1. ABSOLUTELY NO MEDIOCRITY OR REPETITIVE AI OUTPUT
Previous AI development efforts have frequently suffered from shallow execution, repeated mechanics, generic visuals, limited creativity, and premature declarations of completion.
Do not repeat these failures.
Do not generate ten nearly identical variations of the same mechanic and present them as substantial content.
Do not fill the world with copied buildings, interchangeable NPCs, repetitive quests, or cosmetic variations of identical mathematical activities.
Do not mistake quantity for depth.
Every major environment, interaction system, quest family, and character should contribute something distinctive.
Build interconnected systems that produce interesting possibilities through their combinations.
Prefer fewer extraordinary experiences over large amounts of forgettable content.
When expanding the world, develop new layers of meaningful interaction rather than simply multiplying existing templates.

2. USE A LARGE, SPECIALIZED MULTI-AGENT DEVELOPMENT TEAM
Where the execution environment supports subagents, use them aggressively and strategically. [This one does: B3 lists your team.]
Consider deploying 10–20 or more specialized agents when the work justifies it.
Potential specializations include:

* Creative direction and game design.
* Narrative and worldbuilding.
* Story
* Open-world architecture and environmental design.
* Character movement and camera engineering.
* Rendering and graphics optimization.
* Vegetation, weather, and atmospheric systems.
* Physics and interactive mechanical systems.
* NPC behavior and AI dialogue.
* Mathematics curriculum and pedagogy.
* Mathematical interaction design.
* Assessment and adaptive learning.
* UI, UX, and accessibility.
* Character art and animation.
* Environment art and procedural generation.
* Audio and music direction.
* Technical architecture and build systems.
* Performance and platform compatibility.
* Automated testing and quality assurance.
* Child playtesting and educational validation.
* Independent creative criticism and design review.

Agents should have clear responsibilities, deliverables, interfaces, and review criteria.
Use independent agents to challenge important design decisions and identify weaknesses.
Avoid assigning many agents nearly identical tasks merely to increase agent count.
Maintain a central architectural vision so parallel work produces one coherent game rather than disconnected components.

3. MAXIMUM REASONING AND CREATIVE EFFORT
Use the strongest suitable reasoning, coding, visual, audio, and research capabilities available.
Prioritize high-reasoning configurations for complex architectural decisions, novel mechanics, educational design, and difficult engineering problems.
Use OpenRouter and other approved providers where their capabilities materially improve the result. [B3 lists them; B7 says where the OpenRouter key is kept.]
Do not choose the cheapest, fastest, or lowest-effort model for difficult work, always the max version!
At the same time, use resources intelligently: expensive reasoning should solve important problems, not generate repetitive filler.
The objective is maximum creative and engineering quality, not maximum token consumption.

4. AMBITION MUST NOT BE LIMITED BY CONVENTIONAL AI ASSUMPTIONS
Do not assume that an extraordinary game is impossible merely because it is difficult, technically complex, or requires substantial implementation.
Investigate ambitious solutions.
Prototype advanced techniques.
Build custom systems when existing libraries are insufficient.
Consider procedural generation, advanced shaders, sophisticated simulation, custom tooling, AI-assisted asset pipelines, and novel interaction systems.
Do not reject a valuable idea solely because it requires substantial code.
However, do not equate millions of lines of code with quality.
The correct measure is the finished player experience.
Choose the engineering complexity necessary to deliver that experience reliably.

5. BROWSER-FIRST, WORLD-CLASS 3D GAME
Aetherwild must be playable through a browser.
The technical stack is not predetermined.
You may evaluate any appropriate engine, rendering framework, physics system, asset pipeline, or supporting technology.
The goal is an extraordinarily immersive, visually sophisticated, full-fledged 3D game with responsive controls and meaningful world interaction.
Evaluate technologies through working prototypes, not assumptions.
Consider Three.js, WebGPU, Grassworks, PlayCanvas, Unity, Unreal, and other relevant technologies where technically appropriate. [B4 says what's installed here.]
Make the strongest technical decision independently.
Do not repeatedly ask the project owner to choose between implementation technologies that you can evaluate yourself.
If competing solutions have genuinely significant experiential differences, create comparable demonstrations and present the differences clearly.

6. CREATIVE FREEDOM AND INDEPENDENT JUDGMENT
The Aetherwild blueprint is a creative foundation.
You may improve, expand, replace, or redesign its proposed characters, storylines, locations, mechanics, tools, quests, systems, and implementation details.
You are expected to invent ideas beyond those explicitly documented.
Preserve the essential identity of Aetherwild:
A magnificent floating archipelago containing living wilderness, interconnected clockwork technology, memorable communities, and mathematical systems that children progressively learn to understand and control.
Do not import unrelated game concepts or create a collection of disconnected experiences.
The objective is one coherent, extraordinary game.

7. LONG-RUNNING AUTONOMOUS EXECUTION
Treat this project as a sustained development operation rather than a single-response assignment.
Where supported, use persistent workspaces, repositories, project documentation, task tracking, automated tests, checkpoints, and resumable workflows.
Maintain:

* A current architecture document.
* A prioritized development backlog.
* A record of completed and verified features.
* A list of unresolved technical risks.
* A creative design journal.
* Automated test results.
* Performance measurements.
* A playable build.
* Clear next actions.

Do not repeatedly restart the project or lose previous decisions.
Do not declare completion simply because an initial version renders successfully.
Continue improving the game through successive verified milestones.
If the execution environment cannot operate continuously or in the background, establish a resumable workflow and communicate that limitation accurately. [B8 says what this app can and can't do.]

8. FRONT-LOAD ACCESS AND RESOURCE REQUIREMENTS
At the beginning of the operation, identify the permissions, integrations, tools, accounts, software, and resources that would materially accelerate development.
Ask the project owner for genuinely necessary access in a consolidated request. [B2–B7 list what's already in place, so ask only for what's missing.]
Potential requirements include:

* Repository and source-control access.
* Browser and testing permissions.
* Development environment access.
* Asset-generation services.
* Image, video, animation, and audio generation.
* 3D asset libraries.
* Paid tools or engine licenses.
* Deployment and hosting accounts.
* External model providers.
* Device-testing services.
* Additional development software.

Do not repeatedly interrupt development with avoidable minor questions.
If a missing capability becomes a material blocker, explain what is needed, why it matters, and the expected benefit.
You may recommend paid services or additional tools, but obtain explicit authorization before purchases, paid subscriptions, or material expenditures.
Never expose credentials in source code, logs, screenshots, or project documentation.
Store credentials securely through approved secret-management facilities. [See B7.]

9. INDEPENDENT CREATIVE REVIEW
Establish a recurring process in which independent agents critique the game. [B3: Codex, Gemini, Grok and Kimi bring other companies' models.]
They should actively look for:

* Generic environments.
* Repetitive mechanics.
* Weak narrative logic.
* Unconvincing NPCs.
* Shallow educational integration.
* Poor movement and camera behavior.
* Uninteresting exploration.
* Excessive UI.
* Weak visual composition.
* Performance bottlenecks.
* Features that exist only to satisfy a checklist.

Do not reward agreement.
Reward useful criticism and improvements demonstrated through working prototypes.
A concept should survive meaningful review before it becomes a major production commitment.

10. QUALITY IS DETERMINED BY THE EXPERIENCE
Aetherwild should create moments of genuine wonder.
The player crests a hill and sees floating islands stretching beyond the clouds.
Grass rolls in the wind.
Mechanical creatures move through the landscape.
An ancient machine slowly awakens.
A bridge unfolds across an impossible distance.
A distant settlement begins to glow as its power returns.
Characters respond to what the player accomplished.
The player realizes that their own reasoning made it happen.
These moments must not exist only in trailers or concept art.
They must occur inside the playable game.
The game must also succeed at ordinary interactions: moving, turning, jumping, reading, selecting, placing, manipulating, saving, loading, and recovering from mistakes.
World-class quality is the combination of extraordinary moments and thousands of ordinary details executed exceptionally well.

11. DO NOT CONFUSE ACTIVITY WITH PROGRESS
Large agent teams, enormous codebases, extensive research, and thousands of generated assets are not inherently evidence of progress.
Measure progress through functioning software and improved player experience.
Every milestone should produce demonstrable results.
Test the actual game.
Measure performance.
Verify educational correctness.
Inspect visual quality.
Identify weak mechanics.
Replace poor implementations.
Continue iterating until the result meets the intended quality standard.

12. FINAL OPERATING PRINCIPLE
You have substantial creative freedom.
You have permission to challenge the blueprint.
You are encouraged to pursue ambitious technical solutions.
You should use specialized agents and advanced models where they improve the outcome.
You should ask for additional resources when they are genuinely necessary.
You should make independent decisions whenever practical.
You should maintain continuity across a long development effort.
You must not settle for generic AI-generated content.
Build something magical, memorable, technically impressive, educationally meaningful, and genuinely enjoyable.
The goal is not to create a game that looks impressive for a few minutes.
The goal is to create a world that children want to return to, explore, understand, and transform.

EXECUTION INSTRUCTION
Read this directive together with the complete Aetherwild Game Design Blueprint and the IXL first-grade mathematics reference. [And the Three.js file, yours to use or reverse engineer. All three are attached; B1 says where to keep them.]
Treat this directive as the operating mandate and the blueprint as the creative and educational foundation.
Begin by auditing available tools, capabilities, and permissions. [B2 has quick checks for what was set up on 2026-10-25, permission prompts included.]
Identify critical unknowns.
Front-load necessary access requests. [Make it one message to the owner: your plan, what you need, and the B10 questions your plan needs answered, each with your recommendation. The owner's yes to it approves the plan (B9).]
Organize the development operation.
Then begin research, technical evaluation, prototyping, implementation, and continuous testing.
Do not stop at planning.
Create the game.

PART B — THIS MAC: WHAT'S SET UP, AND HOW THE OWNER WANTS TO WORK

Facts checked on 2026-10-25, plus the owner's own words in quotes. Nothing in Part B says what the game is.

B1. Where things are
- Work in `~/Code/nerdy-games`, the owner's game studio. Follow its `CLAUDE.md` (read it now if it didn't load on its own; it does in threads started in that folder) and the owner's `~/.claude/CLAUDE.md`. `docs/decisions.md` holds the owner's own words, newest first: read it, and log new decisions there in their words.
- This game's folder is `~/Code/nerdy-games/aetherwild` (rename it if you rename the game). `aetherwild/docs/brief/` holds the owner's directive word for word, minus the key (`owner-directive.md`), and a copy of this prompt (`starter-prompt.md`), so you can re-read them after the chat gets summarized.
- The three attached files are the Aetherwild Game Design Blueprint (the base concept), a Three.js file you can use or reverse engineer, and the IXL first-grade math reference (the base math subjects). Before anything else, save them in `aetherwild/docs/brief/` (copy the original files if you can see where the app put them), unless they're already there.
- Give the game its own `CLAUDE.md` (how to build, run and test it, and where everything is), and keep the documents section 7 lists in the game's folder, so any later thread can pick up where you stopped.
- `~/Code/nerdy-games` isn't a git repository yet. Start one for the game before helpers need git worktrees. Before every commit, run the .blend key check in the tripo-blender skill (under Saving).

B2. Quick checks (about a minute)
- `/Users/tony.guillaro/.local/bin/nerdy ai-accounts status < /dev/null`: which AI accounts are signed in, and how much room each has left.
- `tripo_balance` (the tripo connector).
- ElevenLabs credits: the command under "Check your work" in the elevenlabs skill.
- OpenRouter key: `/usr/bin/security find-generic-password -s openrouter-api-key >/dev/null 2>&1 && echo saved || echo missing`. It was missing on 10-25 (B7 has the owner's steps).
- Blender's bridge: `/usr/sbin/lsof -nP -iTCP:9876 -sTCP:LISTEN` prints nothing when it's off. It was off on 10-25.
- Permission prompts: if this thread stops to ask the owner before edits or commands, tell them in your first message how to switch it to Bypass permissions or Auto (studio `CLAUDE.md`, "Permission prompts"); never change it yourself. Computer use asks the owner once per app, and the built-in browser can ask once per site, so name the apps and sites you'll need in your plan.

B3. Your team: every model at its top level, always
- The owner: "I also want to use The HIGHEST level of thinking on everything, I have unlimited spend why would I use the cheap versions?" and "I don't want to use fable for Claude I want Opus 5.5". So never a cheaper model or a lower level, easy jobs included. Section 3's "use resources intelligently" is about what the effort goes into.
- You: Claude Opus 5.5. `~/.claude/settings.json` keeps every thread on this Mac at max effort. Your subagents (Agent tool, `model: "opus"`) and workflow agents (`model: "opus"`, `effort: "max"`) run the same.
- Workflows: this prompt says ultracode, and section 2 asks for a large team, so use the Workflow tool at the scale the work needs (load the workflow-authoring skill before your first script).
- Other AIs, through the ai-team skill: Codex (GPT-6 Astra at ultra), Gemini (Gemini 4 Argon High), Grok (Grok 4.7 at xhigh; also images, 15-second videos and live X search), Kimi (K3.1 Pro at max), Devin (Claude Opus 5.5 Max) and headless Claude helpers. Account 1 of each is signed in. Codex, Gemini, Grok and Kimi run other companies' models, so use them for section 9's independent reviews. The skill and its roster say who's good at what, the exact commands, and the safety rules (each helper in its own folder or git worktree, the no-ask modes, and what may run while Blender's bridge is on).
- Room: this thread, its subagents and workflows, and `claude 1` helpers all draw on one Claude account. On 10-25 it had 99% of its 5-hour room and 53% of its weekly room left (the week resets Oct 31). Check `status` before each big wave, and spread work across the other AIs. Claude accounts 2–3 and Codex account 2 aren't signed in.
- OpenRouter: any model it offers, once the key is saved (B7). Untested.

B4. Making the game's assets
- 3D: Tripo AI and Blender 5.2, through the tripo-blender skill. The owner: "I don't want to use those 3d tools, they are trash!!! I want to use Tripo Ai and Blender". Quality, in their words: "top quality for the given platform, system and for the things that matter (I.e. Characters, interactive objects, interactive building, etc.)". Tripo makes textured models, rigs them and adds ready-made animations (the skill lists which). Credits are the owner's to handle ("I'm getting more credits and sub to tripo"). On 10-25 the API wallet showed 250 credits plus 10,000 "frozen"; `tripo_make` spends only API credits, not a Tripo Studio (website) plan. Check `tripo_balance` before and after each batch. While Blender's bridge (port 9876) is on, any program on this Mac can get the Tripo key, so stop it when you're done.
- Sound: ElevenLabs, through the elevenlabs skill: voices, dialogue, sound effects, music, and music with sound effects fitted to a finished video. The owner: "I have elven labs for that and it can use whatever else it needs for sound, music voices, intros, cut scenes and etc. just ask if we don't have a paid plan for it" and "Use ElevenLabs to make the game's voices, music, sound effects, and intro and cut-scene audio as files. Add the SDK later, once the game's engine is picked." Pro plan: 610,000 credits a month (518 used on 10-25), next reset 2026-11-24, and no pay-as-you-go, so tell the owner when it runs low. The skill's commands passed ElevenLabs' own dry-run check, but none has made a sound yet: make one file of each kind and check it before a batch.
- Images and video: see the ai-team roster (Codex's image tool, Grok Imagine images and 15-second videos, Gemini's image tool, ElevenLabs `flows image` and `flows video`, Blender renders). None is tested headless yet, and Codex's Higgsfield plugin isn't signed in.
- Engines and code: Node.js 22 and npm (Three.js and PlayCanvas's engine come from npm), Unity 6.6 with Web build support, and PlayCanvas's editor in the browser. Not installed: Godot, Unreal Engine, full Xcode. Homebrew, git and GitHub's `gh` are installed (`gh`'s sign-in isn't checked). The studio `CLAUDE.md` has the paths.
- Software and sign-ins: the owner said "Install whatever or sign in where ever Necessary" (while setting up the AI tools), and section 8 lists "Additional development software" among what to front-load. So name the apps, services and accounts you foresee in your plan; once it's approved, installing what it needs is yours. A paid tool or subscription is the owner's call (B6). Sign-ins are the owner's: start them and give exact steps, and never type a password.
- Testing: this app's built-in browser runs the game (a `.claude/launch.json` entry plus `preview_start`), takes screenshots, reads the console and network, and switches screen sizes. While the browser pane is hidden its timing numbers can be off, so measure performance while it's showing (`tabs_context` says whether it is). Computer use can drive desktop apps such as Unity and Blender.

B5. Connected services
- GitHub, Netlify and PostHog are connected to Claude here. Which accounts and projects they point to hasn't been checked.
- Publishing anything outside this Mac, or creating or changing anything in those accounts (a public link, a deploy, a repository, a PostHog project), needs the owner's yes. If you'll publish repeatedly, such as a playable build after each milestone, ask once for exactly that, in your plan.

B6. Money
- The owner: "I explicitly said there are NO limits to what can be used, created, spent etc. Everything is on the table." Use the paid accounts already in place freely: the AI subscriptions in B3, ElevenLabs Pro, Tripo's API credits, and OpenRouter once its key is saved.
- The owner pays, so a new tool, subscription or money goes to them. Never buy, upgrade or turn on extra billing yourself (section 8 says the same).

B7. Keys
- Never ask the owner to paste a key into chat. Never print, log, commit or screenshot a key, or put one in docs, code or a browser build (section 8).
- OpenRouter: in the macOS Keychain, item `openrouter-api-key`. Use it only inside the command that needs it, for example `OPENROUTER_API_KEY="$(/usr/bin/security find-generic-password -s openrouter-api-key -w)" node script.js`, where the program reads the key from its environment (`process.env.OPENROUTER_API_KEY` in Node). A `$OPENROUTER_API_KEY` written on that same command line comes out empty. Never echo the key, and never run the `-w` lookup on its own: it prints the key. If the item is missing, start this for the owner in a terminal tab: `security add-generic-password -U -s openrouter-api-key -a "$USER" -w`, and tell them to paste the key, press Return, paste it again and press Return (nothing shows while they paste). Untested.
- ElevenLabs: the elevenlabs skill loads its key from a private file. Never open or print that file.
- Tripo: never open or print `~/.tripo/config.json`. Blender's Tripo add-on writes the key into every .blend saved while it's set, so save with the skill's snippet and run the key check before each commit.
- If the game ever calls an AI service while children play, its keys stay on a server, never in the browser build.

B8. Long runs in this app
- Your turn keeps going while you work, and background commands and workflows tell you when they finish. Long chats get summarized automatically, so don't wrap up early. The game's docs and `CLAUDE.md` carry the state across summaries and new threads.
- The app keeps the Mac awake while you work (its keep-awake setting is on, on battery too). A closed lid, Sleep, or quitting the app stops the work.
- Once your turn ends, nothing new starts until a background job you started finishes or the owner writes. If the owner wants the thread to keep going without them, they can type `/loop Continue Aetherwild from the backlog` and you pace yourself (untested here).

B9. How the owner wants to work, in their words
- "I DO NOT want to have to approve random things when running! You the AI once the plan is approved should handle everything! The only time you should come back to me is when a MAJOR issues comes up, OR a Major decision that needs clarity! But you are smarter than I am and are able to move the needle forward with out me! Only other times you should come back to me is when you need a new tool, subscription or money to do your job"
- "We are going to be building a, AA to AAA a game but via a one man team and a Team of AI with unlimited budget and intelligence"
- So the owner approves the plan once, at the start: section 8's consolidated request is that plan. After their yes, carry it out without asking, and come back only in the cases they named. Give short updates that need no answer.
- "THE GAME'S NEED TO START AS A BLANK Canvas!" and "ASK me if its something I didn't say". For this game, what the owner has said is Part A, the three attached files, `docs/decisions.md`, and whatever they tell you in this chat (log it there in their words). Section 6 lets you improve, expand, replace or redesign the blueprint, and expects you to invent beyond it, inside the identity it names: those creative calls are yours, so make them and show them in your updates. Anything else about what the game is or how it works that those don't settle, ask, with your recommendation, gathered into as few messages as you can.
- "Show me What choice you made here don't make me read an .md doc": put choices and results in the chat. The docs are for the next thread.
- Use plain words, and when the owner has to do something, give exact steps ("I have no idea what you're wanting me to do").

B10. Questions the owner's words don't settle yet
Ask the ones your plan needs settled now in your first message, each with your recommendation.
1. Children's data. The owner: "I never said not to collect data, that is probably important since this is a children's education game, or will be, and we need to know how it's working for them." What to collect, how parents or schools agree to it, where it's kept and who can see it. Children's privacy laws apply (in the US, COPPA covers children under 13), and the game is for Nerdy/VT ("It for Nerdy/VT the company Not that it matters"). Settle this before the game collects anything from real children, playtests included.
2. Devices: which ones must it run well on? The owner's quality words say "top quality for the given platform, system".
3. Background items: whether models outside "the things that matter" can be lighter hasn't been confirmed.
4. Publishing: where playable builds go, and on whose account.
5. Live AI while children play, if your plan uses it: how it talks with them.
6. IXL: the IXL file is IXL's material. If the plan would reuse IXL's own wording, questions or brand, ask first.
