# Aetherwild: what the user has said

The user's own words about Aetherwild, newest first, word for word. Only the user's words and the plans they approve say what the game is or how it works; anything they haven't said gets asked, not assumed. Lines that start with "Claude's note" are Claude's, not the user's. A " / " inside a quote marks a line break in the user's message. Dates are the studio Mac's local time (EDT).

The user's words about every Nerdy Games game (blank canvas, no limits, how to work, which tools) are in the studio's log, `~/Code/nerdy-games/docs/decisions.md`, and apply here too. The user's directive for this game is `docs/brief/owner-directive.md`.

## 2026-10-26

- Claude's note: the user approved the Aetherwild plan (version 2, rewritten after the feedback below) through the app's plan approval, without adding words. The approved plan is `docs/plan.md`.
- "I don't know what you mean by back up but Github and Git should be enough / / Regarding claude and it 47% weekly limit, just use it and don't worry about it! / I told you not to worry about limits, i'll buy more! So Use it! / / Just use the grassworks as needed, I don't even know what's going to happen with this game, let me worry about license, THATS NOT YOUR CONCERN! / / You are to ONLY Touch my personal GITHUB/Repo / https://github.com/TonyG-VT/Aetherwild.git / Github Desktop is also downloaded / / Install the free tools needed / / There can be a villain, if it adds to the story and makes it more compiling / Most all games have one. / / Don't worry about a website its not needed, Nerdy has that covered when that day comes. / / Everything these else looks good"
  - Claude's note: said when the user turned down the first version of the plan. Claude rewrote it: git and GitHub are the only backup; Claude is used fully; license and policy holds are gone; TonyG-VT/Aetherwild is the only repo, and GitHub Desktop's copy of it on the user's Mac stays the user's; free tools get installed in setup; the game has a villain, the Miscount; no web address is bought.
- "English first (Recommended)"
  - Claude's note: the user picked this from three answers Claude offered, when asked which languages the game's voices and captions should use. "(Recommended)" marked Claude's recommendation. Its description said the slice and first playtests are in English, built so Spanish or others can be added later, with more languages decided before child playtests.
- "Do the settings in Gemini and Grok need to be changed to read and write? Most likely, yes? / / I give permission to change the settings."
  - Claude's note: no change was needed so far. When they build, a flag on each run lets them read and write in their own folder only.
- "Did you send the plan to another AI for critique, or are you critiquing it yourself?"
  - Claude's note: Codex, Gemini and Grok then reviewed the plan independently, alongside two Claude critics.
- "You do not need to worry about any policies, that is not your job. I will worry about anything like that. Just BUILD and use them!"
  - Claude's note: the user's own answer, when Claude asked how to handle ElevenLabs' rules for children's products and its Pro plan's music license. ElevenLabs makes all voices, music, sound effects, intro and cut-scene audio.
- "AI writes and voices large sets of varied lines ahead of time. Each line is checked (numbers come from the game's math engine, plus reading level and safety), and the game picks lines by its own rules, so no AI runs while a child plays. I still build the safe AI gateway and test live AI with so Children can speak or type to Tassel, and live AI answers, so it's ready to switch on later."
  - Claude's note: the user's answer when asked whether Tassel and the townsfolk should use live AI while children play. It joins the wording of two answers Claude offered: the first, which ended "test live AI with adults, so it's ready to switch on later", and a third, "Children can speak or type to Tassel, and live AI answers". Claude read it as: the game ships pre-made, checked lines, and Claude also builds a working speak-or-type Tassel behind the safe AI gateway, tested by adults and off for children until the user switches it on.
- "I explicitly said, "Don't worry about the cost."  Nerdy is paying for this, and I can use whatever's necessary to build it to the level we need."
- "How is the research and planning coming along? Is everything moving along?"
- "They are not! / / Also change the name of PIP to something else! / Do not reuse that name"
  - Claude's note: "They are not!" answered Claude's question whether two images in the user's Downloads folder, "Pip and the Lantern Seed.png" and "The Gang .png", were for Aetherwild. They aren't used. The blueprint's companion is now Tassel (Claude's pick); the old name is retired everywhere and never reused, and a check in the repo keeps it out.
- "I downloaded the DCC bridges from Tripo for Blender, Unreal, Unity and Godot / I have not installed them or connected them as I don't know how"
  - Claude's note: not installed. The pipeline gets models straight from Tripo's API, and the Blender bridge lets any program on the Mac write files anywhere the user's account can while it runs.
- "My Github account for now, I will share with Nerdy/VT when its ready"
  - Claude's note: the user's own answer, when asked where the code and playable builds should go. Claude had offered: private company accounts, staying on the Mac, or personal accounts.
- "Yes, hero vs scenery (Recommended)"
  - Claude's note: the user picked this from two answers Claude offered, when asked whether scenery can be lighter than the things that matter (characters, interactive objects, interactive buildings). Its description: those get top Tripo quality; scenery (rocks, plants, far buildings, clutter) can be lighter, made by code, or reused.
- "Learning data, after sign-off (Recommended)"
  - Claude's note: the user picked this from two answers Claude offered, when asked what the game should collect from children and how parents or schools agree to it. Its description: nothing from real children until Nerdy's privacy team approves the setup; then only data that doesn't say who the child is (skills practiced, right/wrong, hints used, where they got stuck, device speed), with no names, emails, voice, photos, chat or typed text; parents or schools agree first and can see or delete it; it goes to its own locked-down analytics project, never the company's Production PostHog.
- "All, in quality tiers (Recommended)"
  - Claude's note: the user picked this from three answers Claude offered, when asked which devices the game must run well on. Its description: Mac/PC computers, iPads and school Chromebooks; full spectacle on strong machines, automatically lighter and still smooth on Chromebooks and older iPads; phones checked later; a few real test devices for the user to buy.

## 2026-10-25

- "I also just installed Tripo Orbit, a 3D Tripo Viewer / If that is at all helpful"
- "Tripo has been topped off / We now have 10250 credits, and it will auto top off when we get low"
  - Claude's note: the Tripo API balance showed 10,250 credits when checked on 2026-10-26.
- Claude's note: late on 2026-10-25 the user started the build thread with `docs/brief/starter-prompt.md` and its three attachments (the Aetherwild blueprint, IXL's first-grade math list and Three.js Grassworks v1.1.1), plus the word "ultracode".
- "I'm getting more credits and sub to tripo. Don't worry about that, just do what I ask"
- "Ok I need you to revise this prompt based on everything we did so the Next agent in a new thread can work and orchestrate all they systems and agent together to build something amazing!! This will be the starter prompt and will come attached with the base concept it builds up, a Three.js file it can use or reverse engineer and base level math subjects"
  - Claude's note: "this prompt" is the user's directive, saved word for word in `docs/brief/owner-directive.md` without the API key it contained. Claude's revision is `docs/brief/starter-prompt.md`.
