# One folder per story part

Keep the named export `part: Part` in `src/parts/<id>/index.ts`. The folder, `part.id` and id in `content/story/run.json` must match. The build discovers the folders and reads order, headings, stops and readiness from the manifest. The first seven are live through `mill-1`.

## Showing a part

- `setUp(shell, sky, island?)` runs once. Register places and test hooks here. The game supplies the shared morning island. Keep per-visit state inside your part.
- `async start(run)` opens the place and returns once it can accept input. Start the scene or listen for a button, then return. Waiting here for a whole visit blocks the run. `run.resumed` means a save was reopened. `run.continued` means the child came directly from the preceding part.
- On completion call `await run.finished()` once from the event handler. Disable duplicate clicks while waiting. If it returns false, leave a way to try again. From inside `start` itself use `void run.finished()` as in pick. The transition is queued behind start.
- `async stop()` must be safe to repeat. Release listeners, timers, pauses and overlays on every exit, including Quit and presenter jumps. Use the game clock for timed actions.

The dawn screen and Settings precede pick. Start records the boy and opens ferry with no intervening card. Keep playing resumes the saved part. New game confirms before replacing any prior player. The end after seven strikes has a null current part with mill-1 last in the completed list. Keep playing there allows exploration. An enabled, installed next part can continue that save without replaying the mill.

## Working on Haven

Use `summaryCard(id, copy)` for a temporary card or `walkPart(id, nextId, hint)` for a walk to a grounded arrival. Town now installs its own arrival listener. By default the run points the map at the next stop. Set `ownsNextPlace` to manage the marker yourself.

Wait until the camera is behind the boy before inviting movement. If a shot accepts movement, the first stick, key, jump or look input must bring the camera back behind him within 0.4 seconds. Measure that return on both tiers. A shot with movement disabled keeps him in view and holds the movement prompt. The full-run bot checks the first dock input in this checkout. Parts with their own shots need their own measurements.

Call `await island.walk({ position, facing })` and then `island.stage()` for the shared HavenStage in `src/game/morning/story.ts`. Normal handoffs from way-in through mill-1 keep the child at the point reached on the same island. Presenter entry uses the supplied starting mark. On reload, a part with `ownsNextPlace` supplies its own saved station, including open bank replies or the current mill tool. A town checkpoint with its own return pose can reopen an unfinished conversation at Bea’s scale. A simple walk with no station restarts at the dock for way-in and town. From roost onward it uses the last verified island footing stored at a checkpoint, falling back to the supplied mark. The older visit uses `island.mill(entry)` and its own saved hands. Music and wind follow `part.<id>`.

The bank choice lives in `sections['way-in'].bankReply`. For the first roost release, `save.section('wayIn')` reads a view of the same answer as `metRafi` and `reply` (2.14, 2.15, 2.16 or null for silence). When testing the transition to town, measure the grounded position immediately before confirming the reply. The child can still be braking after the walking key comes up.

The saved whistle loan in `roostStory` supplies the crew for the bakery walk. The island calls `stage.setFollowers(workers, undefined, 'mill-road')` to carry over Rafi’s departure marks. The crawler travels alongside, waits outside the shop and tucks in behind on narrow ground. Tractor, lift and grabber take the road past the yard and wait at the turn until the boy heads uphill. Reload uses the saved stop to place the crew along the same route. The adapter clears the travelling group before the mill stages its workers at the scaffold.

- Put temporary objects under your own child of `stage.root`. Remove only your group on exit. `stage.actor(name)` reuses Gale, Rafi, Mara, Orin, Bea or Plum by lowercase id. `stage.screen(entity)` projects a mark. `stage.groundAt(x, z, fromY?)` returns a height or null. Keep the unsubscribe function returned by `stage.actions(() => targets)`.
- `ferryStandIn(parent)`, `barrelStandIn(parent)` and `castStandIn(parent, name)` in `src/game/morning/props.ts` supply unmarked props and featureless people. The ferry part owns the moving floor.
- `await stage.setFollowers(ids, starts?)` takes zero to ten distinct ids in travel order. Use crawler, digger, tractor, lamp, hopper, grabber, rover, paddleboat, flyer and lift. Rusty, Sunny and boat have lowercase aliases for digger, lamp and paddleboat. Optional starting positions for new arrivals are keyed by canonical id. Read `stage.followers()` or `stage.follower(id)`. The line waits at ladders and gaps.

## Lines and choices

Screen and story recordings share one index installed at startup. Leave it in place. The screen index comes first, followed by `content/voice/index.json` only when marked `standIn: false`, then the smaller story index. Paths stay relative to their own folders. Calling `shell.captions.setNames` adds speakers to the shared table. The caption card keeps the saved child name across scene changes and clears it on a new player. Literal story captions added directly with `shell.captions.add` can match by speaker and words when a local ID differs from the recorded ID.

From `src/ui/story-lines.ts` use `await sayStory(shell, { id, speaker, text, anchor }, signal)`. Supply script words and an anchor returning the speaker's crown in viewport pixels, or `worldAnchor(shell, () => [x, y, z])`. The shared caption follows the actor. Only matching takes play. List any missing words in your recording handoff. Abort the signal on exit.

If the recording index gives a line numeric `slots`, pass its numbers in `values` on the story line or reply using those exact slot names. Give `text` the full spoken words, including the numbers as recorded. Ordinary takes need no `values`. Name cards use the screen index. Give each story variant of a spoken name its own take.

Use the following helpers from `src/ui/story-controls.ts`. Each accepts a final options object with an optional abort signal and returns a handle with `destroy()`.

- `replyChoices(shell, [{ id, text, anchor }], onChoose, options)` previews the boy on tap one and answers on tap two regardless of screen reading. The callback receives the id, or null after walking on by 1.25 metres. On a moving deck supply `walkedOn` in deck coordinates. Use `singleTap: true` for Bea.
- `nameChoices(shell, onChoose, options)` follows the reader setting and restricts a prior choice to its saved name. Save the returned name id (e.g. `name-sam`) to the player's `name` before Tassel repeats it.
- `tasselButton(shell, onAsk, options)` mounts the help button once Tassel joins. Pass an existing `button` to keep its position. Use `reset()` to forget a preview.

## Saving and testing

The runner writes `sections.run` before opening each part. Use `saveStory(shell.save, { 'bank.reply': id })` and `storyFlags(shell.save)` from `src/game/save.ts` for story choices, including silence, outstanding cues and finer checkpoints. Use part-specific keys. Await writes before reacting. Failed checkpoint writes wait for Try again.

Use `lessonSession(shell.save)` from `src/parts/part.ts` to share the package's sink, attempts, moves and roost rules for this player. Keep versioned `sections.gearlingLessons` separate from story and legacy `roost`. Await `attempts.recordBefore` with choice, holder, objects, help and pending move before feedback. Reserve accepted seats via `roost.acceptArrival`. Give transfers stable ids with `moves.begin` and finish each once via `moves.finish`, including after reload. Walking away retains the line. Explicit Quit queues `roost.quit()` behind any pending find, even the first one. It returns unseated finds except accepted transfers.

Open `?fresh=1&part=pick` at the title or substitute another id for a temporary direct start. Omit both parameters to test persistence. Ctrl+Alt+G opens the grown-up page with jumps through the runner. Ctrl+Alt+R goes to roost and Ctrl+Alt+N asks before starting over. The switches `?visits=1` and `?standins=1` exercise the older chooser and extended script. After building, run `node --disable-warning=ExperimentalWarning tools/game/spine.mjs` or `node --disable-warning=ExperimentalWarning test/browser/part-pick-proof.mjs` with an optional picture directory. The morning test hook exposes generation, part and followers via `read()` and accepts `setFollowers(ids)`.
