"""Checks run before every commit (.githooks/pre-commit) and push (.githooks/pre-push).

A commit is blocked when a file in it:
- holds something that looks like a key or token (Tripo, OpenRouter, ElevenLabs, GitHub
  and others). .blend files are checked too, compressed ones included, because the Tripo
  add-on saves its key inside every .blend file saved while a key is set;
- uses the companion's retired name (the user's words, 2026-10-26, are in docs/decisions.md).
  Only the files that record the user's own words and the original brief may contain it;
- is over 50 MB and not stored with Git LFS (GitHub refuses files over 100 MB).
When gitleaks is installed, it also scans the staged changes. When the commit touches the slice
contract, the IXL groups or their tool (docs/slice/, docs/learning/, tools/slice/), it runs
tools/slice/contract.mjs on those files as the commit will hold them (this part needs node).

Problems are reported by file and line, never by printing the secret itself.

Usage:
  precommit.py            check the staged files (what the next commit will hold)
  precommit.py --all      check every file in HEAD (and the slice files as HEAD holds them)
  precommit.py --test     check that it catches planted mistakes (a fake key, the retired name, a broken contract)
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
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
SLICE_DIRS = ("docs/slice/", "docs/learning/", "tools/slice/")
SLICE_TOOL = "tools/slice/contract.mjs"
SLICE_CONTRACT = "docs/slice/contract.yaml"
SLICE_OUTPUT = "docs/slice/generated/assets.md"     # one of the generated files, for the self-test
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
        names = git("diff", "--cached", "--name-only", "--no-renames", "--diff-filter=ACM", "-z").split(b"\0")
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


def find_node():
    for candidate in (shutil.which("node"), os.path.expanduser("~/.local/share/fnm/aliases/default/bin/node"),
                      "/opt/homebrew/bin/node"):
        if candidate and os.access(candidate, os.X_OK):
            return candidate
    return None


def slice_check(files):
    """Run the slice contract check on these files ({path: bytes}) in a scratch copy of their folders."""
    node = find_node()
    if not node:
        return ["the slice contract check needs node, and it wasn't found (it's installed with fnm)"]
    with tempfile.TemporaryDirectory() as tmp:
        for path, content in files.items():
            dest = os.path.join(tmp, path)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(content)
        os.symlink(os.path.abspath("node_modules"), os.path.join(tmp, "node_modules"))
        out = subprocess.run([node, os.path.join(tmp, SLICE_TOOL), "check"], capture_output=True, text=True)
    if out.returncode == 0:
        return []
    return ["the slice contract check failed (npm run slice:check runs it on the working tree):\n"
            + (out.stdout + out.stderr).strip()]


def run_slice_check(mode):
    """When a commit touches the slice files, check them as it will hold them (as HEAD holds them for --all).
    Renames count as a deletion plus an addition, so moving a file out of the slice folders is seen."""
    if mode == "staged":
        touched = [n.decode() for n in git("diff", "--cached", "--name-only", "--no-renames", "-z").split(b"\0") if n]
        if not any(n.startswith(SLICE_DIRS) for n in touched):
            return []
        listing, prefix = git("ls-files", "-z", "--", *SLICE_DIRS), ":"
    else:
        listing, prefix = git("ls-tree", "-r", "--name-only", "-z", "HEAD", "--", *SLICE_DIRS), "HEAD:"
    names = [n.decode() for n in listing.split(b"\0") if n]
    if not names:
        return []
    if SLICE_TOOL not in names:
        return [f"the slice files are still here but their check, {SLICE_TOOL}, is not; restore it, or remove "
                "the slice files too"]
    return slice_check({path: content for path, _, content in read_blobs([(n, prefix + n) for n in names])})


def slice_self_test():
    """Run the slice part on a scratch repo holding a copy of the slice files. Commits that keep them right
    pass, and so does one that leaves a broken contract unstaged; a broken sum, a deleted check, a generated
    file moved out of the slice folders and a hand-edited generated file are blocked, in the staged files
    and in HEAD."""
    files = {}
    for folder in SLICE_DIRS:
        for root, _, names in os.walk(folder):
            for name in names:
                path = os.path.join(root, name)
                with open(path, "rb") as f:
                    files[path] = f.read()
    if not files:
        return True
    if SLICE_TOOL not in files or SLICE_CONTRACT not in files or SLICE_OUTPUT not in files:
        return False
    broken = files[SLICE_CONTRACT].replace(b"home: 3", b"home: 4", 1)
    if broken == files[SLICE_CONTRACT]:
        return False
    here = os.getcwd()
    quiet = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false",
             "-c", "user.name=self-test", "-c", "user.email=self-test@localhost"]

    def write(path, content):
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "wb") as f:
            f.write(content)

    def reset():
        git("reset", "-q", "--hard")
        git("clean", "-qfd")

    with tempfile.TemporaryDirectory() as tmp:
        os.chdir(tmp)
        try:
            for path, content in files.items():
                write(path, content)
            write(".gitignore", b"node_modules\n")
            write("README.md", b"scratch\n")
            os.symlink(os.path.join(here, "node_modules"), "node_modules")
            git("init", "-q")
            git("add", "-A")
            git(*quiet, "commit", "-qm", "base")
            results = [not run_slice_check("all")]                      # HEAD as it is passes
            write("README.md", b"changed\n")
            git("add", "README.md")
            write(SLICE_CONTRACT, broken)
            results.append(not run_slice_check("staged"))               # no slice file staged: skipped
            write("docs/slice/README.md", files.get("docs/slice/README.md", b"") + b"\n")
            git("add", "docs/slice/README.md")
            results.append(not run_slice_check("staged"))               # reads the index, not the broken working copy
            git("add", SLICE_CONTRACT)
            results.append(bool(run_slice_check("staged")))             # a broken sum, staged
            reset()
            git("rm", "-q", "--cached", SLICE_TOOL)
            results.append(bool(run_slice_check("staged")))             # the check deleted
            reset()
            git("mv", "docs/slice/generated/overview.md", "overview-old.md")
            results.append(bool(run_slice_check("staged")))             # a generated file moved away
            reset()
            write(SLICE_OUTPUT, files[SLICE_OUTPUT] + b"\nhand edit\n")
            git("add", SLICE_OUTPUT)
            results.append(bool(run_slice_check("staged")))             # a generated file edited by hand
            reset()
            write(SLICE_CONTRACT, broken)
            git("add", SLICE_CONTRACT)
            git(*quiet, "commit", "-qm", "broken")
            results.append(bool(run_slice_check("all")))                # a broken sum in HEAD
        finally:
            os.chdir(here)
    return all(results) and not slice_check(files)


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
    slice_ok = slice_self_test()
    print("precommit self-test:", "passed" if ok and slice_ok else
          "FAILED" + ("" if ok else " (key or name checks)") + ("" if slice_ok else " (slice contract check)"))
    return 0 if ok and slice_ok else 1


def main():
    os.chdir(git("rev-parse", "--show-toplevel").decode().strip())
    if "--test" in sys.argv:
        return self_test()
    mode = "all" if "--all" in sys.argv else "staged"
    problems = []
    for path, size, content in read_blobs(files_to_check(mode)):
        problems += check(path, size, content)
    problems += run_gitleaks(mode)
    problems += run_slice_check(mode)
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
