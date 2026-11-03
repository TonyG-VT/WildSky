# AI roster

Checked 2026-10-25. Models change: if a model name here stops working, `nerdy ai-accounts guide` has the current Claude, Codex and Grok names; `nerdy ai-accounts gemini 1 models` and `nerdy ai-accounts devin 1 models` list Gemini's and Devin's, and Kimi's are in `~/.kimi-code/config.toml`. Which model and thinking level to use follows the highest-level rule in SKILL.md, not the guide. Permission flags and when to ask follow SKILL.md. "How sure" rates the evidence, not the tool.
Contents: Who does what · Why · Commands · Reviews and long prompts · Results · Long runs · Gotchas · Track record.

Each Bash call is a fresh shell, so start each command with `N=/Users/tony.guillaro/.local/bin/nerdy;`.

## Who does what

| Job | First choice | Backup | How sure |
|---|---|---|---|
| Plan, architecture, split work, final judgment | You (Claude Opus 5.5) | Codex or Gemini, for a second opinion | High |
| Game code, front-end and UI polish | You, or a Claude helper | Codex | High |
| Clear-spec worker tasks (mechanical edits, conversions, tests) | Codex (gpt-6-astra) | Kimi (k3.1-pro), then a Claude Opus 5.5 helper | Medium |
| Independent code review, cross-file review, a bug you're stuck on | Codex | Gemini | Medium-high |
| Many small parallel terminal tasks | Kimi | Codex | Medium-low: K3.1 is new, so check its first output early |
| Research where accuracy matters | Gemini | Codex with web search | Medium |
| Live X or web trends | Grok | Codex with web search | Medium |
| Story, dialogue, scripts, on-screen words | You | Codex, for an alternate draft | Low: the creative-writing boards disagree (see Why). You judge it and show highlights in updates |
| Extra ideas and variations | Grok or Gemini; you pick | Codex | Low |
| Art direction, critique of screenshots | You | Codex | Low |
| Images: concept art, Tripo reference images, UI art, icons, textures | Codex image tool | Grok Imagine, Gemini image tool | Low: none tested headless |
| Video: intros, cut scenes, trailer drafts, motion reference | Grok Imagine video (15 s max) | Whatever else the job needs (the user said: "it can use whatever else it needs for sound, music voices, intros, cut scenes and etc. just ask if we don't have a paid plan for it"). On this Mac: ElevenLabs video (`el flows video`, see the elevenlabs skill); Codex's Higgsfield plugin ("Every image and video model"; it spends Higgsfield credits, and it failed with "Auth required" on 2026-10-17 and 2026-10-18); Blender renders (animation to video); the Mac's `screencapture -v` screen recording | Low: untested |
| Clicking through the built game (QA) | Your own browser or computer-use tools | Codex | Low: Codex has a strong vendor screen-reading score, but its headless computer use is untested |
| 3D models, rigging, cleanup, export | tripo-blender skill (Tripo + Blender) | Blender hand work; free CC0 Poly Haven assets downloaded directly; paid asset stores, motion capture, freelance artists | Medium. Tripo makes textured models, rigs them automatically, and adds ready-made animations. Its default rig (v3.0) has idle, walk, run, jump, climb, dive, fall, hurt, shoot, slash and turn for two-legged characters; its older rig v1.0 adds 90+ more two-legged ones (dances, swimming, sitting, waving, cheering, sports and fighting moves). Four-, six- and eight-legged creatures get a walk, and snake-like and water creatures a "march". Its docs list no facial animation or lip sync. Only the user can top up Tripo credits, because they pay |
| Well-scoped ticket that ends in a PR | Devin | Codex | Low-medium: vendor numbers only |
| Sound effects, voice-over, music, sound for intros and cut scenes | ElevenLabs, through the elevenlabs skill. The user said: "I have elven labs for that and it can use whatever else it needs for sound, music voices, intros, cut scenes and etc. just ask if we don't have a paid plan for it" | Whatever else the job needs ("it can use whatever else it needs"); if it needs a paid plan the user doesn't have, ask first ("just ask if we don't have a paid plan for it"). Also on this Mac, all untested, terms for game use not checked: Codex's installed Higgsfield plugin (its docs list music, sound effects and voice; it spends Higgsfield credits, and Codex's log shows it failing with "Auth required" on 2026-10-17 and 2026-10-18); Grok's video tool `reference_to_video`, whose subjects can speak in preset voices (for example "ara", "eve", "leo" and "rex"; Grok says they are the same voices as xAI's text-to-speech API, and an unknown name fails with the full list); speech and sound effects from the Kimi desktop app (`/Applications/Kimi.app` has `generate_speech`, `generate_sound_effects` and `get_available_voices` tools); music from Lyria in the Gemini desktop app. The Kimi and Gemini apps are desktop apps, so use them through computer use. Other tools on this Mac: `say -o FILE.aiff "text"` (computer speech, 184 voices); iMovie's sound-effect and theme-music libraries (terms for game use not checked); code a helper writes (Python 3 is installed); `avconvert -p PresetAppleM4A -s IN -o OUT.m4a` saves the sound of a file or video as .m4a. Not on this Mac: CC0 sound libraries, a human voice actor. For a new tool, subscription or money, come back to the user ("when you need a new tool, subscription or money to do your job") | Medium: ElevenLabs is signed in on the Pro plan, and its plan check worked (10-25). Making audio is untested |

Visuals note: the user said "Remember you claude are the best at visuals and graphics" (2026-10-28). Claude (you, your subagents or Claude helpers) leads visual and graphics work: art direction, the look and lighting, shaders and rendering, UI visuals, screenshot critique. Other AIs give second opinions; image tools make raster drafts that you direct.

Game work note: most of the coding evidence below comes from web-development and terminal benchmarks; only Opus has a game-development score (GameDevBench). Once a game's engine is chosen, re-rank helpers for engine code (for example Unity C# or Godot) from the track record at the end of this file.

## Why (sources, all dated 2026)

- Opus 5.5: #1 WebDev Arena 1807 (benchleader.com, 10-25), #1 Terminal-Bench 4 65.2% (vals.ai, 10-24), #1 GameDevBench 70.6% (benchlm.ai, 10-13).
- Codex GPT-6 Astra: #2 WebDev 1774; ScreenSpot-Pro 92.7% and BrowseComp 91.5% (vendor, via vellum.ai, 9-3). Reviewers rate its UI taste below Claude's. GPT-6.1 Sol is close but cheaper and lower; Astra is the top model, so always use Astra.
- Gemini 4 Argon: #2 Vibe Code 91.9%, #7 Terminal-Bench 57.6% (vals.ai, 10-24). It tends to decline rather than guess.
- Kimi K3.1 Pro: #3 Terminal-Bench 63.6% at about a third of Opus's cost (vals.ai, 10-24). Released 10-23.
- Grok 4.7: 28.8% Terminal-Bench (#22) and #18 WebDev (artificialanalysis.ai and the-decoder.com, 9-21), the weakest coder here, so pick it last for code that ships.
- Images: LMArena text-to-image (10-07) ranks GPT-Image-2.5 #1, Grok Imagine #4, Nano Banana 2.1 #6. Codex's tool is confirmed only on Images 2.0, not 2.5, and its image turns use quota 3-5x faster. Gemini's Nano Banana 2 API reportedly retires 10-29, so agy's image tool may change.
- Creative writing: the boards disagree (EQ-Bench: Astra #1, Opus #7; LMArena, 9-29: Opus #1).
- Devin: vendor numbers only. Its account showed a -$0.10 overage balance on 10-25.

## Commands

Tested 2026-10-25 at each tool's top model and level with "Reply with exactly: OK" (each replied OK):
```
$N ai-accounts claude 1 -p "PROMPT" --model claude-opus-5-5 --effort max --output-format json < /dev/null
$N ai-accounts codex 1 exec -m gpt-6-astra -c model_reasoning_effort=ultra -s read-only --skip-git-repo-check "PROMPT" < /dev/null
$N ai-accounts grok 1 -p "PROMPT" --model grok-4.7 --effort xhigh --output-format json < /dev/null
$N ai-accounts kimi 1 -p "PROMPT" -m kimi-code/k3.1-pro --output-format stream-json < /dev/null
$N ai-accounts gemini 1 -p "PROMPT" --model gemini-4-argon-high --output-format json < /dev/null
$N ai-accounts devin 1 -p "PROMPT" --model claude-opus-5-5-max --respect-workspace-trust false < /dev/null
```

Working forms. They add a folder, a permission mode and output files. Every flag is in that tool's `--help` (checked 10-25), but these exact lines are untested. Any signed-in account N works in place of 1 (Gemini has only account 1):
```
# Claude helper: account 1 shares your own account. Always Opus 5.5 at max (the user's choice; never Sonnet or Fable).
cd DIR && $N ai-accounts claude 1 -p "PROMPT" --model claude-opus-5-5 --effort max --permission-mode acceptEdits --output-format json < /dev/null
# Codex: edits inside DIR, final message saved to OUT.md
$N ai-accounts codex 1 exec -m gpt-6-astra -c model_reasoning_effort=ultra -C DIR -s workspace-write --skip-git-repo-check -o OUT.md --json "PROMPT" < /dev/null
# Codex with web search: --search goes BEFORE exec ("exec --search" is rejected). Search itself untested.
$N ai-accounts codex 1 --search exec -m gpt-6-astra -c model_reasoning_effort=ultra -s read-only --skip-git-repo-check -o OUT.md --json "PROMPT" < /dev/null
# Grok: xhigh is its highest level ("max" is rejected).
$N ai-accounts grok 1 -p "PROMPT" --model grok-4.7 --effort xhigh --cwd DIR --permission-mode acceptEdits --output-format json < /dev/null
# Kimi: K3.1 Pro runs at max because ~/.kimi-code/config.toml sets default_effort = "max" for it twice: in its [models."kimi-code/k3.1-pro"] section (Claude changed Kimi's own "high" there on 10-25; Kimi writes its own value back when it signs in or opens interactively) and in [models."kimi-code/k3.1-pro".overrides], which wins over that section (tested 10-25) and which Kimi's code keeps when it rewrites the section (untested).
# A new account (~/.kimi-rg-N) starts with Kimi's values, so after it signs in and before its first run, set default_effort = "max" in both places in its config.toml: change Kimi's own line in the section (a second default_effort line there is invalid TOML) and add the .overrides table.
# After each run, check that the newest sessions/*/session_*/logs/kimi-code.log in that account's folder says thinkingEffort=max. If it doesn't, fix that account's config.toml: put back both default_effort = "max" lines, and look for an effort line in its [thinking] table, which beats both (interactive Kimi writes one when someone picks a level there, or when Kimi's servers recommend a level for its default model); delete that line or set it to "max".
# Kimi's default model is a different one, so always pass -m. Every -p run is in Kimi's "Never Ask" mode: it never asks and has no sandbox, so use it only in a throwaway folder or the helper's own git branch. -p refuses --auto, --plan and --yolo.
cd DIR && $N ai-accounts kimi 1 -p "PROMPT" -m kimi-code/k3.1-pro --output-format stream-json < /dev/null
# Gemini (agy, account 1 only). Name the model: agy also runs Claude and GPT models. "-high" is Argon's top level; adding --effort is rejected.
cd DIR && $N ai-accounts gemini 1 -p "PROMPT" --model gemini-4-argon-high --mode accept-edits --output-format json < /dev/null
# Devin: always use -p (bare words open Devin Desktop). Without --respect-workspace-trust false it refuses to run ("untrusted workspace"). --cloud runs it in Devin's cloud instead.
cd DIR && $N ai-accounts devin 1 -p "PROMPT" --model claude-opus-5-5-max --permission-mode accept-edits --respect-workspace-trust false --export OUT.md < /dev/null
```

## Connector switches (tested 2026-10-26)

Helpers load connectors that can publish, send, spend or reach local servers unless switched off for the run. Switch them off every time; never change the apps' own settings for it. The exact tested commands are in `~/Code/nerdy-games/aetherwild/docs/runbooks/helpers.md`.
- Codex: 8 MCP servers and 45 plugins on (Gmail, Outlook, Google Drive, GitHub, Vercel, Figma, Finances and more). `-c plugins.NAME.enabled=false` doesn't turn off the remote ones; `--disable plugins --disable remote_plugin` turns off every plugin. MCP servers each need `-c mcp_servers.NAME.enabled=false`, but a switch for a server a plugin brings (cua_repl, codex_app) makes Codex refuse to start ("invalid transport"). `~/Code/nerdy-games/aetherwild/tools/helpers/codex-off.py` prints the full set and checks with Codex that nothing is left on.
- Claude helper: `ENABLE_CLAUDEAI_MCP_SERVERS=false`, `--strict-mcp-config`, `--disable-slash-commands` (no skills), and `--disallowedTools "Artifact ArtifactComments ArtifactData PushNotification RemoteTrigger SendMessage ListAgents CronCreate CronDelete CronList ScheduleWakeup DesignSync Workflow"`.
- Grok reads Claude's settings: `~/.claude.json`'s MCP servers (Tripo and Blender included), Claude's skills and hooks. Run it with `GROK_CLAUDE_MCPS_ENABLED=false GROK_CURSOR_MCPS_ENABLED=false GROK_CLAUDE_SKILLS_ENABLED=false GROK_CLAUDE_HOOKS_ENABLED=false`. `grok inspect` shows what it loads.
- Devin reads Claude's settings too. A `.devin/config.json` in its working folder with `{"read_config_from": {"claude": false, "cursor": false, "windsurf": false, "copilot": false, "opencode": false, "zed": false}}` stops that; `devin mcp list` run in that folder shows what's left.
- Gemini (agy) and Kimi: none found.
- Until Xcode's license is accepted on this Mac, start every helper with `DEVELOPER_DIR=/Library/Developer/CommandLineTools` in its environment. Without it, a helper's plain `git` fails on the license, and the workarounds need an approval nobody can give (seen with a Claude helper 2026-10-26; with it, its `git log` and `git status` ran with nothing refused).
- In edit-only modes, a headless Grok stops the whole run at the first action that needs approval (even writing a new file: give it `--allow "Write(DIR/**)" --allow "Edit(DIR/**)"`), and Devin ends its run at the first refusal. Tell edit-only helpers to use only their file tools.

Helpers that must run builds or tests on their own. Headless runs can't ask anyone, so a blocked command just fails. All untested headless:
- Codex `-s workspace-write` already runs commands inside DIR.
- Kimi: `-p` alone already runs everything (Never Ask mode, no sandbox).
- Claude and Grok: `--permission-mode auto` instead of `acceptEdits`.
- Gemini: `--mode auto` instead of `accept-edits`.
- Devin: `--permission-mode smart` instead of `accept-edits` (it also auto-runs actions a fast model judges safe). Package installs, `rm`, `sudo` and git commands that change the repo, such as `git commit`, still need approval, so they fail. Devin's `auto` is its read-only default, unlike Claude's and Grok's `auto`.
- If Claude's `auto` mode isn't available, keep `acceptEdits` and add `--allowedTools` naming the exact build and test commands.

## Reviews and long prompts

- Read-only (all untested headless): Grok `--permission-mode plan`, Codex `-s read-only`, Gemini `--mode plan`, Devin's default mode (it auto-approves only read-only tools). Claude's `plan` mode is not read-only here: while auto mode is available, it also runs the commands auto mode's checker approves. For a read-only Claude helper, use `--permission-mode default`: in a headless run nobody can approve edits or commands, so they fail (a built-in set of read-only commands still runs). Kimi has no read-only headless mode (`-p` refuses `--plan`), so give it a throwaway copy.
- Long prompts: save to `~/ai-runs/JOB/prompt.md`. Grok and Devin take `--prompt-file FILE`. Codex: use `-` as the prompt and `< FILE` instead of `< /dev/null`. Claude, Kimi and Gemini: `-p "$(cat FILE)"`.
- Writing helpers: ask for sections under about 2,500 words each.

## Results

- Claude: one JSON object; the answer is in `result`. Its `total_cost_usd` is probably a list price counted against the Max plan, not a bill (unverified).
- Gemini: one JSON object; the answer is in `response`.
- Codex: JSON lines on stdout; the final message is in the `-o` file.
- Grok: clean plain text, or `json`.
- Kimi: text mode adds a "• " bullet and puts its thinking on stderr. Parse `stream-json`.
- Devin: text only; `--export` saves the conversation.
- Structured output: Claude, Grok and Gemini take `--json-schema`; Codex takes `--output-schema`.

## Long runs

```
J=~/ai-runs/JOB; mkdir -p $J
(cd DIR && nohup $N ai-accounts codex 1 exec ... < /dev/null > $J/log 2>&1 & echo $! > $J/pid)
J=~/ai-runs/JOB; kill -0 $(cat $J/pid) && tail -20 $J/log      # in a later call: still running? last lines
J=~/ai-runs/JOB; pkill -P $(cat $J/pid); kill $(cat $J/pid)    # in a later call: stop it (for Codex, Grok, Kimi and Devin the wrapper runs the tool as a child)
```
macOS has no `timeout`. For a time limit, watch the job with Monitor and stop it by PID when time is up. Don't wrap a run in `perl -e 'alarm ...'`: for Codex, Grok, Kimi and Devin it kills only the wrapper and leaves the tool running. Gemini also has `--print-timeout`.

## Gotchas

- Grok is slow: about 30 s even for "OK". Kimi is fastest (about 3 s).
- Codex reads stdin whenever it isn't a terminal, so always give it `< /dev/null` or `< FILE`.
- Codex prints an "AuthRequired" error for an MCP server at mcp.getclera.com on every run. It is harmless.
- Codex refuses to run outside a trusted folder or git repo without `--skip-git-repo-check`.
- agy rejects `--effort` together with a `-high` model, and Argon has no level above high (tested 2026-10-25). Use `--model gemini-4-argon-high` with no `--effort`.
- Kimi has no effort flag: K3.1 Pro's level is `default_effort = "max"` in `~/.kimi-code/config.toml`. Devin's level is part of the model name (`claude-opus-5-5-max`). Grok's top level is `xhigh`; it rejects `max`. Devin has no output-format flag. Kimi's `-p` refuses `--auto`, `--plan` and `-y`/`--yolo` ("Cannot combine --prompt with ...").
- Claude helpers sometimes edit outside their folder, so give strict file ownership.
- `pgrep -f` and `pkill -f` match unrelated processes. Stop jobs by their saved PID.
- On 2026-10-25 only account 1 of each tool was signed in. `status` shows the current picture.
- `claude 1` helpers load your skills, this one included. Keep SKILL.md's closing line ("Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 ...") in every prompt. `--disable-slash-commands` turns all skills off for a helper (untested).
- If a helper's setup breaks, switch to a backup AI and mention it in your next update. To repair it yourself, run `nerdy ai-accounts doctor`, then follow the repair steps that `nerdy ai-accounts doctor --print-prompt` prints (they include NerdyFarm's rules: never print tokens or credential files, never sign an account in or out, never delete an account folder). `doctor --fix` starts a separate Claude or Codex only in a real terminal. From your Bash tool it says "Not a terminal, so no agent was started" and prints the same repair prompt.
- In your own shell, `doctor` prints a FAIL line saying "`nerdy` is not on PATH". That is expected: nerdy isn't on your PATH, so call it by its full path.

## Track record

One line each: date, AI, job, what happened.
- 2026-10-26, Codex (gpt-6-astra, ultra): independent review of the Aetherwild plan. Strong: it caught an impossible download target (20 MB in 20 s at 7.2 Mbps) and builders judging their own engines.
- 2026-10-26, Gemini (gemini-4-argon-high) and Grok (4.7, xhigh): plan reviews in read-only mode first failed when they tried to open the attached file; both worked once the text was pasted into the prompt. In read-only mode, put the material in the prompt itself.
- 2026-10-26, Kimi (k3.1-pro, max): a trivial headless job inside the studio's sandbox (`~/Code/nerdy-games/aetherwild/tools/sandbox/run.sh`, running `~/.kimi-code/bin/kimi` directly; run.sh sets KIMI_CODE_HOME). Worked: it did the job, reported each result exactly, and its log said thinkingEffort=max.
- 2026-10-26, Codex (gpt-6-astra, ultra): read-only review of the Aetherwild slice contract (17 findings, 14 of them S1; about 11 minutes) and of its check's code (11 findings, each with a concrete way to make the check pass something wrong; about 8 minutes). Strongest of the reviewers on saved state, edge cases and test gaps.
- 2026-10-26, Gemini (gemini-4-argon-high, plan mode, material in the prompt): the same contract review, 18 findings in about 10 minutes. Strong on how a six-year-old could pass without the math (a coin-flip true/false, overloading a machine).
- 2026-10-26, Grok (4.7, xhigh, plan mode, material in the prompt): the same review, 15 findings in about 19 minutes. Its JSON `text` holds its earlier drafts too: read the last one, which ends with its verdict.
- 2026-10-26, Codex: per-run plugin switches work only unquoted (`-c plugins.unified-computer-use@openai-bundled.enabled=false`); the quoted form left computer use on. Its built-in image generation works in a headless read-only run with every other tool off: two concept images, both usable.
- 2026-10-26, all helpers: a trivial job (read the slice contract, write a three-line file) in their own clones with connectors off. Codex, Claude, Gemini: right first time. Devin: right on the second run (the first ended at a refused `git status`). Grok: right on the third (its first two were cancelled by a refused command, then a refused new-file write). Claude was the only one to notice that `smoke/claude.md` is `CLAUDE.md` on this Mac's case-blind disk.
- 2026-10-26, Claude helper (read-only, no memory of the work): picked Aetherwild up from NEXT.md in 8 minutes, named the right next action, and found 9 real gaps in the docs and checks, among them that helper commits could reach main without the key check. Good for cold-start audits.
- 2026-10-26, Codex (gpt-6-astra, ultra, read-only): three reviews of Aetherwild's commit and push check. First 15 findings (7 S1) in about 9 minutes, then 9 more in the fixes (7 S1) in about 11, then 9 more (5 S1) in about 10. Every finding was real when tested, and it checked git and git-lfs's own source to back them. Best for adversarial reviews of security code; give it the previous findings and the diff each round.
- 2026-10-26, Gemini (gemini-4-argon-high, plan mode, code in the prompt): two reviews of the same check stalled with repeated 5-minute "stream idle timeout" errors; the first was stopped after 34 minutes with no answer, and the second was still retrying after 45. For long code reviews, use Codex, or give Gemini a shorter excerpt.
- 2026-10-26, Gemini (gemini-4-argon-high, plan mode, code in the prompt): the second stalled review of the commit and push check never answered: 6 "stream idle timeout" errors, then the 1-hour print timeout, with no output. Two failures on long code reviews: use Codex for those.
- 2026-10-26, Codex (gpt-6-astra, ultra, read-only): a fourth review of the commit and push check, 5 findings (1 S1) in about 9 minutes, all real when tested; the S1 was confirmed with genuine Blender 5.2 files. The user then stopped work on the check ("That seems like a waste of time and resources"): for side tooling, one review round is enough.
- 2026-10-28, Codex (gpt-6-astra, ultra, read-only, connectors off): second rater on 20 worksheet difficulty digests against a written rubric, one JSON file per sheet. All 20 files were valid. It matched the Opus raters closely on scores (sheet scores rank-correlated 0.87, item scores 0.80, same label on 70% of sheets) but scored 0.16 higher on average and flagged about 3 times as many items (139 against 49), mostly "gives away the answer" (81 against 15). Good as a second scorer; treat its flags as a wide net to check, not as findings.
- 2026-10-28, Claude subagents (Opus 5.5, max): 101 worksheets rated blind in groups of 5 to 8, every file valid at the first check. Two anchor sheets re-rated 8 and 9 times varied by only 0.09 and 0.18 on the 1-5 sheet score, but their labels still split across the Easy/Medium line. Reliable for rubric scoring; put label cutoffs away from where anchors cluster.
- 2026-10-28, Kimi (k3.1-pro, sandbox, its own reading-game clone): moved 25 files of World 01 timers onto game time. Every line the lead reviewed was right, and all 26 beats passed. Excellent on a large mechanical job with a clear audit table.
- 2026-10-28, Devin (claude-opus-5-5-max, smart mode, print run): a refused `sed -i` command ended the whole print run partway through the job. Resuming the conversation with `devin -r SESSION -p "..."` and a message saying to edit only with its file tool worked. Its session id is in the `--export` JSON (`devin list` is interactive).
- 2026-10-28, Grok (4.7, xhigh, plan mode): the first ideas run was cancelled when it ran `python3` to count words, and its 21k-word prompt had been cut in the middle. Rerun with the material as files in its own folder, a short prompt, "no commands, estimate word counts": a strong story-and-characters section in about 10 minutes.
- 2026-10-28, Gemini (gemini-4-argon-high, plan mode, no code access): its puzzle audit had the right overall verdict but was wrong about hints in most beats; three Opus checkers caught it. Its beat-by-beat puzzle plan cited real file lines but often contradicted them (wrong counts, invented characters and details). Use it for ideas, then check every specific against the code.
- 2026-10-28, Codex (gpt-6-astra, ultra, read-only, connectors off): three reviews for reading-game's ideas round (the puzzle plan against the code, and two "what could break" passes). Each took 8 to 10 minutes, cited file:line, and caught contradictions none of the directors saw. The best reviewer on the team for code-grounded checks.
- 2026-10-28, Claude subagent (Opus 5.5, max) as art director: a look section built from screenshots and code in about 26 minutes. It found that World 01 had switched off the slice's systems (it wasn't short on props), and compared Grassworks with the game's own grass feature by feature. The user had said "Remember you claude are the best at visuals and graphics".
- 2026-10-28, Codex: at the weekly limit, headless runs kept going on the account's Codex credit balance (pay-as-you-go), about 84 credits in 10 minutes of card painting. The account's free full reset was redeemed headlessly through Codex's own client protocol, as the TUI's "Redeem reset" does: `codex app-server` JSON-RPC `account/rateLimits/read` lists `rateLimitResetCredits.credits`, then `account/rateLimitResetCredit/consume` with `{creditId, idempotencyKey}` answered `{"outcome":"reset"}`, and usage read 0% a minute later. No token or credential file is touched. Script: the lead's scratchpad `codex-reset/consume.mjs` (2026-10-28 session).
- 2026-10-28, Gemini (gemini-4-argon-high) as screenshot reviewer for the worksheets final review: failed three times. In plan mode its file commands were auto-denied and it returned nothing (twice); `--mode auto` isn't available on this account. The third run, in default mode, started its own sub-agents and its headless turn ended before they reported, so it returned only "waiting for subagents". For screenshot critique use a Claude Opus subagent instead.
- 2026-10-28, worksheets final review: Codex (18 code-grounded findings with file:line, nearly all confirmed), Grok (18 game-feel findings from the stills, good on what kids see, about half design changes) and Kimi (14 consistency findings in a throwaway copy, all checkable, 4 repeats of Codex) all finished cleanly in 10 to 20 minutes.
- 2026-10-29, Codex (gpt-6-astra, ultra, workspace-write, connectors off): made 126 test-only or own-file exports private across 77 TSE files in 10 minutes, moving separate concerns into sibling modules the runtime imports. A line-by-line check found only moves plus import changes; every dropped test case was still covered through the public functions. It also caught a type error in a file it was told not to touch, and left that file alone. Reliable for large mechanical refactors with a precise brief.
- 2026-10-27, kit review for Aetherwild's M1 build-off (two kit files, about 3,000 lines), every finding checked by three Opus verifiers: Codex (gpt-6-astra, ultra, read-only) had 10 of 20 findings confirmed, its rejected ones mostly faithful readings of points the contract leaves open. A fresh Claude red team (Opus 5.5, max) had 11 of 13 confirmed. Gemini (gemini-4-argon-high, plan mode, files only) had 6 of 14 confirmed, and three of its findings quoted kit lines that don't exist (made-up quotes of the gate table): check every Gemini quote against the file before acting on it. Its first run ended with an empty answer when plan mode refused a command its prompt had invited, so tell it to read files only.
- 2026-10-30, Gemini (gemini-4-argon-high, accept-edits, 9 MB 960x540 preview, about 10 minutes) as video reviewer for the worksheets demo: it watched and heard the whole 4:27 video and returned 19 timestamped findings. Every edit finding checked out (mid-word cuts, silent gaps before the first tap, captions that didn't match the screen), and it caught a real product bug a contact sheet can't show: the mascot's hello and question 1's read-aloud play at the same time (confirmed by matching the recording against both source clips). Its judgments about voices were wrong, though: it called the read-aloud a different narrator than the hero, but both use the same ElevenLabs voice ID. Good at time-coded audio and visual review of video; check its claims about who is speaking against the data.
- 2026-11-01, Devin (claude-opus-5-5-max, smart mode) building Aetherwild's world checker in headless Blender: three runs each ended at one refused command (a chained `git config`/hooks read; `bash` of a script it had just written; a Blender call with `> log 2>&1; echo "exit $?"`). The work itself was good (12 of 13 test cases passed as left), but a long build-and-test job in smart mode is likely to hit a refusal: prefer Kimi in the sandbox for Blender build-and-test loops.
- 2026-11-01, Gemini (gemini-4-argon-high, plan mode) code review of that checker: ended in 13 s with an empty answer after its first shell command was refused, although the prompt didn't invite commands. Its review prompts must say "read files only" outright, and long code reviews still go elsewhere.
- 2026-11-01, Grok (4.7, xhigh, plan mode, `--cwd` in the clone, read files only) reviewed the same checker (about 3,500 lines) in about 55 minutes for $1.16: 9 S1 and 13 S2/S3 findings with file and line, most matching Kimi's reproductions.
- 2026-11-01, Kimi (K3.1 Pro, sandbox, its own copy, allowed to run headless Blender) reviewed the same checker in about 50 minutes and reproduced 9 false passes end to end with scenes and exact commands (a floating crate, a destination reached through a wall, inverted-normal containment, a hinge contact hiding a latch hit). Blender 5.2 runs inside the sandbox. The best reviewer so far for tools that can be tested by running them.
- 2026-11-01, Devin (claude-opus-5-5-max, smart mode, under the studio's `devin-loop.py`) built Aetherwild's motion proof (Auto-Rig Pro retarget and IK fit of a ladder climb, about 3,700 lines of Blender scripts) in 1 h 35 min, with one refused command that the loop resumed past. Its report was honest, but its own check kept only each clip's worst frame: the lead's separate check found 249 clipping runs where Devin's showed six. Give builders an independent referee check.
- 2026-11-01, Gemini (gemini-4-argon-high, accept-edits, file tools only) reviewed the same climb's videos and contact sheets: it was right, with frame numbers, about the real problems (no hand holding at the roof, the body folded at the edge, cramped arms), but it called several measured contacts floating or clipping, because Workbench renders have no contact shadows. Check its contact claims against measurements, and give it renders that show contact.
- 2026-11-01, Grok (4.7, xhigh, plan mode, read files only) reviewed the same scripts' code in about 23 minutes for $1.90: no S1, 7 S2 and 9 S3, each with file and line. The lead confirmed 6 of the 7 S2s; the other was wrong (it took the standard swing-twist twist angle for a formula that lets bend leak in).
- 2026-11-02, Grok (4.7, xhigh, plan mode, read files only) re-reviewed the 6,200-line world checker after four fix rounds in about 21 minutes for $1.34: a verdict with file and line for each of 35 earlier findings, 17 new ones and a list of planted fixes no test case would catch. The lead confirmed its 3 S1s in the code. Several of its suggested fixes were wrong and would have brought in new false results (require every mesh shell to be positive, which fails hollow objects; keep every downward patch as a foot, which turns tabletop undersides into feet; take the lowest support face, which reads the lower shelf of a shelf unit), so rule on its fixes, not only its findings.
- 2026-11-02, Codex (gpt-6-astra, ultra, read-only, connectors off) reviewed the world checker's fifth fix round against the one before in about 12 minutes: a verdict with file and line on each of 24 items (5 done, 19 partly done), 10 new S1s each traced through the code to a concrete counterexample scene, a table of test cases that stay green for the wrong reason, and the README lines the code contradicts. It ran nothing. The lead checked three of the S1s in the code and each was exact. The deepest review of that checker so far, and fast.
- 2026-11-02, Grok (4.7, xhigh, plan mode, read files only) reviewed the climb tools' fourth round (support measures on the skin, R1 to R4, enclosure, wrists): 2 S1 and 8 S2 with file and line, and every one held when the lead checked the code, among them a vertical scale applied twice that explained a 724 mm miss. Its suggested fixes were sound this time.
- 2026-11-02, Gemini (gemini-4-argon-high, file tools only) reviewed the climb's fourth-round videos, strips and close-ups with frame numbers: most claims held against the measured data, two were refuted by it (a four-rung step that was three single steps, a boot slide of 0.0 mm), and one of the refuted ones exposed a real disagreement between two of the tools' depth measures. Worth running for the frames it points at; check each claim against the numbers.
- 2026-11-02, Gemini (gemini-4-argon-high, file tools only) reviewed the climb's fifth-round videos, strips, key-pose sheets and close-ups in about 9 minutes: its top-clip findings all matched the measured failures, and its pick between two ways to do the top came with reasons the lead had reached from the motion data. It misread the close-ups' contact labels as face distances (0.0-0.1 mm where the face measure gives 35 mm or more) and overstated a lean and an end pose, so check its numbers against the labels' meaning; it caught a head craned back on the smaller character that no measure covered.
- 2026-11-02, Grok (4.7, xhigh, plan mode, read files only) reviewed the climb tools' fifth round in 21 turns for about $2.54: no S1 and 7 S2s with file and line, and all 7 held when the lead checked the code (among them a foot stance that passes on one boot vertex, and a fit whose hold rule reads tags, not the measured supports). Its call for the top, rails above the roof because the solver can't move what fails, matched Gemini's and the lead's. One label was off: it called the grip's across-the-fist test the rung foot's 70 mm knuckle gate.
- 2026-11-03, Devin (claude-opus-5-5-max, smart mode, under the studio's `devin-loop.py`) on the climb's round 8: its first message was refused by the model provider's content filter ("refused by Anthropic's content policy", not retryable), and resuming the same session went through. Then its weekly quota ran out at 03:15, 2 h 47 min into the round, with the code written and the development runs done but not the final runs (`resource_exhausted`; resets Nov 8 at 3:00 AM). On-demand usage or auto-reload (app.devin.ai/settings/usage) is the user's to turn on. Check `nerdy ai-accounts status devin` before a long Devin job.
