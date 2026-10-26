#!/opt/homebrew/bin/python3 -I
"""Print the per-run switches that turn off every Codex connector and plugin, one argument per line.

Codex loads the user's MCP servers (company connectors such as Atlassian, Netlify and Rootly) and many
plugins (computer use, browsers, and remote ones such as Gmail, Outlook, Google Drive, GitHub, Vercel),
and the user adds more over time. Helper runs get none of them. Plugins go off with Codex's own feature
switches (`--disable plugins` and `--disable remote_plugin`; a -c switch per remote plugin does nothing,
tested 2026-10-26). MCP servers have no such switch, so this asks Codex for its current servers and
switches each one off, so a new one is covered too, then asks Codex again with the switches to prove
nothing is left on. Nothing in Codex's own settings changes: these are switches for one run.

Usage (zsh): OFF=("${(@f)$(tools/helpers/codex-off.py)}") || exit 1
             nerdy ai-accounts codex 1 exec ... "${OFF[@]}" ...
It exits non-zero, printing nothing on stdout, when Codex can't be asked or a name can't be switched
off safely, so a run that uses it can stop instead of starting with something left on.
"""
import json
import re
import subprocess
import sys

NERDY = "/Users/tony.guillaro/.local/bin/nerdy"
ACCOUNT = sys.argv[1] if len(sys.argv) > 1 else "1"
# A -c key is a dotted path, so a name with a dot (or anything unusual) would switch off the wrong thing.
SAFE = re.compile(r"^[A-Za-z0-9_@-]+$")
FEATURES = ["plugins", "remote_plugin", "apps", "computer_use", "browser_use", "browser_use_external",
            "tool_suggest", "skill_mcp_dependency_install"]


def codex_json(*args, switches=()):
    out = subprocess.run([NERDY, "ai-accounts", "codex", ACCOUNT, *args, "--json", *switches],
                         stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(f"codex {' '.join(args)} --json failed with exit {out.returncode}")
    return json.loads(out.stdout)


def loads_with(switches):
    """Whether Codex still loads its settings with these switches."""
    try:
        codex_json("mcp", "list", switches=switches)
        return True
    except Exception:
        return False


def main():
    features = [arg for f in FEATURES for arg in ("--disable", f)]
    try:   # with plugins off, the servers that plugins bring (computer use's, the Codex app's) are gone
        servers = [s["name"] for s in codex_json("mcp", "list", switches=features)]
    except Exception as e:   # never print Codex's output itself: server entries can describe sign-ins
        print(f"codex-off: couldn't list Codex's servers ({type(e).__name__}: {e})", file=sys.stderr)
        return 1
    bad = [n for n in servers if not SAFE.match(n)]
    if bad:
        print(f"codex-off: can't switch these off safely: {', '.join(bad)}", file=sys.stderr)
        return 1
    args = list(features)
    for name in servers:
        switch = ["-c", f"mcp_servers.{name}.enabled=false"]
        if loads_with(features + switch):   # a switch for a server Codex doesn't define stops it starting
            args += switch
    try:
        left = [s["name"] for s in codex_json("mcp", "list", switches=args) if s.get("enabled")]
        left += [p["pluginId"] for p in codex_json("plugin", "list", switches=args)["installed"] if p.get("enabled")]
    except Exception as e:
        print(f"codex-off: Codex won't start with the switches ({type(e).__name__}: {e})", file=sys.stderr)
        return 1
    if left:
        print(f"codex-off: still on with the switches: {', '.join(left)}", file=sys.stderr)
        return 1
    print("\n".join(args))
    print(f"codex-off: plugins off, and {len(servers)} servers checked off for this run", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
