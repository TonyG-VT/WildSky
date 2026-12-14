# One folder per story part

Replace the contents of your own `src/parts/<id>/` folder. Its `index.ts` exports a named `part` of type `Part` from `../part.ts`. The folder, `part.id` and the id in `content/story/run.json` must match. The run discovers folders at build time and reads order, headings, spots and readiness from that file. The first seven are live through `mill-1`.

## Showing a part

- `setUp(shell, sky, island?)` runs once. Register places, captions, voices and test hooks here. The game supplies the shared morning island. Keep per-visit state inside your part.
- `async start(run)` opens the place and returns once it can accept input. Start the scene or listen for a button, then return. Waiting here for a whole visit would block the run. Use `run.resumed` for a visit opened from a save.
- When the player finishes, call `await run.finished()` once from the event handler. Disable duplicate clicks while waiting. If it returns false, leave a way to try again. The run chooses the next part and handles the ending after the seventh strike at the mill.
- `async stop()` must be safe to repeat. Release listeners, timers, pauses and overlays on every exit, including Quit and test jumps. Use the game clock for timed actions.

For a plain card use `summaryCard(id, copy)` as in `pick/index.ts`. For a walk use `walkPart` as in `town/index.ts`. It faces along the line to the next mark and waits for grounded arrival. The optional final argument shows a part there, as with Rafi. The run points the map at the next spot unless your part sets `ownsNextPlace` and manages the marker itself.

## Saving and testing

The run writes `sections.run` before opening each part. Reload reopens the current part. The end has a null current part with `mill-1` last in the completed list. Keep playing there lets the child explore without losing the ending. Use your own save section for finer checkpoints, as the existing mill visit does. Leave clearing a player, replacing the run and confirming New game to the shell.

Open `?part=town&fresh=1` to test a part with a temporary player. Omit both parameters for a normal start. The separate test switches `?visits=1` and `?standins=1` exercise the old visit chooser and the longer script respectively. After building, run `node --disable-warning=ExperimentalWarning tools/game/spine.mjs` with an optional directory for the six screenshots.
