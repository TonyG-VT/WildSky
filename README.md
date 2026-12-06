# Aetherwild: The Clockwork Archipelago

A browser-playable 3D adventure for first graders, made for Nerdy/Varsity Tutors (working name). A child explores a floating archipelago of living wilderness and clockwork, and first-grade math is how they understand it and set it right.

Private while it's being built. Made by Claude leading a team of AIs.

## Status

M0, studio setup, is done (October 2026). Now: M1, choosing the engine from working builds: in about a week on this Mac, every engine team builds the same real piece of the game's opening, and the winner's build becomes the start of the game. `NEXT.md` has the current next steps, and `docs/plan.md` the full plan.

## Layout

- `docs/`: the plan, the brief, the decisions log and the project's state documents
- `vendor/grassworks/`: Three.js Grassworks v1.1.1, kept as a reference for the game's own grass
- `tools/checks/`: checks that run before every commit and push
- `.claude/`: safety settings for the AI agents that work here

Engine test builds, the shared test kit and the game's own packages arrive in M1.

## Save formats and recovery

The shell keeps the active player at `aetherwild / saves / player` in IndexedDB. The database version is the sum of the shell’s `SAVE_VERSION` and the installed roost lesson’s `SAVE_VERSION` (zero for an absent package). Both format numbers increase across releases. A change to either one upgrades IndexedDB, including a change confined to the lesson. Opening a newer database tells every older connection to close immediately. The older window stops accepting durable writes and asks for a reload, even if the child was idle. Within one database version, the writer checks the player ID and revision in the same transaction as the checkpoint.

On a successful read, an unreadable value is stored intact under a unique `backup/<part>/<id>` key in the same transaction as the playable replacement. A damaged shell keeps its readable player ID, name and look. A shell whose envelope format is understood can also keep independently readable sections. A damaged lesson starts from its own beginning and keeps the other parts. The grown-up page can read `save.current().recovered` for this player on later visits. Named backups from a lesson adapter, such as `roost.unreadable.2`, also get an independent key when its checkpoint commits. New Player leaves those keys in storage.

If a read or recovery transaction fails, the original stays in storage. Play can continue in memory and Try again reopens the stored game. For a test visit, `?fresh=1` keeps the entire session in memory. Recovery opens the ordinary game URL.

### Changing a released format

1. From the first copy given to a player, keep the output of that **released writer** as test fixtures. Capture a save after picking a name and look, at a normal checkpoint and during each pending lesson transition. Record the build and format alongside the fixtures.
2. When the shell envelope changes format, raise the shell’s `SAVE_VERSION` and add a step at `MIGRATIONS[previousVersion]`. When the roost format changes, raise the lesson’s `SAVE_VERSION` and implement its migration in the lesson package. Never decrease or reuse either release number. Include the format version of any newly registered part in `PLAYER_DATABASE_VERSION` in `src/game/save.ts`.
3. The joined page discovers the lesson package’s reader and passes it to `openKeeper` under `sectionReaders.roost`. Register each additional part’s reader under its own section name. A reader may return the migrated plain JSON or throw for an unreadable section. Both a section migration and its sibling recoveries commit with the opening read. The standalone shell protects the roost version boundary until that package is joined.
4. Open the released fixtures with the new code, assert the exact identity and progress, write the next checkpoint, and open it again. Exercise N and N+1 windows at the same origin. Save seven with the new writer, try a place change with the old writer, and inspect the stored record after closing and reopening each copy.
5. Run `npm test` and `npm run typecheck`. Run `npm run build` followed by `npm run test:browser` for the native IndexedDB, reload message and two-window checks. The unreleased development copies preceding the first playable release do not require fixtures.
