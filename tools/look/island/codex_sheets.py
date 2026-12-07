#!/usr/bin/env python3
"""Wrap several builder-sheet briefs (written by briefs_island.py as NAME.sheet.txt) as one Codex picture job.

  python3 tools/look/island/codex_sheets.py WORK_DIR JOB BRIEF_DIR NAME[,NAME...] "REF=what it is" [...]

Makes WORK_DIR/codex-JOB/ with ref/ (copied from WORK_DIR/picked/ or WORK_DIR/refs/) and prompt.md; each sheet is
painted as out/NAME.png. Start it with start-codex.zsh WS ref/... (five pictures at most).
"""
import os
import shutil
import sys

PROMPT = """You are a helper started by the lead Claude; nobody can answer questions.

## The job

Paint {n} builder's design sheets for Aetherwild, a 3D adventure game for first graders, one picture per brief below. The people who model these things will build them from the sheets, and the game's owner will pass or fail them, so each object's views must agree with each other, and every object must match the approved look of the reference pictures.

Work only in this folder: `{ws}/` (call it WS). Write only inside `WS/out/` and `WS/NOTES.md`. Nobody can answer questions: decide, write down why in NOTES.md, and carry on. No network except your own image tool. Never read any account folder (`~/.claude*`, `~/.codex*` apart from copying your own new pictures out of your image folder).

## The reference pictures (in `WS/ref/`, also attached)

{refs}

## The sheets

{sheets}

## Rules for every sheet

- Wide (16:9 or 3:2), as large as your tool makes it.
- Every object in a sheet appears once in each view the brief asks for, with its views next to each other, the same object in each view, all at one scale; nothing overlaps; clear grey space between objects.
- The finish of the reference pictures; no writing, letters or numbers anywhere (signs carry pictures only).

## Check every sheet before you keep it

Look at it enlarged, object by object, and redo it if it fails (up to three tries each): every object the brief lists is there, in every view it asks for, and nothing else; each object's views agree (same parts, same height); the background is the flat grey right up to the outlines; the child figure is there for size where asked; no writing. If one object is wrong, fix it with an edit of your best sheet rather than starting again. Keep every try as `..._try2.png` and so on.

## What to hand back

- `WS/out/NAME.png` for each sheet (the names are given above each brief), and every try.
- `WS/NOTES.md`: for each sheet the exact prompt you used and which pictures you attached, its size, what you checked, and every fault you can still see, honestly. End your notes with a part called "Know-how": what worked, what to watch out for, and the checks that prove it.

Use no tools except your image tool, looking at images, and shell or Python commands that inspect, measure or arrange images inside WS (ffmpeg and macOS `sips` are installed; Python has no PIL). Reply with a short summary and the list of files you made.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
"""


def main():
    work, job, brief_dir, names = sys.argv[1:5]
    pairs = [a.split("=", 1) for a in sys.argv[5:]]
    ws = os.path.join(work, "codex-" + job)
    os.makedirs(os.path.join(ws, "ref"), exist_ok=True)
    os.makedirs(os.path.join(ws, "out"), exist_ok=True)
    lines = []
    for ref, what in pairs:
        src = next((p for p in (os.path.join(work, "picked", ref), os.path.join(work, "refs", ref)) if os.path.exists(p)), None)
        if not src:
            sys.exit(f"missing reference {ref}")
        shutil.copyfile(src, os.path.join(ws, "ref", ref))
        lines.append(f"- `{ref}`: {what}")
    sheets = []
    for i, name in enumerate(names.split(","), 1):
        text = open(os.path.join(brief_dir, name + ".sheet.txt")).read().strip()
        text = "\n".join(l for l in text.splitlines() if not l.startswith("Reference "))
        sheets.append(f"### Sheet {i}: `out/{name}.png`\n\n{text}")
    open(os.path.join(ws, "prompt.md"), "w").write(PROMPT.format(
        n=len(sheets), ws=ws, refs="\n".join(lines), sheets="\n\n".join(sheets)))
    print(ws)


if __name__ == "__main__":
    main()
