"""Nerdy Games safety guard: a Claude Code PreToolUse hook.

In every permission mode (Bypass included) it blocks:
- the tools of the connected outside services that could publish, send, delete or
  otherwise change something there: Netlify, PostHog, mail, Google Drive, Jira and
  Confluence, Rootly, and Claude in Chrome (the user's own Chrome). Their read-only
  tools keep working.
- shell commands (Bash, and commands typed into the user's Terminal panel) that
  publish a package, deploy to a hosting service, sign the GitHub CLI out, delete
  anything on GitHub, create or change a GitHub repo, touch any repo other than the
  user's TonyG-VT/Aetherwild, or push in a way that could erase history there.

The user approved this guard with the Aetherwild plan on 2026-10-26. The same file is
in ~/Code/nerdy-games/.claude/hooks/ and in the Aetherwild repo's .claude/hooks/;
keep the two identical.

Exit code 2 blocks the call, and the message on stderr goes back to Claude. When the
guard can't check a call it should look at, it blocks it (fails closed). It is a guard
against mistakes and tricks, not a sandbox: it can't see inside a script file that a
command runs.

Tests: `/opt/homebrew/bin/python3 -I test_guard.py` in this folder. For a live test,
the tool mcp__netlify__netlify-user-services-reader and any shell command containing
guard-canary-hook are blocked by this hook only; mcp__netlify__netlify-team-services-reader
and the command guard-canary-deny are blocked only by the deny rules in settings.json.
"""

import json
import os
import re
import shlex
import subprocess
import sys
import time

CLT = "/Library/Developer/CommandLineTools"
ALLOWED_REPO = "tonyg-vt/aetherwild"
ALLOWED_URL = re.compile(r"github\.com[:/]+tonyg-vt/(aetherwild|riverheart)(\.git)?/*$", re.I)

HOOK_CANARY_TOOL = "mcp__netlify__netlify-user-services-reader"
HOOK_CANARY_TEXT = "guard-canary-hook"

MAIL = "f77ed29b-04eb-40be-8dba-4ad6c91a163e"
DRIVE = "1caff171-88f6-41db-b8f3-495b956fe09e"

# For each guarded server: which of its tools only read.
READ_ONLY = {
    "netlify": lambda t: t.endswith("-reader") or t == "get-netlify-coding-context",
    "posthog": lambda t: False,
    "claude-in-chrome": lambda t: False,
    "rootly": lambda t: t in {"get_schema", "list_tools", "tool_search", "tags"},
    "atlassian": lambda t: re.match(r"(get|search|lookup|fetch|atlassianUserInfo)", t) is not None,
    MAIL: lambda t: re.match(r"(get|list|search)_", t) is not None,
    DRIVE: lambda t: re.match(r"(get|list|search|read|download)_", t) is not None,
}
SERVICE = {
    "netlify": "Netlify",
    "posthog": "PostHog",
    "claude-in-chrome": "Claude in Chrome (the user's own Chrome)",
    "rootly": "Rootly",
    "atlassian": "Jira and Confluence",
    MAIL: "mail",
    DRIVE: "Google Drive",
}

# Connectors added through claude.ai get an ID for a server name, and the ID can change
# when one is reconnected, so the mail and Drive tools that write are blocked by name on
# any server whose name is an ID.
CONNECTOR_WRITE_TOOLS = {
    "send_message", "reply", "forward", "create_draft", "update_draft", "delete_draft",
    "create_label", "update_label", "delete_label", "label_message", "label_thread",
    "unlabel_message", "unlabel_thread", "update_message_labels", "trash_message",
    "trash_thread", "untrash_message", "untrash_thread", "mark_message_spam",
    "mark_thread_spam", "unmark_message_spam", "unmark_thread_spam",
    "apply_sensitive_message_label", "apply_sensitive_thread_label",
    "share_file", "trash_file", "copy_file", "create_file", "update_file",
}
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

# Tools that run a shell command, and the input field that holds it.
SHELL_TOOLS = {"Bash": "command", "mcp__terminal__run_in_terminal": "command"}

# Shell words that come before the real command.
PREFIX_WORDS = {
    "sudo", "exec", "time", "nohup", "command", "builtin", "nice", "noglob", "caffeinate",
    "then", "do", "else", "elif", "if", "while", "until", "!", "{", "}", "$",
}
DEPLOY_CLIS = {"netlify", "netlify-cli", "ntl", "vercel", "surge", "gh-pages"}
PACKAGE_MANAGERS = {"npm", "pnpm", "yarn", "bun"}
RELEASE_TOOLS = {"lerna", "changeset", "np", "release-it", "semantic-release"}
GH_REPO_WRITES = {"create", "delete", "edit", "rename", "archive", "unarchive", "fork", "transfer"}
GH_WRITES = {
    "create", "new", "edit", "delete", "close", "reopen", "merge", "comment", "review",
    "upload", "transfer", "lock", "unlock", "pin", "unpin", "archive", "unarchive",
    "rename", "develop", "ready", "set", "remove", "add", "sync", "fork", "enable",
    "disable", "run", "rerun", "cancel",
}
GH_FLAGS_WITH_VALUE = {
    "-R", "--repo", "-X", "--method", "-H", "--header", "-f", "-F", "--field", "--raw-field",
    "--input", "-q", "--jq", "-t", "--template", "--hostname", "-p", "--preview",
}

# A risky command in command position, for lines the guard can't split into words.
RISKY_COMMAND = re.compile(
    r"(^|[;&|(`{\n]|\$\(|\b(then|do|xargs|npx|exec|sudo|env|nohup|time|eval)\b|\S=\S*)\s*['\"]?(\S*/)?"
    r"(git\b[^;&|\n]*\b(push|remote|config)\b|gh\b|(npm|pnpm|yarn|bun)\b[^;&|\n]*\bpublish\b"
    r"|(netlify|netlify-cli|ntl|vercel|surge|gh-pages)\b"
    r"|(firebase|wrangler|fly|flyctl)\b[^;&|\n]*\b(deploy|publish|pages)\b"
    r"|(lerna|changeset|np|release-it|semantic-release)\b"
    r"|(sh|bash|zsh|dash)\b[^;&|\n]*\s-\w*c\b)"
)


class Blocked(Exception):
    pass


# ---------- MCP tools ----------

def check_mcp(name):
    if name == HOOK_CANARY_TOOL:
        raise Blocked("this is the guard's test tool (its canary), blocked on purpose")
    server, _, tool = name[len("mcp__"):].partition("__")
    is_read = READ_ONLY.get(server)
    if server in ("posthog", "claude-in-chrome"):
        raise Blocked(f"{SERVICE[server]}: all of its tools can publish, send, delete or change "
                      "something there, so the studio blocks them all")
    if is_read is not None:
        if not is_read(tool):
            raise Blocked(f"{SERVICE[server]}: in the studio only its read-only tools are allowed, "
                          f"and {tool} could publish, send, delete or change something there")
    elif UUID.fullmatch(server) and tool in CONNECTOR_WRITE_TOOLS:
        raise Blocked(f"{tool} could send, share, change or delete mail or files on a connected account")


def mcp_is_guarded(name):
    server = name[len("mcp__"):].partition("__")[0]
    return server in READ_ONLY or UUID.fullmatch(server) is not None


# ---------- shell commands ----------

def split_segments(text):
    """Split a command line into simple commands, each a list of words.

    Raises ValueError when the line can't be split (for example an unclosed quote)."""
    lex = shlex.shlex(text.replace("`", " ; "), posix=True, punctuation_chars=";&|()<>")
    lex.whitespace_split = True
    segments, current, skip_next = [], [], False
    for token in lex:
        if token and set(token) <= set(";&|()<>"):
            if set(token) & set(";|()") or token in ("&", "&&"):
                if current:
                    segments.append(current)
                current = []
            else:
                skip_next = True  # a redirection: the next word is its target
            continue
        if skip_next:
            skip_next = False
            continue
        current.append(token)
    if current:
        segments.append(current)
    return segments


def program(word):
    base = os.path.basename(word)
    return re.sub(r"(?<=.)@.*$", "", base)  # npx netlify-cli@17 -> netlify-cli


def find_command(words):
    """Skip prefixes such as VAR=1, sudo, env, timeout, npx -y; return (env, name, args)."""
    env, i = {}, 0
    while i < len(words):
        w = words[i]
        name = program(w)
        assignment = re.fullmatch(r"([A-Za-z_][A-Za-z0-9_]*)=(.*)", w)
        if assignment:
            env[assignment.group(1)] = assignment.group(2)
            i += 1
        elif name in PREFIX_WORDS:
            i += 1
        elif name == "env":
            i += 1
            while i < len(words) and (words[i].startswith("-") or "=" in words[i]):
                assignment = re.fullmatch(r"([A-Za-z_][A-Za-z0-9_]*)=(.*)", words[i])
                if assignment:
                    env[assignment.group(1)] = assignment.group(2)
                i += 1
        elif name in ("timeout", "gtimeout"):
            i += 1
            while i < len(words) and words[i].startswith("-"):
                i += 1
            i += 1  # the duration
        elif name == "xargs":
            i += 1
            while i < len(words) and words[i].startswith("-"):
                if words[i] in ("-I", "-J", "-n", "-L", "-P", "-s", "-E", "-d", "-R"):
                    i += 1
                i += 1
        elif name in ("npx", "bunx", "pnpx"):
            i += 1
            while i < len(words) and words[i].startswith("-"):
                if words[i] in ("-p", "--package"):
                    i += 1
                i += 1
        elif name in ("pnpm", "yarn") and i + 1 < len(words) and words[i + 1] == "dlx":
            i += 2
        elif name == "npm" and i + 1 < len(words) and words[i + 1] in ("exec", "x"):
            i += 2
            while i < len(words) and words[i].startswith("-"):
                i += 1
        else:
            return env, name, words[i + 1:]
    return env, None, []


def url_like(word):
    return ("://" in word or re.match(r"[\w.-]+@[\w.-]+:", word) is not None
            or word.startswith(("/", "./", "../", "~")))


def check_url(url, what):
    if not ALLOWED_URL.search(url.rstrip("/")):
        raise Blocked(f"{what} {url}: the studio only works with the user's repo "
                      "https://github.com/TonyG-VT/Aetherwild.git")


def git(cwd, *args):
    """Run git; until Xcode's license is accepted, Apple's git runs only from the Command Line Tools."""
    out = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=5)
    if out.returncode != 0 and "license" in out.stderr and os.path.isdir(CLT):
        out = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=5,
                             env=dict(os.environ, DEVELOPER_DIR=CLT))
    return out


def run_git(cwd, *args):
    out = git(cwd, *args)
    if out.returncode != 0:
        raise Blocked("couldn't check where this push would go (git said: "
                      f"{(out.stderr or out.stdout).strip()[:200]})")
    return out.stdout


def check_git(args, cwd):
    i = 0
    while i < len(args) and args[i].startswith("-"):
        a = args[i]
        if a in ("-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path") and i + 1 < len(args):
            if a == "-C":
                cwd = os.path.join(cwd, os.path.expanduser(args[i + 1]))
            elif a == "-c":
                check_git_config_pair(args[i + 1])
            i += 2
            continue
        i += 1
    if i >= len(args):
        return
    sub, rest = args[i], args[i + 1:]
    if sub == "push":
        check_push(rest, cwd)
    elif sub == "remote":
        check_remote(rest)
    elif sub == "config":
        check_config(rest)


def check_git_config_pair(pair):
    key, _, value = pair.partition("=")
    key = key.lower()
    if re.fullmatch(r"remote\..+\.(url|pushurl)", key):
        check_url(value, "a remote set to")
    elif re.fullmatch(r"url\..+\.(insteadof|pushinsteadof)", key):
        raise Blocked("rewriting git URLs could send a push somewhere other than the user's repo")


def check_config(rest):
    if any(a in ("--get", "--get-all", "--get-regexp", "-l", "--list", "--unset", "--unset-all",
                 "--remove-section", "--show-origin") for a in rest):
        return
    words = [a for a in rest if not a.startswith("-")]
    if len(words) >= 2:
        check_git_config_pair(f"{words[0]}={words[1]}")


def check_remote(rest):
    if not rest or rest[0] not in ("add", "set-url") or "--delete" in rest:
        return
    for w in rest[1:]:
        if not w.startswith("-") and url_like(w):
            check_url(w, "adding a remote for")


def check_push(rest, cwd):
    positional, i = [], 0
    while i < len(rest):
        a = rest[i]
        if a in ("--force", "--force-with-lease", "--force-if-includes", "--mirror", "--delete",
                 "--prune") or a.startswith(("--force-with-lease=", "--force-if-includes=")):
            raise Blocked(f"git push {a} could erase history or branches in the user's repo")
        if a in ("-o", "--push-option", "--repo", "--receive-pack", "--exec") and i + 1 < len(rest):
            if a == "--repo":
                positional.insert(0, rest[i + 1])
            i += 2
            continue
        if a.startswith("--repo="):
            positional.insert(0, a.split("=", 1)[1])
        elif re.fullmatch(r"-[A-Za-z]+", a):
            if set(a[1:]) & set("fd"):
                raise Blocked(f"git push {a} could erase history or branches in the user's repo")
        elif not a.startswith("-"):
            positional.append(a)
        i += 1
    for refspec in positional[1:]:
        if refspec.startswith(("+", ":")):
            raise Blocked(f"the refspec {refspec} would force-push or delete a branch in the user's repo")
    if positional and url_like(positional[0]):
        check_url(positional[0], "pushing to")
        return
    remotes = [positional[0]] if positional else run_git(cwd, "remote").split()
    for remote in remotes:
        for url in run_git(cwd, "remote", "get-url", "--push", "--all", remote).split():
            check_url(url, f"the remote {remote} points to")


def check_gh(args, env, cwd):
    repo, words, method, has_fields, i = env.get("GH_REPO"), [], None, False, 0
    while i < len(args):
        a = args[i]
        if a in GH_FLAGS_WITH_VALUE and i + 1 < len(args):
            value = args[i + 1]
            if a in ("-R", "--repo"):
                repo = value
            elif a in ("-X", "--method"):
                method = value.upper()
            elif a in ("-f", "-F", "--field", "--raw-field", "--input"):
                has_fields = True
            i += 2
            continue
        if a.startswith("--repo="):
            repo = a.split("=", 1)[1]
        elif a.startswith("-R") and len(a) > 2:
            repo = a[2:]
        elif a.startswith("--method="):
            method = a.split("=", 1)[1].upper()
        elif a.startswith("-X") and len(a) > 2:
            method = a[2:].upper()
        elif a.startswith(("--field=", "--raw-field=", "--input=")) or re.fullmatch(r"-[fF].+", a):
            has_fields = True
        elif not a.startswith("-"):
            words.append(a)
        i += 1
    if not words:
        return
    group, sub = words[0], (words[1] if len(words) > 1 else "")
    if group == "auth" and sub == "logout":
        raise Blocked("signing the GitHub CLI out (accounts stay signed in)")
    if group == "repo" and sub in GH_REPO_WRITES:
        raise Blocked(f"gh repo {sub}: the studio only works in the existing TonyG-VT/Aetherwild "
                      "repo, and changing its settings or deleting it is the user's call")
    if group == "gist" and sub in ("create", "new", "edit", "delete", "rename"):
        raise Blocked("publishing or changing a GitHub gist")
    if sub == "delete" or (group in ("secret", "variable") and sub == "remove"):
        raise Blocked(f"gh {group} {sub}: deleting on GitHub is the user's call")
    if group == "api" and (method not in (None, "GET", "HEAD") or (method is None and has_fields)):
        raise Blocked("gh api calls that change GitHub (only reading is allowed)")
    if sub in GH_WRITES and repo:
        name = repo.lower().removesuffix(".git").rstrip("/").split("github.com/")[-1]
        if name != ALLOWED_REPO:
            raise Blocked(f"gh {group} {sub} on {repo}: the studio only works in TonyG-VT/Aetherwild")
    elif sub in GH_WRITES:
        # gh works on the repo of the current folder: check where its remotes point
        out = git(cwd, "remote", "-v")
        if out.returncode == 0:
            for url in re.findall(r"^\S+\s+(\S+)", out.stdout, re.M):
                check_url(url, f"gh {group} {sub} works on the repo here, whose remote is")


def check_segment(words, cwd, depth):
    env, name, args = find_command(words)
    if name is None:
        return
    if name in ("sh", "bash", "zsh", "dash"):
        for j, a in enumerate(args):
            if re.fullmatch(r"-[A-Za-z]*c[A-Za-z]*", a) and j + 1 < len(args):
                check_command(args[j + 1], cwd, depth + 1)
                break
        return
    if name == "eval":
        check_command(" ".join(args), cwd, depth + 1)
    elif name == "git":
        check_git(args, cwd)
    elif name == "gh":
        check_gh(args, env, cwd)
    elif name in DEPLOY_CLIS:
        raise Blocked(f"{name} deploys to an outside hosting service; builds are served from this Mac")
    elif name == "firebase" and any("deploy" in a for a in args):
        raise Blocked("firebase deploy publishes to an outside hosting service")
    elif name == "wrangler" and any(a in ("deploy", "publish", "pages") for a in args):
        raise Blocked("wrangler deploy publishes to an outside hosting service")
    elif name in ("fly", "flyctl") and "deploy" in args:
        raise Blocked("fly deploy publishes to an outside hosting service")
    elif name in PACKAGE_MANAGERS and "publish" in args:
        raise Blocked(f"{name} publish would publish a package publicly")
    elif name in RELEASE_TOOLS and ("publish" in args or name in ("np", "release-it", "semantic-release")):
        raise Blocked(f"{name} publishes a package or release")


def check_line(line, cwd, depth):
    """Check one line; returns the working directory after it (a `cd` changes it)."""
    try:
        segments = split_segments(line)
    except ValueError:
        if RISKY_COMMAND.search(line):
            raise Blocked("couldn't split this command into words to check it (an unclosed "
                          "quote?); put it in a script file, or split it into simpler commands")
        return cwd
    for words in segments:
        if words and program(words[0]) in ("cd", "pushd") and len(words) > 1:
            cwd = os.path.join(cwd, os.path.expanduser(words[1]))
            continue
        check_segment(words, cwd, depth)
    return cwd


def check_command(command, cwd, depth=0):
    if depth > 4:
        raise Blocked("the command nests shells too deeply to check")
    if HOOK_CANARY_TEXT in command:
        raise Blocked("this command contains the guard's test word (its canary), blocked on purpose")
    try:
        split_segments(command)
        lines = [command.replace("\n", " ; ")]
    except ValueError:
        lines = command.split("\n")  # a here-document with an apostrophe, for example
    for line in lines:
        cwd = check_line(line, cwd, depth)


# ---------- main ----------

def log_block(tool, reason):
    try:
        path = os.environ.get("NERDY_GUARD_LOG") or os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "..", "guard-blocks.log")
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps({"time": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "tool": tool,
                                "reason": reason}) + "\n")
    except OSError:
        pass


def block(tool, reason):
    log_block(tool, reason)
    sys.stderr.write(
        f"Blocked by the Nerdy Games safety guard (.claude/hooks/guard.py): {reason}. "
        "The user approved this guard on 2026-10-26. Don't look for a way around it; if the "
        "work truly needs this, tell the user what you need and why.\n")
    sys.exit(2)


def main():
    raw = sys.stdin.read()
    try:
        data = json.loads(raw)
        name = str(data.get("tool_name") or "")
        tool_input = data.get("tool_input") or {}
        cwd = str(data.get("cwd") or os.getcwd())
    except Exception:
        if re.search(r'"tool_name"\s*:\s*"(Bash|mcp__)', raw):
            block("unknown", "the guard couldn't read this call's details")
        return
    try:
        if name in SHELL_TOOLS:
            check_command(str(tool_input.get(SHELL_TOOLS[name]) or ""), cwd)
        elif name.startswith("mcp__"):
            check_mcp(name)
    except Blocked as e:
        block(name, str(e))
    except Exception as e:  # fail closed on the calls the guard looks at
        command = str(tool_input.get(SHELL_TOOLS.get(name, ""), "") if isinstance(tool_input, dict) else "")
        if (name.startswith("mcp__") and mcp_is_guarded(name)) or RISKY_COMMAND.search(command):
            block(name, f"the guard hit an error while checking this call ({type(e).__name__}: {e})")


if __name__ == "__main__":
    main()
