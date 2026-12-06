#!/opt/homebrew/bin/python3 -I
"""Sets up the five M1 engine teams for tools/helpers/team-loop.py (kit/m1-scoring.yaml, timeline; the lead's
rulings M11, ~/ai-runs/m1-min/rulings.md).

Usage: /opt/homebrew/bin/python3 -I tools/helpers/m1-setup.py [--check] [TEAM ...]
  With no TEAM, all five. --check says what it would do and changes nothing. Run it from aetherwild/, after the
  kit (kit/assets/, kit/roost-core/, kit/harness/) is committed: each clone is made from this repo's HEAD.

For each team it makes, or checks where they already exist:
  - the team's clone ~/Code/nerdy-games/.helpers/m1-TEAM on branch helper/m1-TEAM (tools/helpers/clone.sh), and
    CLONE.tmp beside it;
  - the clone's own git name and address, "TEAM team" and m1-TEAM@aetherwild.invalid, so the team's commits
    say who made them and carry nobody's real name;
  - engine-tests/TEAM/ with the starter files in tools/helpers/m1-starters/TEAM/ (if any), committed as the
    lead's setup commit, and for Babylon its packages installed by the lead (npm, outside the team's setup);
  - CLONE/local/m1-home (the harness's M1_HOME) and CLONE/local/m1-lead/ (the lead's messages; the driver
    copies the brief in at the start);
  - for Devin, permission rules in the clone's .devin/config.json (kept out of git by clone.sh);
  - the driver's STATE_DIR ~/ai-runs/m1-teams/TEAM/config.json, and the rounds files.
It starts nothing: each driver is started on its own under nohup (the last lines it prints say how).
"""
import json
import os
import shutil
import subprocess
import sys

HOME = os.path.expanduser('~')
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__))))
HELPERS = os.path.join(HOME, 'Code/nerdy-games/.helpers')
RUNS = os.path.join(HOME, 'ai-runs/m1-teams')
STARTERS = os.path.join(REPO, 'tools/helpers/m1-starters')
NODE_BIN = os.path.join(HOME, '.local/share/fnm/aliases/default/bin')
GIT = '/usr/bin/git'

# Ruling M11's dates (Eastern time; daylight saving ended on 2026-11-01, so -05:00). Four teams start at noon on
# 2026-11-07; Babylon's Devin starts on 2026-11-08 at 03:30, half an hour after its account's room comes back at
# 03:00 (the lead checks its permission rules first). Every team builds for 72 hours from its own start, and the
# lead's Safari round is at hour 36 of each team's building.
FOUR = dict(start='2026-11-07T12:00:00-05:00', deadline='2026-11-10T12:00:00-05:00', rounds=os.path.join(RUNS, 'rounds.json'))
TEAMS = {
    'playcanvas': dict(tool='codex', account='1', ports='41000-41019', **FOUR),
    'unity': dict(tool='claude', account='2', ports='41020-41039', **FOUR),
    'godot': dict(tool='kimi', account='1', ports='41040-41059', **FOUR),
    'flax': dict(tool='claude', account='3', ports='41060-41079', **FOUR),
    'babylon': dict(tool='devin', account='1', ports='41080-41099', start='2026-11-08T03:30:00-05:00',
                    deadline='2026-11-11T03:30:00-05:00', rounds=os.path.join(RUNS, 'rounds-babylon.json')),
}
ROUNDS = {  # hour 36 of each team's building; the lead fills in "ended" when the round is over
    os.path.join(RUNS, 'rounds.json'): [{'name': 'safari', 'start': '2026-11-09T00:00:00-05:00', 'ended': None}],
    os.path.join(RUNS, 'rounds-babylon.json'): [{'name': 'safari', 'start': '2026-11-09T15:30:00-05:00', 'ended': None}],
}
# Babylon: its packages, installed by the lead so the team's first build doesn't wait on Devin's checks of npm;
# the team may add or change packages itself. Each version is at least two weeks old on 2026-11-07: Babylon
# 9.32.1 (2026-10-27) is the version the engine research checked (~/ai-runs/m1-teams/engine-terms/); the stub
# was proven on 9.34.0 and vite 8.3.6 (2026-11-05).
BABYLON_PACKAGES = {'@babylonjs/core': '9.32.1', '@babylonjs/loaders': '9.32.1', '@babylonjs/materials': '9.32.1',
                    '@babylonjs/gui': '9.32.1', '@babylonjs/havok': '1.3.14', 'vite': '8.3.5', 'typescript': '5.9.3'}
DEVIN_ALLOW = ['Exec(npm)', 'Exec(npx)', 'Exec(node)', 'Exec(git)']
LEAD = ['-c', 'user.name=Aetherwild lead', '-c', 'user.email=lead@aetherwild.invalid']


def say(*a):
    print(*a, flush=True)


def git(clone, *args, check=True, capture=True):
    r = subprocess.run([GIT, '-C', clone, *args], capture_output=capture, text=True)
    if check and r.returncode:
        sys.exit(f'm1-setup: git {" ".join(args)} in {clone} failed: {(r.stderr or r.stdout).strip()}')
    return (r.stdout or '').strip()


def write_json(path, data, dry):
    text = json.dumps(data, indent=1) + '\n'
    if os.path.exists(path):
        with open(path) as f:
            if f.read() == text:
                return 'unchanged'
    if not dry:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + '.new'
        with open(tmp, 'w') as f:
            f.write(text)
        os.replace(tmp, path)
    return 'would write' if dry else 'written'


def setup(team, spec, dry):
    clone = os.path.join(HELPERS, f'm1-{team}')
    tmp = clone + '.tmp'
    branch = f'helper/m1-{team}'
    say(f'== {team}: {spec["tool"]} account {spec["account"]}, ports {spec["ports"]}, {spec["start"]} to {spec["deadline"]}')
    # The clone
    if os.path.lexists(clone):
        if os.path.islink(clone) or not os.path.isdir(os.path.join(clone, '.git')):
            sys.exit(f'm1-setup: {clone} exists and is not a clone')
        have = git(clone, 'rev-parse', '--abbrev-ref', 'HEAD')
        if have != branch:
            sys.exit(f'm1-setup: {clone} is on {have}, not {branch}')
        say(f'   clone: there, on {branch} at {git(clone, "rev-parse", "--short", "HEAD")}')
    elif dry:
        say(f'   clone: would run tools/helpers/clone.sh m1-{team} (from {git(REPO, "rev-parse", "--short", "HEAD")})')
    else:
        r = subprocess.run([os.path.join(REPO, 'tools/helpers/clone.sh'), f'm1-{team}'], capture_output=True, text=True)
        if r.returncode:
            sys.exit(f'm1-setup: clone.sh m1-{team} failed: {(r.stderr or r.stdout).strip()}')
        say(f'   clone: {r.stdout.strip()}')
    if os.path.islink(tmp) or (os.path.exists(tmp) and not os.path.isdir(tmp)):
        sys.exit(f'm1-setup: {tmp} is a link or not a folder')
    if not dry:
        os.makedirs(tmp, exist_ok=True)
    exists = os.path.isdir(os.path.join(clone, '.git'))
    # Who the team's commits say made them
    if exists:
        for k, v in (('user.name', f'{team.capitalize()} team'), ('user.email', f'm1-{team}@aetherwild.invalid')):
            if git(clone, 'config', '--local', '--get', k, check=False) != v:
                say(f'   git {k}: {"would set" if dry else "set"} {v}')
                if not dry:
                    git(clone, 'config', '--local', k, v)
    # Starter files in engine-tests/TEAM, committed by the lead
    src = os.path.join(STARTERS, team)
    dst = os.path.join(clone, 'engine-tests', team)
    if exists:
        changed = []
        if os.path.isdir(src):
            for root, _, files in os.walk(src):
                for name in files:
                    a = os.path.join(root, name)
                    b = os.path.join(dst, os.path.relpath(a, src))
                    if not os.path.exists(b) or open(a, 'rb').read() != open(b, 'rb').read():
                        changed.append(os.path.relpath(b, clone))
                        if not dry:
                            os.makedirs(os.path.dirname(b), exist_ok=True)
                            shutil.copy2(a, b)
        if team == 'babylon':
            pkg = {'name': 'm1-babylon', 'private': True, 'type': 'module', 'scripts': {'build': 'vite build'},
                   'dependencies': {k: v for k, v in BABYLON_PACKAGES.items() if k not in ('vite', 'typescript')},
                   'devDependencies': {k: v for k, v in BABYLON_PACKAGES.items() if k in ('vite', 'typescript')}}
            p = os.path.join(dst, 'package.json')
            want = json.dumps(pkg, indent=2) + '\n'
            if not os.path.exists(p) or open(p).read() != want:
                changed.append(os.path.relpath(p, clone))
                if not dry:
                    os.makedirs(dst, exist_ok=True)
                    with open(p, 'w') as f:
                        f.write(want)
            lock = os.path.join(dst, 'package-lock.json')
            if not os.path.isdir(os.path.join(dst, 'node_modules')) or not os.path.exists(lock):
                say(f'   npm install in engine-tests/babylon: {"would run" if dry else "running"}')
                if not dry:
                    env = dict(os.environ, PATH=f'{NODE_BIN}:/usr/bin:/bin')
                    r = subprocess.run(['npm', 'install', '--no-audit', '--no-fund', '--cache', os.path.join(tmp, 'npm-cache')],
                                       cwd=dst, env=env, capture_output=True, text=True)
                    if r.returncode:
                        sys.exit(f'm1-setup: npm install for babylon failed: {(r.stderr or r.stdout).strip()[-800:]}')
                    changed.append(os.path.relpath(lock, clone))
        if changed and not dry:
            git(clone, 'add', '--', *changed)
            if git(clone, 'diff', '--cached', '--name-only'):
                git(clone, *LEAD, 'commit', '-q', '-m', f'M1 {team}: the lead\'s setup (engine-tests/{team})')
                say(f'   setup commit: {", ".join(changed)} at {git(clone, "rev-parse", "--short", "HEAD")}')
        elif changed:
            say(f'   setup commit: would add {", ".join(changed)}')
        for d in ('local/m1-home', 'local/m1-lead'):
            if not os.path.isdir(os.path.join(clone, d)) and not dry:
                os.makedirs(os.path.join(clone, d), exist_ok=True)
        # Devin's permission rules (the clone's .devin/config.json, which clone.sh wrote and git ignores)
        if spec['tool'] == 'devin':
            p = os.path.join(clone, '.devin/config.json')
            cfg = json.load(open(p)) if os.path.exists(p) else {}
            if cfg.get('permissions', {}).get('allow') != DEVIN_ALLOW:
                cfg.setdefault('permissions', {})['allow'] = DEVIN_ALLOW
                say(f'   .devin/config.json: {write_json(p, cfg, dry)} with allow rules {DEVIN_ALLOW}')
    # The driver's settings
    state = os.path.join(RUNS, team)
    brief = os.path.join(RUNS, 'briefs', f'{team}.md')
    cfg = dict(team=team, tool=spec['tool'], account=spec['account'], clone=clone, brief=brief, start=spec['start'],
               deadline=spec['deadline'], ports=spec['ports'], rounds=spec['rounds'])
    say(f'   {os.path.relpath(os.path.join(state, "config.json"), HOME)}: {write_json(os.path.join(state, "config.json"), cfg, dry)}')
    if not os.path.isfile(brief):
        say(f'   NOTE: the brief {brief} is not written yet; the driver refuses to start without it')
    if spec['tool'] == 'claude':
        slot = os.path.join(HOME, f'.claude-rg-{spec["account"]}')
        signed = subprocess.run(['/usr/bin/security', 'find-generic-password', '-s', f'claude-rg-token-{spec["account"]}'],
                                capture_output=True).returncode == 0
        if not os.path.isdir(slot) or not signed:
            say(f'   NOTE: Claude slot {spec["account"]} is not signed in yet ({"no folder" if not os.path.isdir(slot) else "no token"}); the team can\'t start until it is')
    return state


def main():
    args = [a for a in sys.argv[1:] if a != '--check']
    dry = '--check' in sys.argv[1:]
    teams = args or list(TEAMS)
    bad = [t for t in teams if t not in TEAMS]
    if bad:
        sys.exit(f'm1-setup: unknown team {", ".join(bad)} (the teams: {", ".join(TEAMS)})')
    for need in ('kit/assets/manifest.json', 'kit/roost-core', 'kit/harness'):
        if git(REPO, 'ls-files', '--', need, check=False) == '':
            msg = f'{need} is not committed in this repo yet, and every clone is made from HEAD'
            if dry:
                say(f'NOTE: {msg}')
            else:
                sys.exit(f'm1-setup: {msg}')
    for path, rounds in ROUNDS.items():
        if any(TEAMS[t]['rounds'] == path for t in teams):
            if os.path.exists(path):
                say(f'{os.path.relpath(path, HOME)}: there (the lead keeps it from here)')
            else:
                say(f'{os.path.relpath(path, HOME)}: {write_json(path, {"rounds": rounds}, dry)}')
    states = [setup(t, TEAMS[t], dry) for t in teams]
    say('')
    say('Start each driver on its own (it waits for its start time):')
    for s in states:
        say(f'  nohup /opt/homebrew/bin/python3 -I {REPO}/tools/helpers/team-loop.py {s} > {s}/nohup.log 2>&1 &')


if __name__ == '__main__':
    main()
