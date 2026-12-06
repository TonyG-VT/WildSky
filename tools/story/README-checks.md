# Story room checks

Run the checks with Node 22 from the repository root. Each accepts `--root DIR` (default current directory), `--config FILE` (default `tools/story/story.config.json` under that root), `--json` for a machine-readable report, and repeatable `--off CHECK_ID` to silence individual checks. Config paths are relative to the root. Exit codes are 0 for a pass, 1 for failed checks, and 2 for bad input or usage. Warnings count as failures with `--strict`. The file layouts and rule settings are in [FORMATS.md](FORMATS.md).

Set `game` to run the examples against the clean kite-shop fixture.

```sh
game=tools/story/test/checks/clean
```

**facts_check** validates fact ids, kinds, statuses, sources and approvals, and checks the names register for duplicate entries and source evidence. It locates each cited quote and checks that words attributed to the user come from the user’s part of the decisions log. Add `--list-proposed` to print the facts and names awaiting approval.

```text
$ node tools/story/facts_check.mjs --root "$game"
Facts by status: approved=2, proposed=1
Facts by source type: plan=1, user=1, proposal=1
facts_check: 3 facts, 3 names, 0 fails, 0 warnings
```

**beat_check** follows the beats in order, checking required fields, causes, arrivals, replies, pacing, and references to people, facts and lines. It totals talk time without player control by scene and lists every record with controls off. Use `--no-lines` to skip line and group lookups while drafting.

```text
$ node tools/story/beat_check.mjs --root "$game"
pier talk without control: 0s
Records with controls off: none
beat_check: 3 records, 0 fails, 0 warnings
```

**names_gate** checks spoken and on-screen words against registered names, their forms and the ordinary capitals in the config. It flags unknown and restricted names, warns when a text uses a proposed name, and counts uses. Add `--built DIR` to search generated JS, HTML, JSON and text files for blocked names too.

```text
$ node tools/story/names_gate.mjs --root "$game"
Gull Pier (user): 1
Ines (plan): 1
names_gate: 4 texts, 2 names used, 0 fails, 0 warnings
```

**facts_gate** checks each spoken line’s fact list for unknown, rejected or proposed facts. Use `--changed ID [ID...]` to print every affected line and beat, or `--list-proposed` to list each proposed fact with the ids of the lines and beats that use it.

```text
$ node tools/story/facts_gate.mjs --root "$game"
facts_gate: 3 lines, 0 fails, 0 warnings
```

**user_lines** checks that each user line preserves its original words after applying its recorded fixes in order. Supply `--log FILE` once per decisions log to check those original words against any of the supplied logs. Use `--list` for a plain list of user line ids, one per line.

```text
$ node tools/story/user_lines.mjs --root "$game" --log docs/decisions.md
user_lines: 1 user line, 0 fails, 0 warnings
```

**game_rules_lines** applies the config’s line rules for group sizes, word limits, numbers, digits, banned words and allowed spellings. It also checks spelling on screen and detects duplicate versions within each spoken group.

```text
$ node tools/story/game_rules_lines.mjs --root "$game"
game_rules_lines: 3 lines, 1 screen text, 0 fails, 0 warnings
```

**spread_check** looks for repetitive line groups using the config’s spread thresholds. It checks opening words, word overlap, sentence shapes and lengths. Its group rows show which openings recur and how much the closest pair overlaps.

```text
$ node tools/story/spread_check.mjs --root "$game"
ines.hello  3 lines, openers mind (1), could (1), wind's (1), highest pair overlap 0.00
spread_check: 1 group, 0 fails, 0 warnings
```

**design_leak** reports phrases of four or more words shared by a spoken or screen text and a design file, with the file and line number for review. It skips common-word runs and wording supplied by the user. A whole line credited to the plan gets an informational finding. Use `--strict` when a shared-phrase warning should fail the command.

```text
$ node tools/story/design_leak.mjs --root "$game"
design_leak: 3 lines, 1 screen text, 1 design file, 0 fails, 0 warnings
```

## Self-test

Run both commands from the repository root. The second also disables each planted fault’s check and verifies its finding disappears. Fixtures for each run are assembled in a temporary directory.

```sh
node tools/story/selftest-checks.mjs
node tools/story/selftest-checks.mjs --prove-it-can-fail
```
