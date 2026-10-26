"""Checks run before every commit (.githooks/pre-commit) and push (.githooks/pre-push).

A commit is blocked when a file in it:
- holds something that looks like a key or token (Tripo, OpenRouter, ElevenLabs, GitHub
  and others). .blend files are checked too, compressed ones included, because the Tripo
  add-on saves its key inside every .blend file saved while a key is set;
- uses the companion's retired name (the user's words, 2026-10-26, are in docs/decisions.md).
  Only the files that record the user's own words and the original brief may contain it;
- is over 50 MB and not stored with Git LFS (GitHub refuses files over 100 MB).
When gitleaks is installed, it also scans the staged changes.

Problems are reported by file and line, never by printing the secret itself.

Usage:
  precommit.py            check the staged files (what the next commit will hold)
  precommit.py --all      check every file in HEAD
  precommit.py --test     check that it catches a planted fake key
"""

import os
import re
import shutil
import subprocess
import sys
from compression import zstd

CLT = "/Library/Developer/CommandLineTools"
MAX_BYTES = 50 * 1024 * 1024
LFS_POINTER = b"version https://git-lfs.github.com/spec/v1"
ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"

SECRET_PATTERNS = [
    ("a Tripo key", rb"tsk_[!-~]{20,}"),
    ("an OpenRouter key", rb"sk-or-v1-[0-9a-fA-F]{20,}"),
    ("an Anthropic key", rb"sk-ant-[A-Za-z0-9_\-]{20,}"),
    ("an OpenAI-style key", rb"\bsk-(?:proj-)?[A-Za-z0-9_\-]{32,}"),
    ("an ElevenLabs-style key", rb"\bsk_[0-9a-fA-F]{32,}"),
    ("a GitHub token", rb"\bgh[opsur]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}"),
    ("an AWS key", rb"\bAKIA[0-9A-Z]{16}\b"),
    ("a Google API key", rb"\bAIza[0-9A-Za-z_\-]{35}\b"),
    ("a Slack token", rb"\bxox[abprs]-[A-Za-z0-9\-]{10,}"),
    ("a private key", rb"-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----"),
]
SECRETS = [(label, re.compile(p)) for label, p in SECRET_PATTERNS]

# Built from parts, so this file doesn't contain the name itself.
RETIRED = "P" + "ip"
RETIRED_NAME = re.compile(rb"\b(?:" + RETIRED.encode() + rb"|" + RETIRED.upper().encode() + rb")\b")
# The original brief and the records of the user's words keep it.
RETIRED_NAME_OK = re.compile(r"^docs/(brief/|background/|decisions\.md$|plan\.md$)")
TEXT_SUFFIXES = {
    ".md", ".txt", ".json", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx", ".html", ".css",
    ".yaml", ".yml", ".toml", ".py", ".sh", ".cs", ".gd", ".tscn", ".tres", ".glsl", ".wgsl",
    ".vert", ".frag", ".csv", ".svg", ".xml", ".ini", ".cfg",
}


def git_env():
    for env in (os.environ, dict(os.environ, DEVELOPER_DIR=CLT)):
        if subprocess.run(["git", "--version"], capture_output=True, env=env).returncode == 0:
            return env
    sys.exit("precommit: git doesn't run here")


ENV = git_env()


def git(*args, data=None):
    out = subprocess.run(["git", *args], input=data, capture_output=True, env=ENV)
    if out.returncode != 0:
        sys.exit(f"precommit: git {' '.join(args)} failed: {out.stderr.decode(errors='replace').strip()}")
    return out.stdout


def files_to_check(mode):
    """Return (path, object name) pairs: staged files, or every file in HEAD."""
    if mode == "staged":
        names = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split(b"\0")
        return [(n.decode(), ":" + n.decode()) for n in names if n]
    names = git("ls-tree", "-r", "--name-only", "-z", "HEAD").split(b"\0")
    return [(n.decode(), "HEAD:" + n.decode()) for n in names if n]


def read_blobs(pairs):
    """Yield (path, size, content) using one `git cat-file --batch` run."""
    if not pairs:
        return
    request = b"".join(obj.encode() + b"\n" for _, obj in pairs)
    out = git("cat-file", "--batch", data=request)
    pos = 0
    for path, _ in pairs:
        header_end = out.index(b"\n", pos)
        header = out[pos:header_end].split()
        if header[-1] == b"missing":
            pos = header_end + 1
            continue
        size = int(header[2])
        content = out[header_end + 1:header_end + 1 + size]
        pos = header_end + 1 + size + 1
        yield path, size, content


def line_of(content, offset):
    return content.count(b"\n", 0, offset) + 1


def check(path, size, content):
    problems = []
    if size > MAX_BYTES and not content.startswith(LFS_POINTER):
        problems.append(f"{path}: {size // (1024 * 1024)} MB and not in Git LFS (the limit is 50 MB)")
    scanned = content
    if path.endswith(".blend") and content.startswith(ZSTD_MAGIC):
        try:
            scanned = zstd.decompress(content)
        except Exception:
            problems.append(f"{path}: a compressed .blend file that couldn't be unpacked to check for keys")
    for label, pattern in SECRETS:
        m = pattern.search(scanned)
        if m:
            where = f"line {line_of(scanned, m.start())}" if scanned is content else "inside the .blend file"
            problems.append(f"{path}: {where} looks like {label}")
    if os.path.splitext(path)[1].lower() in TEXT_SUFFIXES and not RETIRED_NAME_OK.match(path):
        m = RETIRED_NAME.search(content)
        if m:
            problems.append(f"{path}: line {line_of(content, m.start())} uses the companion's retired name "
                            "(the companion is Tassel)")
    return problems


def find_gitleaks():
    for candidate in (shutil.which("gitleaks"), "/opt/homebrew/bin/gitleaks",
                      os.path.expanduser("~/.local/bin/gitleaks")):
        if candidate and os.access(candidate, os.X_OK):
            return candidate
    return None


def run_gitleaks(mode):
    tool = find_gitleaks()
    if not tool:
        print("precommit: gitleaks isn't installed yet; the built-in key patterns ran instead", file=sys.stderr)
        return []
    args = [tool, "git", "--redact", "--no-banner", "--exit-code", "1"]
    args += ["--pre-commit", "--staged"] if mode == "staged" else ["--log-opts=HEAD"]
    out = subprocess.run(args + ["."], capture_output=True, text=True, env=ENV)
    if out.returncode == 1:
        return ["gitleaks found possible secrets:\n" + (out.stdout + out.stderr).strip()]
    if out.returncode != 0:
        return [f"gitleaks failed: {(out.stdout + out.stderr).strip()[:500]}"]
    return []


def self_test():
    fake = b"key = " + b"tsk_" + b"FAKEKEYFORTESTING0123456789abcdef"
    found = check("planted.txt", len(fake), fake)
    blend = zstd.compress(b"BLENDER-v405" + fake)
    found_blend = check("planted.blend", len(blend), blend)
    retired = b"Hello " + RETIRED.encode()
    found_name = check("game/dialogue.json", len(retired), retired)
    allowed_name = check("docs/decisions.md", len(retired), retired)
    clean = check("ok.md", 12, b"Tassel waves")
    ok = found and found_blend and found_name and not allowed_name and not clean
    print("precommit self-test:", "passed" if ok else "FAILED")
    return 0 if ok else 1


def main():
    if "--test" in sys.argv:
        return self_test()
    mode = "all" if "--all" in sys.argv else "staged"
    problems = []
    for path, size, content in read_blobs(files_to_check(mode)):
        problems += check(path, size, content)
    problems += run_gitleaks(mode)
    if problems:
        print("Blocked by tools/checks/precommit.py:", file=sys.stderr)
        for p in problems:
            print(" - " + p, file=sys.stderr)
        print("Remove the secret (and replace the key if it was real: docs/runbooks/key-leak.md), "
              "or fix the file, then try again.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
