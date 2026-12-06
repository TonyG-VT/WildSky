#!/opt/homebrew/bin/python3 -I
"""Tests tools/helpers/team-loop.py with a stand-in AI and short times, in about two minutes. No AI runs.

Usage: /opt/homebrew/bin/python3 -I tools/helpers/test_team_loop.py [--keep]
It makes a throwaway clone, ~/Code/nerdy-games/.helpers/m1-looptest (with its .tmp), and a state folder,
~/ai-runs/m1-teams-test/looptest, and runs the driver with tool "fake": a small program (written into
CLONE.tmp as fake-ai.py) that runs inside the team sandbox like a real team and does what each run of the
plan below says. The test moves things along as the driver gets to each step, then checks the driver's log,
what the stand-in saw in each prompt, the deadline record, and that nothing of the team is left running.
Then it checks, on their own: TeamDir against links, pipes, a replaced root and hard links; that a forged
row in a command line can't add a process; that a process found only by its files is stopped unless it is
the lead's; a commit request after the deadline; messages by name; a bad round; --check; the tool files;
a driver started after the end; and that a replaced CLONE.tmp stops the driver.
Everything it made is removed at the end, unless --keep.

The plan, one line per run of the stand-in:
  1  the brief, new session: commits a.txt, leaves a server on the team's port and a sleeper, ends (> quick)
  2  a note naming the next round: run 1's server and sleeper are gone (stopped when it ended); leaves its
     own, makes a commit request, then writes output until the round stops it
  3  after the round: run 2's server and sleeper are gone; then silent until the stall stops it
  4  after the stall: prints a usage-limit message and fails at once (the driver waits)
  5  the session is "gone" (the driver waits, then starts a fresh one)
  6  a fresh session, told so: commits b.txt, then writes output until the lead's restart
  7  after the restart, with the lead's new message: commits c.txt, then writes output until the deadline
"""
import contextlib
import datetime as dt
import importlib.util
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.realpath(__file__))
DRIVER = os.path.join(HERE, 'team-loop.py')
HOME = os.path.realpath(os.path.expanduser('~'))
CLONE = os.path.join(HOME, 'Code/nerdy-games/.helpers/m1-looptest')
TMP = CLONE + '.tmp'
STATE = os.path.join(HOME, 'ai-runs/m1-teams-test/looptest')
STATE2 = os.path.join(HOME, 'ai-runs/m1-teams-test/looptest-verify')
PORTS = '41900-41909'
PORT = 41901
GIT = ['/usr/bin/git', '-c', 'user.name=test', '-c', 'user.email=test@example.invalid']

FAKE_AI = r'''
import json, os, socket, subprocess, sys, time
TMP = os.path.dirname(os.path.abspath(__file__))
CLONE = TMP[:-len('.tmp')]
PORT = %(port)d
GIT = ['/usr/bin/git', '-c', 'user.name=fake', '-c', 'user.email=fake@example.invalid']
args = sys.argv[1:]
prompt = sys.stdin.read()
cf = os.path.join(TMP, 'fake-count')
n = (int(open(cf).read()) if os.path.exists(cf) else 0) + 1
open(cf, 'w').write(str(n))
sd = os.path.join(TMP, 'fake-sessions')
os.makedirs(sd, exist_ok=True)
res = {'run': n, 'args': args, 'prompt': prompt}
def save():
    with open(os.path.join(TMP, 'fake-results.jsonl'), 'a') as f:
        f.write(json.dumps(res) + '\n')
def say(*a):
    print(*a, flush=True)
def commit(name):
    open(os.path.join(CLONE, name), 'w').write(name + '\n')
    subprocess.run(GIT + ['add', name], cwd=CLONE, check=True)
    subprocess.run(GIT + ['commit', '-qm', 'add ' + name], cwd=CLONE, check=True)
    res['commit_' + name] = subprocess.run(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=CLONE, capture_output=True,
                                           text=True).stdout.strip()
def chatter():
    while True:
        say('{"type":"working"}')
        time.sleep(0.3)
def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
def leave():
    srv = subprocess.Popen([sys.executable, '-I', '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                           cwd='/', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    slp = subprocess.Popen(['/bin/sleep', '600'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    res['server'], res['sleeper'] = srv.pid, slp.pid
    json.dump({'server': srv.pid, 'sleeper': slp.pid}, open(os.path.join(TMP, 'fake-pids.json'), 'w'))
def gone():
    p = json.load(open(os.path.join(TMP, 'fake-pids.json')))
    s = socket.socket()
    free = s.connect_ex(('127.0.0.1', PORT)) != 0
    s.close()
    return free and not alive(p['server']) and not alive(p['sleeper'])
if '--resume' in args:
    sid = args[args.index('--resume') + 1]
    if n == 5 or not os.path.exists(os.path.join(sd, sid)):
        say('Error: No conversation found with session ID: ' + sid)
        res['result'] = 'lost'
        save()
        sys.exit(1)
else:
    sid = args[args.index('--session-id') + 1]
    open(os.path.join(sd, sid), 'w').write('x')
res['session'] = sid
say('{"type":"start","run":%%d}' %% n)
if n == 1:
    res['brief_file'] = open(os.path.join(CLONE, 'local/m1-lead/brief.md')).read()
    commit('a.txt')
    leave()
    for _ in range(14):
        say('{"type":"working"}')
        time.sleep(0.3)
    save()
    sys.exit(0)
if n == 2:
    res['run1_gone'] = gone()
    leave()
    d = os.path.join(CLONE, 'local/m1-commit')
    os.makedirs(d, exist_ok=True)
    open(os.path.join(CLONE, 'two.txt'), 'w').write('two\n')
    json.dump({'message': 'Two, by request'}, open(os.path.join(d, 'request.json'), 'w'))
    for _ in range(100):
        r = os.path.join(d, 'result.json')
        if os.path.isfile(r) and not os.path.islink(r):
            res['commit_result'] = json.load(open(r))
            break
        time.sleep(0.2)
    save()
    chatter()
if n == 3:
    res['run2_gone'] = gone()
    save()
    time.sleep(600)
if n == 4:
    save()
    say('Claude AI usage limit reached|1793999999')
    sys.exit(1)
if n == 6:
    commit('b.txt')
    save()
    chatter()
if n == 7:
    commit('c.txt')
    save()
    chatter()
save()
'''


def iso(t):
    return t.isoformat(timespec='seconds')


def rm(path):
    if os.path.islink(path) or os.path.isfile(path):
        os.unlink(path)
    elif os.path.isdir(path):
        shutil.rmtree(path)


def wait_for(cond, what, timeout):
    end = time.time() + timeout
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.2)
    raise SystemExit(f'FAIL: timed out waiting for {what}')


def results():
    try:
        with open(os.path.join(TMP, 'fake-results.jsonl')) as f:
            return [json.loads(x) for x in f if x.strip()]
    except OSError:
        return []


def run_n(n):
    return next((r for r in results() if r['run'] == n), None)


def loop_log():
    try:
        with open(os.path.join(STATE, 'loop.log')) as f:
            return f.read()
    except OSError:
        return ''


def leftovers():
    out = subprocess.run(['/bin/ps', '-A', '-ww', '-o', 'pid=,command='], capture_output=True, text=True).stdout
    mine = {os.getpid(), os.getppid()}
    pids = [int(l.split()[0]) for l in out.splitlines() if CLONE in l and int(l.split()[0]) not in mine]
    lis = subprocess.run(['/usr/sbin/lsof', '-nP', f'-iTCP:{PORTS}', '-sTCP:LISTEN', '-t'], capture_output=True,
                         text=True).stdout.split()
    return pids, lis


def main():
    keep = '--keep' in sys.argv[1:]
    for p in (CLONE, TMP, STATE, STATE2):
        rm(p)
    os.makedirs(os.path.join(CLONE, 'local/m1-lead'))
    os.makedirs(os.path.join(CLONE, 'local/m1-commit'))
    os.makedirs(TMP)
    os.makedirs(os.path.join(STATE, 'runs'))
    subprocess.run(['/usr/bin/git', 'init', '-q', CLONE], check=True)
    with open(os.path.join(CLONE, '.gitignore'), 'w') as f:
        f.write('local/\n')
    subprocess.run(GIT + ['add', '.gitignore'], cwd=CLONE, check=True)
    subprocess.run(GIT + ['commit', '-qm', 'start'], cwd=CLONE, check=True)
    with open(os.path.join(TMP, 'fake-ai.py'), 'w') as f:
        f.write(FAKE_AI % {'port': PORT})
    brief = 'THE BRIEF for the loop test.\nBuild something.\n'
    with open(os.path.join(STATE, 'brief.md'), 'w') as f:
        f.write(brief)
    sentinel = os.path.join(STATE, 'sentinel.txt')
    with open(sentinel, 'w') as f:
        f.write('sentinel\n')
    # links a team could leave where the driver writes: the driver must replace them, not write through them
    os.symlink(sentinel, os.path.join(CLONE, 'local/m1-lead/brief.md'))
    os.symlink(sentinel, os.path.join(CLONE, 'local/m1-commit/result.json'))
    t0 = dt.datetime.now(dt.timezone.utc).astimezone()
    start, deadline = t0 + dt.timedelta(seconds=2), t0 + dt.timedelta(seconds=80)
    rounds = os.path.join(STATE, 'rounds.json')
    later = {'rounds': [{'name': 'test round', 'start': iso(t0 + dt.timedelta(hours=1)), 'ended': None}]}
    with open(rounds, 'w') as f:
        json.dump(later, f)
    cfg = {'team': 'looptest', 'tool': 'fake', 'account': '1', 'clone': CLONE, 'brief': os.path.join(STATE, 'brief.md'),
           'start': iso(start), 'deadline': iso(deadline), 'ports': PORTS, 'rounds': rounds, 'poll_seconds': 1,
           'quick_seconds': 3, 'backoff_seconds': [2, 4], 'stall_seconds': 5, 'term_seconds': 3,
           'commit_min_seconds': 5}
    with open(os.path.join(STATE, 'config.json'), 'w') as f:
        json.dump(cfg, f, indent=2)
    out = open(os.path.join(STATE, 'driver.out'), 'w')
    drv = subprocess.Popen([sys.executable, '-I', DRIVER, STATE], stdin=subprocess.DEVNULL, stdout=out,
                           stderr=subprocess.STDOUT, start_new_session=True)
    fails = []

    def check(ok, what):
        print(('pass  ' if ok else 'FAIL  ') + what)
        if not ok:
            fails.append(what)

    try:
        wait_for(lambda: run_n(2) is not None, 'run 2', 40)
        # the round starts now
        with open(rounds, 'w') as f:
            json.dump({'rounds': [{'name': 'test round', 'start': iso(dt.datetime.now(dt.timezone.utc)), 'ended': None}]}, f)
        wait_for(lambda: 'waiting: round' in loop_log(), 'the round to stop the team', 40)
        time.sleep(2)
        pids, lis = leftovers()
        check(not pids and not lis, f'nothing of the team runs during the round (left: {pids} {lis})')
        with open(rounds, 'w') as f:
            json.dump({'rounds': [{'name': 'test round', 'start': iso(t0), 'ended': iso(dt.datetime.now(dt.timezone.utc))}]}, f)
        wait_for(lambda: run_n(6) is not None, 'run 6', 60)
        with open(os.path.join(CLONE, 'local/m1-lead/msg-1.md'), 'w') as f:
            f.write('A message from the lead.\n')
        open(os.path.join(STATE, 'restart'), 'w').close()
        wait_for(lambda: drv.poll() is not None, 'the driver to finish at the deadline', 120)
    finally:
        if drv.poll() is None:
            drv.terminate()
            drv.wait(10)
        out.close()

    log = loop_log()
    order = ['run 1 starts (new session)', 'stopped the team (run ended)', 'run 1 ended: ended',
             'run 2 starts (resuming)', 'commit request: committed',
             'stopped the team (round)', 'run 2 ended: round', 'run 3 starts (resuming)', 'stopped the team (stalled)',
             'run 3 ended: stalled', 'run 4 starts (resuming)', 'run 4 ended: limit', 'waiting 0.0 min before run 5',
             'run 5 starts (resuming)', 'run 5 ended: lost', "the session can't be resumed",
             'waiting 0.1 min before run 6', 'run 6 starts (new session)', 'stopped the team (restart)',
             'run 6 ended: restart', 'run 7 starts (resuming)', 'stopped the team (deadline)', 'recorded deadline',
             'tool files: none changed since the start']
    pos, ok = 0, True
    for step in order:
        i = log.find(step, pos)
        if i < 0:
            check(False, f'loop.log has "{step}" in its place')
            ok = False
            break
        pos = i + len(step)
    if ok:
        check(True, f'loop.log has all {len(order)} steps in order')
    check('still running' not in log, 'every stop left nothing running')
    stops = [ln for ln in log.splitlines() if 'stopped the team (deadline)' in ln]
    if stops:
        late = (dt.datetime.fromisoformat(stops[0].split()[0]) - deadline).total_seconds()
        check(-1 <= late <= 4, f'the team was stopped at the deadline ({late:.0f} s after it)')
    r = {x['run']: x for x in results()}
    check(sorted(r) == [1, 2, 3, 4, 5, 6, 7], f'the stand-in ran 7 times (ran {sorted(r)})')
    if len(r) == 7:
        check(r[1]['prompt'] == brief and r[1]['brief_file'] == brief, 'run 1 got the brief, and the brief is in the clone')
        check(r[1]['args'][0] == '--session-id' and r[2]['args'][:2] == ['--resume', r[1]['session']],
              'run 2 resumed run 1\'s session')
        check("This note is from your team's driver" in r[2]['prompt'] and 'The next round (test round)' in r[2]['prompt']
              and 'was stopped when it ended' in r[2]['prompt'],
              'run 2\'s note is the driver\'s, says its programs were stopped and names the next round')
        check(r[2].get('run1_gone') is True, 'the end of run 1 stopped the server on the team\'s port and the sleeper')
        cr = r[2].get('commit_result') or {}
        check(cr.get('ok') is True and len(cr.get('commit') or '') == 40, f'the commit request was committed ({cr.get("output", "")[:80]})')
        check('round has ended' in r[3]['prompt'], 'run 3\'s note says the round has ended')
        check(r[3].get('run2_gone') is True, 'the round stopped run 2\'s server and sleeper')
        check('no output and no work' in r[4]['prompt'], 'run 4\'s note says the stall stopped the last run')
        check('usage limit' in r[5]['prompt'], 'run 5\'s note says the last run hit a usage limit')
        check(r[6]['args'][0] == '--session-id' and r[6]['session'] != r[1]['session'] and
              "couldn't be resumed" in r[6]['prompt'], 'run 6 is a fresh session and is told so')
        check('restarted you' in r[7]['prompt'] and 'local/m1-lead/msg-1.md' in r[7]['prompt'] and
              r[7]['args'][:2] == ['--resume', r[6]['session']], 'run 7 resumed run 6, told of the restart and the message')
        head = subprocess.run(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=CLONE, capture_output=True, text=True).stdout.strip()
        check(head == r[7].get('commit_c.txt'), 'the clone\'s HEAD is run 7\'s commit')
        rec = json.load(open(os.path.join(STATE, 'deadline.json')))
        check(rec['head'].startswith(head) and rec['head_from_files'] == head, f'deadline.json names HEAD ({rec["head"][:60]})')
        v = subprocess.run(['/usr/bin/git', 'bundle', 'verify', os.path.join(STATE, 'deadline.bundle')], cwd=CLONE,
                           capture_output=True, text=True)
        check(v.returncode == 0 and rec['bundle'], 'the deadline bundle is a good git bundle')
    with open(sentinel) as f:
        check(f.read() == 'sentinel\n', 'the links left where the driver writes were replaced, not written through')
    pids, lis = leftovers()
    check(not pids and not lis, f'nothing of the team is left running (left: {pids} {lis})')
    st = json.load(open(os.path.join(STATE, 'state.json')))
    check(st.get('status') == 'done: deadline', f'the driver ended at the deadline ({st.get("status")})')

    # TeamDir, on its own
    spec = importlib.util.spec_from_file_location('team_loop', DRIVER)
    tl = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(tl)
    td = tl.TeamDir(CLONE)
    os.symlink(sentinel, os.path.join(CLONE, 'link.txt'))
    check(td.read('link.txt') is None, 'TeamDir won\'t read through a link')
    os.mkfifo(os.path.join(CLONE, 'pipe'))
    t = time.time()
    check(td.read('pipe') is None and time.time() - t < 2, 'TeamDir won\'t read a pipe, and doesn\'t wait on one')
    os.symlink(STATE, os.path.join(CLONE, 'linkdir'))
    try:
        td.write('linkdir/x.txt', 'x')
        wrote = True
    except OSError:
        wrote = False
    check(not wrote and not os.path.exists(os.path.join(STATE, 'x.txt')), 'TeamDir won\'t write through a linked folder')
    check('link.txt' not in td.files('') and 'pipe' not in td.files(''), 'TeamDir lists only regular files')

    # the rest on a second driver for the same clone, whose deadline has passed
    os.makedirs(STATE2)
    cfg2 = dict(cfg, team='looptest-verify', rounds=os.path.join(STATE2, 'none.json'))
    with open(os.path.join(STATE2, 'config.json'), 'w') as f:
        json.dump(cfg2, f)
    d = tl.Driver(STATE2)
    log2 = lambda: open(os.path.join(STATE2, 'loop.log')).read()

    os.symlink(CLONE, os.path.join(STATE2, 'clone-link'))
    check(d.c.read('a.txt') == b'a.txt\n' and tl.TeamDir(os.path.join(STATE2, 'clone-link')).read('a.txt') is None
          and tl.TeamDir(CLONE, [0, 0]).read('a.txt') is None,
          'TeamDir won\'t start from a link, or from a folder that isn\'t the one it was')
    with open(os.path.join(CLONE, '.git/hl.bundle'), 'w') as f:
        f.write('x')
    os.link(os.path.join(CLONE, '.git/hl.bundle'), os.path.join(TMP, 'hl-other'))
    dest = os.path.join(STATE2, 'hl.bundle')
    check(d.c.move_out('.git/hl.bundle', dest) is False and not os.path.exists(dest),
          'a bundle with a second name (a hard link) isn\'t kept')

    forged = subprocess.Popen([sys.executable, '-I', '-c', 'import time; time.sleep(30)',
                               '\u2028424242 1 424242 S 0:00.00 Thu Nov  6 00:00:00 2026 forged'])
    time.sleep(0.5)
    rows = d.ps()
    check(forged.pid in rows and 424242 not in rows, 'a line separator in a command line can\'t add a row to ps\'s')
    forged.kill()
    forged.wait()

    out = subprocess.run(['/bin/sh', '-c', '/bin/sleep 301 </dev/null >/dev/null 2>&1 & echo $!'], cwd=CLONE,
                         capture_output=True, text=True).stdout
    away = int(out.strip())   # its parent has ended, like a team's program that left its tree
    lead = subprocess.Popen(['/bin/sleep', '302'], cwd=CLONE)   # the lead's, for this check: under this test
    d.lead_roots = lambda rows: {os.getpid()}
    time.sleep(0.5)
    pids = d.team_pids()
    check(away in pids and lead.pid not in pids, 'a program found by its files is the team\'s, unless it is the lead\'s')
    d.stop_team('test')
    try:
        os.kill(away, 0)
        away_alive = True
    except ProcessLookupError:
        away_alive = False
    check(not away_alive and lead.poll() is None, 'stopping the team stops that program and leaves the lead\'s')
    lead.kill()
    lead.wait()
    del d.lead_roots

    head0 = subprocess.run(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=CLONE, capture_output=True, text=True).stdout
    with open(os.path.join(CLONE, 'late.txt'), 'w') as f:
        f.write('late\n')
    with open(os.path.join(CLONE, 'local/m1-commit/request.json'), 'w') as f:
        json.dump({'message': 'too late'}, f)
    d.commit_request()
    res = json.load(open(os.path.join(CLONE, 'local/m1-commit/result.json')))
    head1 = subprocess.run(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=CLONE, capture_output=True, text=True).stdout
    check(res.get('ok') is False and 'deadline' in res.get('output', '') and head1 == head0,
          'a commit request after the deadline is refused')
    os.unlink(os.path.join(CLONE, 'late.txt'))

    old = os.path.join(CLONE, 'local/m1-lead/old-message.md')
    with open(old, 'w') as f:
        f.write('old\n')
    os.utime(old, (946684800, 946684800))
    first, again = d.new_messages(), d.new_messages()
    check('old-message.md' in first and again == [], 'a message is new by its name, whatever its time')

    with open(os.path.join(STATE2, 'rounds2.json'), 'w') as f:
        json.dump({'rounds': [{'name': 'bad', 'start': 'not a time'},
                              {'name': 'now', 'start': iso(dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=1)),
                               'ended': None}]}, f)
    d.rounds_file = os.path.join(STATE2, 'rounds2.json')
    rn = d.round_now()
    check(rn is not None and rn.get('name') == 'now' and d.next_round() is None and "isn't a time" in log2(),
          'a round whose start isn\'t a time is skipped and logged')
    d.rounds_file = os.path.join(STATE2, 'none.json')

    before = open(os.path.join(STATE2, 'state.json')).read()
    with contextlib.redirect_stdout(io.StringIO()):
        d.check()
    check(open(os.path.join(STATE2, 'state.json')).read() == before, '--check leaves the state as it was')

    slot = os.path.join(STATE2, 'slot')
    os.makedirs(os.path.join(slot, 'backups'))

    def put(name, obj):
        with open(os.path.join(slot, name), 'w') as f:
            json.dump(obj, f)
    put('settings.json', {'model': 'x'})
    put('.claude.json', {'numStartups': 1, 'projects': {'/a': {'allowedTools': [], 'lastCost': 1}}})
    d.tool, d.slot = 'claude', slot
    fa = d.tool_files()
    put('.claude.json', {'numStartups': 2, 'projects': {'/a': {'allowedTools': [], 'lastCost': 2}, '/b': {}}})
    fb = d.tool_files()
    put('backups/.claude.json.backup.1', {'projects': {'/a': {'allowedTools': ['Bash(*)']}}})
    fc = d.tool_files()
    put('settings.json', {'model': 'x', 'hooks': {}})
    fd = d.tool_files()
    d.tool = 'fake'
    check(fa == fb and fb != fc and fc != fd, 'the tool files catch a new grant and changed settings, not .claude.json\'s churn')

    check(tl.KEYLIKE.sub('[hidden]', 'a ghp_' + 'A1' * 18 + ' b') == 'a [hidden] b', 'GitHub-style tokens are hidden')

    d.save(status='done: deadline')
    real_setsid, os.setsid = os.setsid, (lambda: None)
    try:
        t = time.time()
        d.main()
        took = time.time() - t
    finally:
        os.setsid = real_setsid
    check(took < 5 and 'nothing to do' in log2(), 'a driver started after the end does nothing')

    # a replaced CLONE.tmp stops the driver
    os.rename(TMP, TMP + '-moved')
    os.symlink(TMP + '-moved', TMP)
    try:
        d.verify()
        stopped = False
    except SystemExit as e:
        stopped = e.code == 3
    check(stopped and os.path.exists(os.path.join(STATE2, 'replaced.json')), 'a replaced CLONE.tmp stops the driver')
    os.unlink(TMP)
    os.rename(TMP + '-moved', TMP)

    print(f'{"FAILED" if fails else "passed"}: {len(fails)} failed')
    if not keep:
        for p in (CLONE, TMP, STATE, STATE2):
            rm(p)
        try:
            os.rmdir(os.path.dirname(STATE))
        except OSError:
            pass
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
