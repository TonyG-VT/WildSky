# Test results

Newest first. Each entry: date, what ran, on which commit, the result, and what it can't show.

## 2026-10-26

- **Safety guard** (`.claude/hooks/test_guard.py`): 165 of 165 checks passed. They cover the blocked and allowed tools of every guarded service, and shell commands that publish, deploy, delete on GitHub, force-push or push elsewhere. The push checks also ran against real temporary git repos.
  - Live, in the user's thread in Bypass permissions mode: the hook blocked its shell canary, its MCP canary (`mcp__netlify__netlify-user-services-reader`) and Claude in Chrome. The deny rules blocked their shell canary, a mail tool (on a temporary deny rule for a harmless read tool) and Claude in Chrome (with the hook briefly lifted for that one read tool). Netlify's, PostHog's, Jira's and Rootly's write tools disappeared from the tool list at once.
  - Can't show: the guard can't see inside a script file that a command runs. It's a guard against mistakes and tricks, not a sandbox.
- **Commit checks** (`tools/checks/precommit.py --test`): passed. A planted fake Tripo key is caught in a text file and inside a compressed .blend; the retired name is caught in game files and allowed in the records of the user's words.
