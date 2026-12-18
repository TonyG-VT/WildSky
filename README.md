# WildSky

A 3D adventure for the browser, made for first graders. A child explores a floating archipelago of living wilderness and clockwork, and first-grade math is how they understand it and set it right.

Its working name was Aetherwild: The Clockwork Archipelago, so the folder, the repo and the code still use that name.

## Run it

You need [Node](https://nodejs.org) 22 or newer and [Git LFS](https://git-lfs.com), on a Mac or Linux. Git LFS carries the 3D models, about 2 GB. GitHub Desktop already has it.

```sh
git lfs install
git clone https://github.com/TonyG-VT/Aetherwild.git
cd Aetherwild
npm ci
npm run dev
```

Then open http://127.0.0.1:5400 and press Start. The first load is slow, because the models are prepared on that first visit. Nothing else needs installing.

If it says a world file is missing or the wrong version, run `git lfs pull`.

## Build it

```sh
npm run build
npm run preview
```

The finished game is in `dist/`. It's a plain website, so any static web host can serve that folder.

## Check it

```sh
npm run check:world-files
npm run typecheck
npm test
```

One test measures the voice recordings, so it needs [ffmpeg](https://ffmpeg.org).

## Where it stands

This is the whole game as it was on 18 December 2026. It's still being built, and it isn't a release.

- **In it:** the start screens and Parts 1 to 6. That's the ferry, the way in, the town, Rafi's roost, Plum's bakery and the first visit to Mara's windmill.
- **Not in it yet:** Part 7 and everything after it.
- **Being reworked now:** the first stretch, from the ferry to the first bell. In the build before this one, test players still got stuck on the ferry. The fixes are in this version, and nobody has played it all the way through yet.
- **Stand-ins:** some characters are still simple stand-in figures, and some voices are temporary.

## What's where

| Folder | What's in it |
|---|---|
| `src/` | The game's code. Each part of the story has its own folder in `src/parts/` |
| `content/` | The story, the spoken lines and their recordings, and the sound lists |
| `packages/` | The lessons' rules, as plain code that runs without the 3D engine |
| `art/`, `audio/`, `library/`, `engine-tests/greybox/` | The models, sounds and places the build reads |
| `test/`, `checks/`, `standards/` | The tests, and the checks a build has to pass |
| `tools/` | The scripts that build, check and prepare the game's files |
| `docs/` | The plan, the decisions and the notes on how it's made |

## Save formats and recovery

The shell keeps the active player at `aetherwild / saves / player` in IndexedDB. All copies use one IndexedDB release counter, `PLAYER_DATABASE_VERSION` in `src/page/save-store.ts`, including a standalone shell. Increase it for every released change to the shell envelope or any section format. The previous joined build used database version 5. This copy opens version 6. An older window closes its connection on the upgrade, stops saving and asks for a reload. If another window keeps its connection open, startup waits for it before loading the child’s save. Within one database version, the writer checks the player ID and revision in the same transaction as the checkpoint.

On a successful read, an unreadable value is stored intact under a unique `backup/<part>/<id>` key in the same transaction as the playable replacement. A damaged shell keeps its readable player ID, name and look. A shell whose envelope format is understood can also keep independently readable sections. A damaged lesson starts from its own beginning and keeps the other parts. As soon as that transaction commits, saving is healthy. The grown-up page uses `save.current().recovered` to explain the restart on this visit and later visits. Named backups from a lesson adapter, such as `roost.unreadable.2`, also get an independent key when its checkpoint commits. New Player leaves those keys in storage.

If a read or recovery transaction fails, the original stays in storage. Play can continue in memory and Try again reopens the stored game. For a test visit, `?fresh=1` keeps the entire session in memory. Recovery opens the ordinary game URL.

### Changing a released format

1. From the first copy given to a player, keep the output of that **released writer** as test fixtures. Capture a save after picking a name and look, at a normal checkpoint and during each pending lesson transition. Record the build and format alongside the fixtures.
2. When the shell envelope changes format, raise the shell’s `SAVE_VERSION` and add a step at `MIGRATIONS[previousVersion]`. When the roost format changes, raise the lesson’s `SAVE_VERSION` and implement its migration in the lesson package. In the same change, advance `PLAYER_DATABASE_VERSION` to the next unused integer above every shipped database version. Append the shell and lesson format numbers under that counter in the joined-save test’s release table. Before releasing joined branches, check the last shipped counter and advance it for the combined formats. Never derive it from the individual format numbers, decrease it, or reuse it for a different released format.
3. The joined page discovers the lesson package’s reader and passes it to `openKeeper` under `sectionReaders.roost`. Register each additional part’s reader under its own section name. A reader may return the migrated plain JSON or throw for an unreadable section. Both a section migration and its sibling recoveries commit with the opening read. A shell without the reader carries that section’s plain JSON through checkpoints unchanged. Opening a newer shell envelope or database version stops the older copy and asks for a reload.
4. Open the released fixtures with the new code, assert the exact identity and progress, write the next checkpoint, and open it again. Exercise N and N+1 windows at the same origin. Save seven with the new writer, try a place change with the old writer, and inspect the stored record after closing and reopening each copy.
5. Run `npm test` and `npm run typecheck`. Run `npm run build` followed by `npm run test:browser` for the native IndexedDB, reload message and two-window checks. The unreleased development copies preceding the first playable release do not require fixtures.
