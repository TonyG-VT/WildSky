#!/usr/bin/env python3
"""Run one headless Gemini (agy) image job and copy what it made into a folder.

Gemini has no image tool of its own in a headless run: its built-in `image-generator` sub-agent has one
(`generate_image`), which writes JPEGs into Gemini's own "brain" folder. This script wraps a brief in the
instructions that make that work headless (no shell commands, one sub-agent, wait for it in the same turn),
runs it through `nerdy ai-accounts gemini 1`, then copies every picture the answer names into OUT_DIR.

  gem_image.py JOB_DIR NAME BRIEF_FILE [REF_IMAGE ...]

JOB_DIR    a folder for this job (made if missing); Gemini runs with it as its working folder
NAME       a plain name for the result: the pictures land as JOB_DIR/NAME-1.jpg, NAME-2.jpg ...
BRIEF_FILE the picture brief (plain text), passed to the image-generator sub-agent word for word
REF_IMAGE  reference pictures; each is copied into JOB_DIR/refs/ and named in the prompt

Writes JOB_DIR/NAME.prompt.txt, NAME.out.json, NAME.err.txt and NAME.result.json (status, files, seconds).
Exit code 0 when at least one picture was copied.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time

NERDY = "/Users/tony.guillaro/.local/bin/nerdy"
MODEL = "gemini-4-neon-xhigh"
BRAIN = os.path.expanduser("~/.gemini/antigravity-cli/brain")

WRAP = """Run no shell commands. Do not use search_web. Use invoke_subagent exactly once, with TypeName image-generator, Role '{role}', Model pro, and the brief between the BRIEF markers below, passed word for word (do not shorten, summarise or rewrite it).{refs}

Wait in this same turn until the sub-agent has replied; do not end your turn while it is still working. If its first picture clearly breaks the brief's hard requirements, it may try again, at most {tries} pictures in all.

Then reply with: (1) the absolute path of every picture file the sub-agent saved, one per line, best first; (2) one line on which requirement, if any, the best picture still misses.

Do not start any other AI tools or agents. Do not connect to port 9876 or to any local server you did not start yourself.

BRIEF
{brief}
END BRIEF
"""


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    job_dir, name, brief_file = sys.argv[1], sys.argv[2], sys.argv[3]
    refs = sys.argv[4:]
    os.makedirs(os.path.join(job_dir, "refs"), exist_ok=True)
    brief = open(brief_file).read().strip()
    ref_text = ""
    if refs:
        lines = []
        for i, r in enumerate(refs, 1):
            dst = os.path.join(job_dir, "refs", os.path.basename(r))
            if os.path.abspath(r) != os.path.abspath(dst):
                shutil.copyfile(r, dst)
            lines.append(f"  reference {i}: {os.path.abspath(dst)}")
        ref_text = (" Give the sub-agent these reference pictures as input images for its image tool (pass their"
                    " absolute paths; the brief says what each is for):\n" + "\n".join(lines))
    tries = int(os.environ.get("GEM_TRIES", "2"))
    role = os.environ.get("GEM_ROLE", "concept frame painter")
    prompt = WRAP.format(role=role, refs=ref_text, brief=brief, tries=tries)
    with open(os.path.join(job_dir, name + ".prompt.txt"), "w") as f:
        f.write(prompt)
    t0 = time.time()
    out_path = os.path.join(job_dir, name + ".out.json")
    err_path = os.path.join(job_dir, name + ".err.txt")
    with open(out_path, "w") as out, open(err_path, "w") as err:
        proc = subprocess.run(
            [NERDY, "ai-accounts", "gemini", "1", "-p", prompt, "--model", MODEL, "--mode", "accept-edits",
             "--output-format", "json", "--print-timeout", os.environ.get("GEM_TIMEOUT", "1500s")],
            stdin=subprocess.DEVNULL, stdout=out, stderr=err, cwd=job_dir)
    secs = round(time.time() - t0, 1)
    result = {"name": name, "exit": proc.returncode, "seconds": secs, "files": [], "status": None, "response": None}
    try:
        data = json.load(open(out_path))
        result["status"] = data.get("status")
        result["response"] = data.get("response")
        result["denied"] = data.get("denied_actions")
    except Exception as e:  # noqa: BLE001
        result["error"] = f"unreadable answer: {e}"
        data = {}
    text = (data.get("response") or "")
    found = []
    for m in re.finditer(r"(/Users/[^\s)`'\"\]]+?\.(?:jpe?g|png|webp))", text):
        p = m.group(1)
        if p not in found and os.path.isfile(p) and os.path.abspath(p).startswith(BRAIN):
            found.append(p)
    for i, p in enumerate(found, 1):
        ext = os.path.splitext(p)[1].lower()
        dst = os.path.join(job_dir, f"{name}-{i}{ext}")
        shutil.copyfile(p, dst)
        result["files"].append({"from": p, "to": dst})
    with open(os.path.join(job_dir, name + ".result.json"), "w") as f:
        json.dump(result, f, indent=1)
    print(json.dumps({k: result[k] for k in ("name", "exit", "seconds", "status")}), len(result["files"]), "picture(s)")
    return 0 if result["files"] else 1


if __name__ == "__main__":
    sys.exit(main())
