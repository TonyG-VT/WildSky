---
name: studio-cleanup
description: Free disk space on this Mac safely by deleting old test output and old helper copies from ~/ai-runs and ~/Code/nerdy-games/.helpers without breaking a game, tool, skill, live pipeline or paused run. Use whenever the disk is filling up or the user asks to clean up, trim the fat, free space, or delete old test images, renders, videos, logs, builds or helper copies, and before deleting anything in ~/ai-runs or .helpers for any reason. Games and tools load files from both folders, so nothing there may be deleted by folder name alone. Covers measuring, finding every path a live file points to, planning what stays, saving the helper copies' unsaved work, asking the user, deleting, checking that nothing in use went missing, and repairing what did.
---

# Studio cleanup

The user (2026-11-21): "If they are NOT need to future development then we need to trim the fat so to speak / We can just endlessly pile up files that will never be used again". That first cleanup deleted 445,627 files (317.6 GB) in 45 seconds with no errors. Three small things had to be put back the same day (see Pitfalls). Its record, with every removed path: `~/ai-runs/backups/cleanup-2026-11-21/README.md`.

## Where the space goes (2026-11-21)

- `~/ai-runs`: one folder per run, written by every thread and helper. A few are live (other threads write to them now, such as the Hey Doodle and Noodle lesson lines), some are paused and must resume, and most are finished test output: pictures, videos, traffic logs (`.ndjson`), builds.
- `~/Code/nerdy-games/.helpers`: the helper AIs' repo copies, each `JOB` with its `JOB.tmp` home (made by Aetherwild's `tools/helpers/clone.sh` and `tools/sandbox/run.sh`). Some are still in use.
- Games and tools load files from both: Aetherwild's final models (such as `~/ai-runs/hands/fix-5/r6/final7`), the bakery in `.helpers/bld-proto/proto`, the climb clips in `.helpers/motion-proof/local/out`, the kit harness's home `~/ai-runs/harness` (certificates, twin, staged builds) and `~/ai-runs/m1-min`.
- Big things that aren't this skill's: VirtualBuddy's virtual machines, Claude's `vm_bundles`, the `~/.claude/projects` transcripts, `/private/tmp` scratch folders, the Reading Game's `.play`. Name them to the user with their sizes, and touch them only on the user's word.

## Files

- `config.json`: what is live, paused or kept, with `_why` for each list. The lists describe 2026-11-21 and go stale, so update them first (step 2).
- `scripts/`: run each with `python3 SCRIPT WORK`, where WORK is a new folder in the scratchpad. `$CLEANUP_CONFIG` can point at another config file.
  - `inventory.py OUT.json FOLDER...`: size by kind of file, newest change and biggest subfolders.
  - `refs.py`, `plan.py`, `check.py`, `delete.py`, `verify.py`: the steps below.
  - `landed2.py MAIN_REPO COPY...` and `save_helpers.py OUT COPY_NAME...`: what a helper copy holds that exists nowhere else, and saving it.
  - `repair/harness_br.mjs [--check] INTAKE_JSON...`: remakes the Brotli copies of the harness's staged builds (run it with Node from fnm: `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`).
  - `selftest.py`: proves the scripts on a made-up folder. Run it after any change; it must print "selftest passed".

## Steps

1. Measure. Save `df -h /System/Volumes/Data`, then run `inventory.py` on `~/ai-runs` and `.helpers`. Save each repo's `git status --porcelain` and branch list too, to compare at the end.
2. Update `config.json`:
   - `live`: `ps -axo pid,etime,command | grep -E 'ai-runs|claude -p|run.mjs|wait_run'`, folders changed in the last few days (`find ~/ai-runs -mindepth 1 -maxdepth 2 -newermt '-3 days'`), and what the studio's and each game's `NEXT.md` say is running.
   - `paused` and `keep_dirs`: read `~/ai-runs/pace/PAUSED*.md`, `~/ai-runs/pace/runs.json` (each run's `script`) and the games' `NEXT.md`. For each paused run, read its resume steps and its workflow script, and put every folder they read into `keep_dirs` (the 2026-11-21 list holds those of harness-1-0 and Grok's export review).
   - `keep_whole` and `other_work`: backups, sealed notes, installers, other projects' art and voices, anything the user supplied.
   - `helpers_keep` and `helpers_parts`: helper copies that a game or tool still loads from.
   - When you can't tell whether something is still needed, ask the user, with your recommendation.
3. `refs.py WORK` finds every path into the two folders that a live file names, split into uses (code or config that loads it) and mentions (comments, notes, prose, anything under `prose_roots`). A referenced file always stays; a folder stays whole only when it is used.
4. `plan.py WORK` prints, for each group, what is there, what can go and what stays, and writes the lists. In a finished run these stay: notes, reports and scripts up to 10 MB, other files up to 256 KB, Tripo files the archive doesn't hold, and folders with a file list. Helper copies go whole, apart from protected paths.
5. Review by hand, and re-run `plan.py` after any config change:
   - `review-mentions.txt`: folders a note names that would lose files, repo notes first. A note that says where something lives ("Pictures: ...", an asset folder, a vendor download) is a real use, so add that folder to `keep_dirs`. Evidence folders that a log or report names can go.
   - `protected-big.json`: the biggest kept folders. Check that none is kept by mistake.
6. `check.py WORK` must say "no problems found", or list only problems you can explain.
7. Save the helper copies' work before they go:
   - `landed2.py MAIN COPY...` lists the files in each copy's commits that never reached the main repo's history (all of it, not only its tip).
   - Copy those commits into the main repo as local branches, without touching its checked-out branch or files: `git -C MAIN fetch --no-tags "$HELP/${d}" "${src}:refs/heads/helper/${d}"`.
   - `save_helpers.py BACKUP/helper-copies COPY_NAME...` saves untracked and changed files up to 5 MB as a .tar.gz, changes to tracked files as a .patch, and small non-git copies whole. In a copy that uses Git LFS, check `git lfs ls-files` first.
8. Ask the user with AskUserQuestion, in plain words and with sizes: delete for good (it can't be undone, and this Mac has no Time Machine backup) or move to a holding folder (`--hold DIR`; the space comes back only when that folder is deleted). Add one question for each group of paused work that holds a lot. Deleting for good needs their yes.
9. `delete.py WORK LOG [--hold DIR]`, in the background for a big list. It re-checks every path, never follows links and removes the folders it empties.
10. Check:
    - `verify.py WORK` must show 0 MISSING. Paths inside removed helper copies are listed apart, so the notes that name them can be updated.
    - The live work still runs (the same `ps`), the repos' status and branches match step 1, the harness's certificates are there, and its staged builds pass `node scripts/repair/harness_br.mjs --check $(find ~/ai-runs/harness -name intake.json -not -path '*/bc/out/*' -not -path '*/builder-check/*')`. Builder-check runs clear their own files: ignore those.
    - Run `plan.py` again in a new WORK. Right after a cleanup it should find almost nothing to remove.
    - Put anything missing back from where it came from (the same command that made it, the repo, the download), then check again.
11. Record it. `~/ai-runs/backups/cleanup-DATE/` gets a README (the user's words, what went, what stayed, the saved helper work and any repairs), the gzipped removal lists, `plan.json` and the delete log. Add the user's words to `~/Code/nerdy-games/docs/decisions.md`, a line to the studio's `CLAUDE.md` and a dated note to each affected game's `NEXT.md`.

## Pitfalls (found on 2026-11-21)

- Mentions aren't uses, but some mentions matter. Protecting every folder a note names would have kept about 100 GB of test pictures, so only uses keep a folder whole. That rule lost 14 files that mattered: the picture folder that a Reading Game design note names on its "Pictures:" line, and two files of the Grassworks download that `docs/decisions.md` points to. `review-mentions.txt` is the check that catches these.
- Folders with a file list: the kit harness serves a staged build (`intake.json`, `files/`, `br/`) only when every file and Brotli copy matches its list, so deleting the `.br` "build files" broke 15 builds. `keep_folders_with` keeps such folders whole. `repair/harness_br.mjs` remade the copies with the harness's own settings (quality 11, window 24): every copy matched its recorded size and unpacked to its file.
- Live pipelines: other threads write to them while you work. Never touch them, and scan only their scripts: their reports list every test picture and would protect them all.
- Paused runs resume from their scripts. Read the scripts, not only the notes.
- Tripo: a file under `tripo-out` goes only when `tripo-archive` holds the same file at the same size (`index.json`'s `first_saved_at` gives its task folder). Five contact sheets stayed for that reason.
- Helper commits can exist nowhere else. Compare them with the main repo's whole history (`landed2.py`) and fetch them as branches; the Reading Game's `helper/rg-*` branches came from this.
- zsh: write `${d}`, since `$d:r` is a modifier. A glob that matches nothing stops the command, so quote globs or use `find`.
- `grep` in this shell is ugrep with `-I`: it skips binary files, and a long range such as `.{0,300}` fails with "exceeds complexity limits". Use Python for context around a match.
- `git status` rewrites `.git/index`, so a recent time inside `.git` isn't a sign of recent work.
- A note that points to a deleted helper copy gets a dated line in its `NEXT.md`; don't keep the copy alive for it.
