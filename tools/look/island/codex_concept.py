#!/usr/bin/env python3
"""Wrap one concept brief (written for Gemini by briefs_island.py) as a Codex picture job, for when Gemini's picture
allowance runs out or its finish misses the look.

  python3 tools/look/island/codex_concept.py WORK_DIR NAME BRIEF_FILE "REF=what it is" ["REF=what it is" ...]

Makes WORK_DIR/codex-concept-NAME/ with ref/ (the files are copied in from WORK_DIR/refs/ or WORK_DIR/picked/, or
given as absolute paths) and prompt.md. Start it with start-codex.zsh WS ref/... (five pictures at most).
"""
import os
import shutil
import sys

PROMPT = """You are a helper started by the lead Claude; nobody can answer questions.

## The job

Paint one finished concept picture for Aetherwild, a 3D adventure game for first graders, from the brief below. The game's owner will pass or fail it, and the studio will build the place from it, so it must follow the brief and match the approved look of the reference pictures.

Work only in this folder: `{ws}/` (call it WS). Write only inside `WS/out/` and `WS/NOTES.md`. Nobody can answer questions: decide, write down why in NOTES.md, and carry on. No network except your own image tool. Never read any account folder (`~/.claude*`, `~/.codex*` apart from copying your own new pictures out of your image folder).

## The reference pictures (in `WS/ref/`, also attached)

{refs}

## The brief

{brief}

## Make it

1. Paint `out/concept.png`, wide (16:9), as large as your tool makes it.
2. Check it: put it beside each reference and compare the things the brief says must match; count what the brief counts; look for any writing, letters or numbers (there must be none), for people or animals the brief doesn't name, and for anything the brief says must not be there. Look at it enlarged, part by part.
3. Redo it if it fails (up to three tries in all), or fix one wrong part with an edit of your best picture. Keep every try as `out/concept_try1.png`, `_try2` and so on; `out/concept.png` is your best.

## What to hand back

- `WS/out/concept.png` and every try.
- `WS/NOTES.md`: the exact prompt you used for each try and which pictures you attached, its size, what you checked, and every fault you can still see, honestly. End your notes with a part called "Know-how": what worked, what to watch out for, and the checks that prove it.

Use no tools except your image tool, looking at images, and shell or Python commands that inspect, measure or arrange images inside WS (ffmpeg and macOS `sips` are installed; Python has no PIL). Reply with a short summary and the list of files you made.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
"""


def main():
    work, name, brief_file = sys.argv[1:4]
    pairs = [a.split("=", 1) for a in sys.argv[4:]]
    ws = os.path.join(work, "codex-concept-" + name)
    os.makedirs(os.path.join(ws, "ref"), exist_ok=True)
    os.makedirs(os.path.join(ws, "out"), exist_ok=True)
    lines = []
    for ref, what in pairs:
        src = ref if os.path.isabs(ref) else next(
            (p for p in (os.path.join(work, "refs", ref), os.path.join(work, "picked", ref)) if os.path.exists(p)), None)
        if not src:
            sys.exit(f"missing reference {ref}")
        dst = os.path.join(ws, "ref", os.path.basename(src))
        shutil.copyfile(src, dst)
        lines.append(f"- `{os.path.basename(src)}`: {what}")
    brief = open(brief_file).read().strip()
    # The Gemini brief's own "Reference N is ..." lines name pictures by number; the list above names them by file.
    brief = "\n".join(l for l in brief.splitlines() if not l.startswith("Reference "))
    open(os.path.join(ws, "prompt.md"), "w").write(PROMPT.format(ws=ws, refs="\n".join(lines), brief=brief))
    print(ws)


if __name__ == "__main__":
    main()
