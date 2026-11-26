---
name: tripo-blender
description: Make 3D models with Tripo AI and put them into the user's Blender. Use when the user asks to make, generate, texture, rig or change a 3D model, or to do anything in Blender. Also use to save, find, back up or reuse Tripo results, or when a Tripo task id no longer works - from 2026-12-01 Tripo deletes API results after seven days, and scripts/tripo_archive.py keeps a copy of every job. Generates with the "tripo" connector (tripo_make) and works inside Blender with the "blender" connector.
---

# Tripo + Blender

Use plain words, do the work yourself, and when the user must click something, give exact click steps.
- A direct request for a model counts as approved: make it, import it, and show the preview in your reply. If its quality is still open, ask once first (see Quality).
- During an approved plan (for Nerdy Games, see `~/Code/nerdy-games/CLAUDE.md`), don't stop to ask. Check results yourself and show highlights in your updates. Come back to the user only in the cases they listed: "when a MAJOR issues comes up, OR a Major decision that needs clarity", or "when you need a new tool, subscription or money to do your job".

## Make a model

1. Generate with the `tripo` connector's `tripo_make`.
   - `input`: a text description (up to 1,024 characters), the absolute path or URL of a reference image, the absolute path or URL of a model file (GLB, GLTF, FBX, OBJ or STL) to texture, rig or convert, or an existing task id. A model file or a task id needs processing steps, from `then` (for example `"texture,rig"`) or from a preset that has steps (`game-pc`, `game-mobile`, `print`, `ar-web` or `anim`; `film` and `toy` have none). With neither, a task id is refused and a model file is only imported.
   - `model`: leave it unset for the default, tripo-v3.1 (with no `model` and no preset, Tripo switches a text prompt that mentions "low poly" or "voxel" to tripo-p1; pass `model: "tripo-v3.1"` to keep v3.1). `tripo-p1` makes low-poly. For quad topology, use `scenario: "film"` (tripo-v3.1, detailed geometry and textures, FBX, one extra HD credit). For P2 quads (a preview model), pass `model: "tripo-p2"` together with `scenario: "film"`: a model you pass replaces the preset's model and keeps its other settings, except that P2 doesn't support detailed geometry, so Tripo drops it with a warning; quads and detailed textures stay (untested).
   - `scenario`: a production preset. It sets the model, the texture settings and the steps after generation. Pick the one that fits what the user or the game's approved plan says, and the quality (see Quality); with none, leave it unset.
     - `game-pc`: tripo-v3.1, detailed PBR textures, converted to FBX.
     - `game-mobile`: switches to tripo-p1, 15,000 faces, standard textures, converted to FBX with 2048 textures.
     - With either game preset, only the FBX file is downloaded, not a GLB.
     - `film`: tripo-v3.1 with quads and detailed geometry and textures, as FBX, for one extra HD credit.
     - `anim`, for characters: checks the model can be rigged, rigs it with Tripo's own bone names (GLB), and adds idle and walk. Four-, six- and eight-legged creatures get only a walk, snake-like and water creatures a "march", and birds only a rig.
       - A `then` holds only one `retarget` step, with one animation (Tripo's own checker refuses a second). For Unity's humanoid system, use `then: "rig-check,rig:spec=unity,retarget:preset:idle"` (untested). `spec=unreal` and `spec=mixamo` also exist. For each further animation, call `tripo_make` again with `input` set to the rig step's task id (the `chain` entry of type `animate_rig` in the first result) and `then: "retarget:preset:walk"` (untested). This works only within seven days of the rig (see Keep every result).
       - Ready-made two-legged animations on the default rig (v3.0): idle, walk, run, jump, climb, dive, fall, hurt, shoot, slash and turn (`preset:NAME`). The older rig v1.0 (`rig:model=rig-v1.0`, two-legged only) has 90+ more, named `preset:biped:NAME`: dances, swimming, sitting, waving, cheering, laughing, sports and fighting moves. Tripo's full list is in `/Users/tony.guillaro/.local/share/fnm/node-versions/v22.18.0/installation/lib/node_modules/tripo-cli/skill/commands/process.md`. `spec=unity`, `spec=unreal`, `spec=actorcore` and `spec=vrm` need rig v3.0.
       - Check one rig in the engine before a batch.
       - Proven on Riverheart's lead character through the tripo CLI (2026-11-24, `~/ai-runs/riverheart/art/giant/anim/scripts/tripo_rig.sh`, its `tripo/run.log`, tasks 40e5f7d9, 8c7b5e5d, 7133249f):
         - `anim check` cost 0 credits and `anim rig MODEL --rig-type biped` 25, and one `anim retarget RIG_TASK --animation preset:idle preset:walk --animate-in-place` call made both clips for 20. So the CLI's retarget takes two animations in one call, which a `then` doesn't.
         - The biped rig had 78 joints, and 27 of them move no skin: every twist bone, the elbow and knee share bones, the eyes, FacialBone, Hip and BoneRoot. A twist bone does nothing until it is weighted (character-rigging, `twist_weights.py`; found with its `glb_skin_report.py`, 2026-11-26).
         - The stock walk held each foot about 25.7 degrees toes-up and 12 to 13 mm under the ground, and the stock idle and walk stood the character 13 cm and 2 cm off its own origin (`~/ai-runs/riverheart/assets/giant/ANIM.md`). Check every stock clip with character-rigging's `foot_check.py` and fix it as character-motion step 3 says.
     - `print`: no texture, converted to STL with a flat bottom. `ar-web`: reduced to 20,000 faces and converted to USDZ. `toy`: tripo-p1 with 20,000 faces.
   - Quality: with no preset, Tripo uses its standard geometry and textures (texture model v3.0). Higher: `game-pc` (detailed textures), `film` (detailed geometry and textures, with quads), or a later `texture` step at a higher tier, such as `then: "texture:extreme,model=v3.5-20260815"` (8K textures from Tripo's latest texture model, extra credits; untested). Use what the user or the game's approved plan says. Where nothing more specific says, the user's answer of 2026-10-25 applies: "top quality for the given platform, system and for the things that matter (I.e. Characters, interactive objects, interactive building, etc.)". If a case comes up that their words don't settle, ask the user once, with your recommendation, and record their answer in their words: for a Nerdy Games game, in `~/Code/nerdy-games/docs/decisions.md` or the game's own folder; for one-off requests, in this skill file.
   - `then` replaces the scenario's steps after generation; its model and texture settings stay. Examples: `"texture"`, `"rig"`, `"convert:fbx"`.
     - FBX suits Unity and Unreal.
     - For Godot, Three.js or PlayCanvas, add `then: "convert:gltf"` to the game preset. Without a preset, Tripo's own output is already GLB. For game-mobile, `"convert:gltf,texture_size=2048"` keeps the 2048 textures (untested).
   - `output_dir` must be an absolute path. `~` is not expanded.
     - For a Nerdy Games game, use the raw 3D folder the game's plan or `CLAUDE.md` names. If none is named yet, use `/Users/tony.guillaro/Code/nerdy-games/<game>/art/3d/source/tripo` (create it).
     - For one-off requests, use `/Users/tony.guillaro/Documents/Tripo Models`.
     - Files land in `<output_dir>/tripo-out/<name>-<id>/`. The tripo CLI's `-o DIR` does the same, so give it the parent folder: Riverheart's `-o .../tripo/tripo-out` saved into `.../tripo-out/tripo-out/giant-rig-8c7b5e5d/` (`run.log`, 2026-11-24).
   - The call waits until the model is done, usually 1–5 minutes.
   - Read the returned `preview` image yourself before you import.
   - Then run the archive sync in Keep every result, below: Tripo deletes API results after seven days, and `tripo_make` doesn't download a chain's earlier steps.
2. Credits. Every model uses Tripo API credits; the user said there are no limits on spending.
   - Check `tripo_balance` before a batch and after it, and report what it used.
   - When the credits run out or won't cover the next job, ask the user to top up, because they pay ("when you need a new tool, subscription or money to do your job"); `tripo topup` in a terminal opens the billing page. Never top up yourself.
   - `tripo_make` can't spend Tripo Studio (website) credits: Studio and the API are separate wallets.
3. Put it in Blender with the `blender` connector.
   - Call `get_scene_info` first to check that Blender is answering.
   - Import the local file with `execute_blender_code`, by file type:
     - `.glb` or `.gltf`: `bpy.ops.import_scene.gltf(filepath=r"<file>", merge_vertices=True)`.
     - `.fbx`: `bpy.ops.import_scene.fbx(filepath=r"<file>")`. If Blender says that operator doesn't exist, use `bpy.ops.wm.fbx_import(filepath=r"<file>")`.
     - `.obj`: `bpy.ops.wm.obj_import(filepath=r"<file>")`. `.usdz`: `bpy.ops.wm.usd_import(filepath=r"<file>")`.
     - `.zip`: unzip it into its own folder first, then import the model file inside.
     - Start the code with `import bpy` on its own line.
     - `import_tripo_glb_model` only accepts a web URL, not a local file.
   - Check it with `get_object_info`, and give the new object's name in your update.
   - For game assets, after import, prepare them in Blender as the game needs (for example scale, pivot or LODs), then export to the engine's format.
4. Saving.
   - Save each asset's work file as a new .blend next to its Tripo files: in the game's folder for a game, or in `/Users/tony.guillaro/Documents/Tripo Models` for a one-off request.
   - Never overwrite a file the user has open or made.
   - Save through `execute_blender_code` with this, so the Tripo key and the bridge's on/off switch stay out of the file and the user's open file stays theirs:
     ```python
     import bpy
     keys = {s.name: s.api_key for s in bpy.data.scenes}
     was = {s.name: s.blendermcp_server_running for s in bpy.data.scenes}
     for s in bpy.data.scenes:
         s.api_key = ""
         s.blendermcp_server_running = False
     bpy.ops.wm.save_as_mainfile(filepath=r"<path>.blend", copy=True)
     for s in bpy.data.scenes:
         s.api_key = keys[s.name]
         s.blendermcp_server_running = was[s.name]
     ```
     Don't print `keys`.
   - Before each commit, check that no .blend file holds a key. Run this; it must print nothing, not even an error:
     `/usr/bin/find <folder> -type f -name '*.blend*' -exec sh -c '/opt/homebrew/bin/zstd -dcqf "$1" | /usr/bin/grep "tsk_[!-~]\{20\}" >/dev/null && echo "$1"' _ {} \;`
     - It looks in every subfolder, checks Blender's `.blend1` backups too, and prints only file names, never the key. It counts `tsk_` only when 20 or more key characters follow it (Tripo keys are longer): Blender's glTF importer packs a model's textures into the .blend by default, and those random-looking bytes contain `tsk_` by chance about once per 4 GB. zstd unpacks a .blend saved with Blender's Compress option and passes a plain one through unchanged.
     - Don't use plain `grep` for this in your shell: there it is ugrep run with `-I`, which skips binary files such as .blend, so it finds nothing even when a key is there.
     - Leave any file it lists out of the commit (if it's already staged, unstage it with `git restore --staged FILE`, or with `git rm --cached FILE` before the repo's first commit), and name it in your next update. If you saved that file yourself and the user doesn't have it open, you can instead clear the key in a background Blender, then check again and `git add` the file again, because git commits the copy that was staged, not the one on disk (untested):
       `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup FILE.blend --python-expr "import bpy; bpy.types.Scene.api_key = bpy.props.StringProperty(); [setattr(s, 'api_key', '') for s in bpy.data.scenes]; bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_mainfile()"`
       `save_version = 0` stops Blender keeping the old copy, key and all, as FILE.blend1, and `--factory-startup` keeps that setting out of the user's preferences.
     - Never open such a file in the user's Blender: that replaces the file they have open.
   - Add `*.blend1` and `*.blend@` to the game's `.gitignore`.
5. Batch work (cleanup, LODs, exports) can run without the bridge, in a background Blender that doesn't load the Tripo add-on:
   `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup FILE.blend --python SCRIPT.py`

## Keep every result

Tripo's notice, passed on by the user on 2026-11-11: from 2026-12-01 it keeps what its API makes for at most seven days. After that a task id can't download the files or feed a next step (texture, rig, retarget, convert, decimate, segment). Anything not on this Mac by then is gone for good. Making it again costs credits, and a remake never comes out the same.

- `tripo_make` downloads only the last step of each chain into `output_dir`. The steps before it stay on Tripo's server: for example, the plain model before a rig, or the high-poly model before a decimate. So do the import jobs Tripo adds by itself when a step is given a file.
- `scripts/tripo_archive.py` closes that gap. It keeps a copy of every finished job on the account in `/Users/tony.guillaro/Code/nerdy-games/tripo-archive/`, one folder per job: `tasks/<date>/<name>-<first 8 characters of the id>/`, with Tripo's `task.json`. Its `index.json` lists every job with its type, name, credits and files, and the jobs it was made from (`made_from`).
  - It gets the job list from Tripo's server through the tripo CLI's own client, so the key is never printed (`scripts/tripo_server_tasks.mjs`). The names come from the CLI's history, `~/.tripo/history.jsonl`.
  - A job whose files are already on this Mac is cloned into the archive: an APFS clone takes no extra space until one of the two copies changes. The rest are downloaded.
  - After every Tripo job or batch, and before you end a turn that made any, run:
    `/usr/bin/python3 -I /Users/tony.guillaro/.claude/skills/tripo-blender/scripts/tripo_archive.py sync`
    It worked when its summary line says "Failed: 0" and it exits 0. Otherwise a line per failed job follows, with the reason. Run it again; if a job still fails, say so in your next update.
    - It checks every file a job lists: there, not empty, and the right kind (a .glb must start like a GLB). Pictures pass in any picture format, because Tripo's CLI saves the 4-view jobs' JPEG preview as `preview.png`.
  - `tripo_archive.py check` changes nothing. It lists the jobs not archived yet with their age, and exits 1 if there are any. Run it at the start of a thread that will use Tripo too.
  - It looks back 40 days; `--since YYYY-MM-DD` looks further. Tripo's server lists a job only once it is finished and 30 minutes have passed. A sync right after a batch still gets that batch from the CLI's history, and the next sync picks up Tripo's own import jobs.
  - It never changes anything outside the archive. Don't edit, move or delete files inside it: work on copies in the game's folders, as before.
- After seven days, start the next step from the saved file, not the task id. `tripo_make` with `input` set to the model file imports it, then runs the `then` steps. Tripo takes a file for texture, rig-check, rig, convert, decimate, segment and smart segmentation.
- Retarget (adding an animation) takes only a rig task id (Tripo's own docs: `.../tripo-cli/skill/commands/process.md`). Add every animation a character needs within seven days of its rig. After that, rig it again from its saved model file (new credits), then retarget on the new rig.
- The notice is about the API. Jobs made on Tripo Studio, the website, aren't in this archive.

## If Blender doesn't answer

First try it yourself. This is untested.
1. If Blender isn't running (`pgrep -x Blender` finds nothing), start it with the bridge on:
   `mkdir -p ~/ai-runs && open -a /Applications/Blender.app --env CYCLES_METAL_DISABLE_BINARY_ARCHIVES=1 --stdout ~/ai-runs/blender.log --stderr ~/ai-runs/blender.log --args --python-expr "import bpy; bpy.app.timers.register(lambda: (bpy.ops.blendermcp.start_server(), None)[1], first_interval=3)"`
   (`--env` passes the crash fix in "If Blender crashes on a GPU render", below. It's needed because Blender started with `open` gets the Mac's app settings, not the shell's.)
2. Wait up to 2 minutes for the bridge (after 2026-10-31 the add-on can stall for about a minute while it opens). For example, use Monitor with an until-loop on `nc -z localhost 9876`. Then call `get_scene_info`.
3. If it still doesn't answer, read `~/ai-runs/blender.log` and the add-on's log, `~/Library/Application Support/Blender/5.2/scripts/addons/tripo-3d-for-blender/tripo_addon.log`. "Address already in use" means another program holds port 9876.

If that fails, or Blender is already open without the bridge, do these steps yourself with computer use in Blender's window. Give them to the user only if computer use isn't available or doesn't work. Step 4 (making and pasting a key) is always theirs:
1. In Blender, click once inside the big 3D area (the part with the grey grid), then press the N key. A panel opens on the right.
2. On the right edge of that panel, the tab names are written sideways. Click "Tripo Model Generator".
3. In the "MCP Connections" box, click "Start MCP Server".
   - If the button says "Stop MCP Server" instead, click it. Click it again if it's still there. Then click "Start MCP Server".
4. Only if the whole "MCP Connections" box is missing: the saved Tripo key is missing or was rejected. They create a key at https://developers.tripo3d.ai/en/keys, paste it into the API_KEY field in that tab and click Confirm. The box then appears.
5. Last resort: click the "Scripting" tab at the top of Blender. In the box at the lower left that shows `>>>`, type `bpy.ops.blendermcp.start_server()` and press Return.

Never ask them to paste a key into the chat. Then try again.

## If Blender crashes on a GPU render

Blender 5.2.3 can quit 1-2 seconds into a Cycles GPU (Metal) render. On 2026-11-24, 9 of 54 studio runs did, most often while many Blender runs were going at once. The crash report (`~/Library/Logs/DiagnosticReports/Blender-*.ips`) shows `ccl::path_cache_get` or `+[NSURL fileURLWithPath:]` under `ccl::MetalKernelPipeline::compile()`. Cycles' kernel compile threads race on a shared value; Blender fixed it in 5.2.5.
- The setting `CYCLES_METAL_DISABLE_BINARY_ARCHIVES=1` avoids it by skipping that code (tested: 0 crashes in 80+ runs, and no slower on an idle Mac). It is set in these places:
  - the studio's `blender.sh`;
  - `~/.zshenv`, for every Blender started from a shell;
  - the Mac's app settings (`launchctl setenv`), for Blender opened from the Dock or Finder. That one is lost when the Mac restarts.
- If a GPU render still crashes like this, check that the setting reached that Blender. After a restart, `launchctl getenv CYCLES_METAL_DISABLE_BINARY_ARCHIVES` prints nothing until you run `launchctl setenv CYCLES_METAL_DISABLE_BINARY_ARCHIVES 1` again. Then reopen Blender.
- Once `/Applications/Blender.app` is 5.2.5 or newer, the setting isn't needed. Remove it from those places and from the `--env` in "If Blender doesn't answer". `~/Code/nerdy-games/.blender-studio/README.md` has the details.

## If Tripo says it isn't signed in

Start this in a terminal tab for them and ask them to approve the sign-in in their browser:
`TRIPO_ANALYTICS_ENABLED=0 /Users/tony.guillaro/.local/share/fnm/node-versions/v22.18.0/installation/bin/node /Users/tony.guillaro/.local/share/fnm/node-versions/v22.18.0/installation/lib/node_modules/tripo-cli/dist/cli.js login --region ov`
Never print or open `~/.tripo/config.json`; it holds their key.

## Don't

- Never tick or suggest "Use assets from Poly Haven" in the Tripo panel. With this add-on it breaks every Blender command until it is unticked.
- The Blender connector's own generation and Poly Haven tools are blocked on purpose: they use an old model or don't work. Use `tripo_make`. Poly Haven's assets themselves are fine: download the free CC0 files directly from polyhaven.com and import them with `execute_blender_code`.
- The Tripo add-on saves its API key inside every .blend file saved while a key is set. Save with the snippet in Saving, and warn the user before they share an older .blend file.
- Stop the bridge with the code below when you're done with Blender (don't quit Blender for this: a force quit can lose the user's unsaved changes, and if there are any, a normal quit stops at Blender's save prompt with the bridge still on). While it runs, any program on this Mac can get the Tripo key and full control of Blender. While it's on, don't run any helper AI whose commands can reach it without a person approving them, such as headless Kimi, Devin in `smart` mode, a Claude, Grok or Gemini helper in `auto` mode, a Claude helper in `plan` mode, or a Claude helper allowed to run build or test commands with `--allowedTools` (the ai-team skill has the details). While such a helper is still running, don't start the bridge or ask the user to start it.
  - Don't use `bpy.ops.blendermcp.stop_server()`: it stops the bridge, then crashes before it resets the button.
  - Run this through `execute_blender_code` instead. The call may report an error as the bridge closes.
    ```python
    import bpy
    for sc in bpy.data.scenes:
        sc.blendermcp_server_running = False
    s = getattr(bpy, "blendermcp_server", None)
    bpy.blendermcp_server = None
    if s:
        s.stop()
    ```
- Never use or suggest the Tripo panel's own generator, task manager, "Search and add" or balance display. They use Tripo's old v2 API, which shuts off at 12:00 noon EDT (16:00 UTC) on 2026-10-31, and they only have old models anyway. Generate with `tripo_make` and check credits with `tripo_balance`; both use the v3 API. The panel's Confirm button and "Start MCP Server" keep working after the shutdown, and so does everything the `blender` connector does.
- After 2026-10-31, Blender may pause for up to about a minute when it opens a file or when Confirm is clicked, while the add-on waits on the dead v2 API. Tell the user to wait it out.
- Don't install the GitHub release of the add-on (0.7.7): it still uses v2. Only a later version that moves to Tripo's v3 API would help (check https://developers.tripo3d.ai/en/docs/plugins).
