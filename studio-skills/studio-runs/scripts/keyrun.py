#!/usr/bin/env python3
"""keyrun.py: start, restart or queue a wfrun.mjs run on the Anthropic API key, detached from any app thread.

Made general from Riverheart's start-demo.py, restart-demo.py and start-extra.py (~/ai-runs/riverheart/tools/,
2026-11-24 to 26), which kept the Riverheart build running on the key day and night.

  keyrun.py start   --out OUT --script S.js --spend-log LOG --cwd WORKDIR [--max 8] [--live-notes NOTES.json]
                    [--name NAME] [--key-cmd CMD] [--claude PATH] [--node PATH] [-- EXTRA WFRUN ARGS]
  keyrun.py restart --out OUT [--why "what changed"] [--kill label,label] [--free-port label=PORT:DIR]
                    [any start option, to change it]
  keyrun.py after   LABEL --after-journal J.jsonl  (then the start options)
  keyrun.py ps      --out OUT

start    runs wfrun.mjs (next to this file) detached (its own session, so closing the app or the thread
         doesn't stop it), with stdout and stderr appended to OUT/run.log. The key goes only into wfrun's
         environment, read by --key-cmd inside the one shell command that starts it; it is never printed.
         It writes OUT/keyrun.json, the record restart reuses.
restart  makes the runner run the script as it is on disk now, without stopping a single job: every
         claude -p job whose stdout is a file in OUT/raw is taken over (--adopt) by the new runner, and
         finished jobs come back from OUT/journal.jsonl. It stops only runner processes whose command line
         has wfrun.mjs and "--out OUT" (never by name), and refuses while a job is on attempt 2 or 3,
         because take-over covers only a first attempt.
         --kill label,...: those jobs are stopped instead (after the runner, so it records and retries
         nothing), each with its whole process tree, and the new runner starts them again from the
         script as it is now. Put a restart note for each in the live notes first ("an earlier start
         worked in this worktree: keep what still fits"). --free-port label=PORT:DIR also stops what
         still listens on PORT, but only if that listener's working folder is DIR (the job's worktree).
after    returns at once; a detached waiter starts the run once LABEL is finished (ok) in another wfrun
         run's journal (J.jsonl), for a run that must wait for another run's job.
ps       lists the runners and the running jobs (label, attempt, pid) for OUT.

Run with /opt/homebrew/bin/python3 -I. Default key command: /usr/bin/security find-generic-password
-s anthropic-api-key -w (the Keychain item the user saved). selftest.py passes a fake one.
"""
import argparse, json, os, pathlib, re, shlex, signal, subprocess, sys, time

HERE = pathlib.Path(__file__).resolve().parent
WFRUN = HERE / 'wfrun.mjs'
DEFAULT_NODE = str(pathlib.Path.home() / '.local/share/fnm/aliases/default/bin/node')
DEFAULT_KEY_CMD = '/usr/bin/security find-generic-password -s anthropic-api-key -w'
stamp = lambda: time.strftime('%Y-%m-%d %H:%M:%S')


def sh(*a):
    return subprocess.run(a, capture_output=True, text=True).stdout


def runners(out):
    """Runner pids for OUT: wfrun.mjs processes whose command line has --out OUT and isn't a dry run."""
    found = []
    for line in sh('/bin/ps', '-axo', 'pid=,command=').splitlines():
        line = line.strip()
        if not line:
            continue
        pid, _, cmd = line.partition(' ')
        if 'wfrun.mjs' in cmd and f'--out {out}' in cmd and '--dry' not in cmd and int(pid) != os.getpid():
            # "--out OUT" must end there, not continue as a longer path.
            rest = cmd.split(f'--out {out}', 1)[1]
            if rest == '' or rest[0] == ' ':
                found.append(int(pid))
    return found


def jobs(out):
    """{label: (pid, attempt)} for every process whose stdout (fd 1) is a file in OUT/raw."""
    raw = pathlib.Path(out) / 'raw'
    found = {}
    if not raw.exists():
        return found
    pid = None
    for line in sh('/usr/sbin/lsof', '-a', '-d', '1', '+d', str(raw), '-Fpn').splitlines():
        if line.startswith('p'):
            pid = int(line[1:])
        elif line.startswith('n') and pid:
            m = re.fullmatch(re.escape(str(raw)) + r'/(.+)\.(\d+)\.json', line[1:])
            if m:
                found[m.group(1)] = (pid, int(m.group(2)))
    return found


def tree(pid):
    """pid and every process below it."""
    kids = {}
    for line in sh('/bin/ps', '-A', '-o', 'pid=,ppid=').splitlines():
        parts = line.split()
        if len(parts) == 2:
            kids.setdefault(int(parts[1]), []).append(int(parts[0]))
    out, todo = [], [pid]
    while todo:
        p = todo.pop()
        out.append(p)
        todo += kids.get(p, [])
    return out


def stop_tree(pid):
    procs = tree(pid)
    for p in reversed(procs):
        try:
            os.kill(p, signal.SIGTERM)
        except ProcessLookupError:
            pass
    time.sleep(3)
    for p in procs:
        if alive(p):
            try:
                os.kill(p, signal.SIGKILL)
            except ProcessLookupError:
                pass
    return procs


def free_port(port, folder):
    """Stop what listens on port, only if its working folder is folder. Returns the pids stopped."""
    stopped = []
    folder = str(pathlib.Path(folder).expanduser().resolve())
    for pid in map(int, sh('/usr/sbin/lsof', '-nP', f'-iTCP:{port}', '-sTCP:LISTEN', '-t').split()):
        cwd = [l[1:] for l in sh('/usr/sbin/lsof', '-a', '-p', str(pid), '-d', 'cwd', '-Fn').splitlines() if l.startswith('n')]
        if cwd and str(pathlib.Path(cwd[0]).resolve()) == folder:
            stop_tree(pid)
            stopped.append(pid)
        else:
            print(f'port {port}: pid {pid} works in {cwd[0] if cwd else "?"}, not {folder}: left alone')
    return stopped


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def launch(rec, extra_adopt=None):
    out = pathlib.Path(rec['out'])
    out.mkdir(parents=True, exist_ok=True)
    cmd = [rec['node'], str(WFRUN), '--script', rec['script'], '--out', str(out), '--max', str(rec['max']),
           '--spend-log', rec['spend_log'], '--cwd', rec['cwd']]
    if rec.get('live_notes'):
        cmd += ['--live-notes', rec['live_notes']]
    if rec.get('claude'):
        cmd += ['--claude', rec['claude']]
    cmd += rec.get('extra', [])
    if extra_adopt:
        cmd += ['--adopt', ','.join(f'{l}={p}' for l, p in sorted(extra_adopt.items()))]
    node_dir = str(pathlib.Path(rec['node']).parent)
    shell = f'export PATH={shlex.quote(node_dir)}:"$PATH"; ANTHROPIC_API_KEY="$({rec["key_cmd"]})" exec "$0" "$@"'
    log = open(out / 'run.log', 'a')
    p = subprocess.Popen(['/bin/zsh', '-c', shell] + cmd, stdout=log, stderr=subprocess.STDOUT,
                         stdin=subprocess.DEVNULL, start_new_session=True, cwd=rec['cwd'])
    return p.pid


def save_record(rec, action, pid, **more):
    out = pathlib.Path(rec['out'])
    hist = rec.setdefault('history', [])
    hist.append({'time': stamp(), 'action': action, 'runner_pid': pid, **more})
    (out / 'keyrun.json').write_text(json.dumps(rec, indent=1, ensure_ascii=False) + '\n')


def record_from(a, base=None):
    rec = dict(base or {})
    for k in ('script', 'spend_log', 'cwd', 'live_notes', 'name', 'claude', 'node', 'key_cmd'):
        v = getattr(a, k, None)
        if v is not None:
            rec[k] = v
    if getattr(a, 'max', None) is not None:
        rec['max'] = a.max
    if getattr(a, 'extra', None):
        rec['extra'] = [x for x in a.extra if x != '--']
    rec['out'] = str(pathlib.Path(a.out).expanduser().resolve())
    for k in ('script', 'spend_log', 'cwd', 'live_notes', 'claude'):
        if rec.get(k):
            rec[k] = str(pathlib.Path(rec[k]).expanduser().resolve())
    rec.setdefault('max', 8)
    rec.setdefault('node', DEFAULT_NODE)
    rec.setdefault('key_cmd', DEFAULT_KEY_CMD)
    rec.setdefault('extra', [])
    missing = [k for k in ('script', 'spend_log', 'cwd') if not rec.get(k)]
    if missing:
        sys.exit('need ' + ', '.join('--' + m.replace('_', '-') for m in missing))
    return rec


def add_start_options(p, required):
    p.add_argument('--out', required=True)
    p.add_argument('--script', required=required)
    p.add_argument('--spend-log', dest='spend_log', required=required)
    p.add_argument('--cwd', required=required)
    p.add_argument('--max', type=int)
    p.add_argument('--live-notes', dest='live_notes')
    p.add_argument('--name')
    p.add_argument('--key-cmd', dest='key_cmd')
    p.add_argument('--claude')
    p.add_argument('--node')
    p.add_argument('extra', nargs=argparse.REMAINDER, help='after --: extra wfrun arguments, e.g. --model label=fable')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    add_start_options(sub.add_parser('start'), True)
    r = sub.add_parser('restart')
    add_start_options(r, False)
    r.add_argument('--why', default='')
    r.add_argument('--kill', default='', help='labels of running jobs to stop and start again')
    r.add_argument('--free-port', action='append', default=[], help='label=PORT:DIR')
    af = sub.add_parser('after')
    af.add_argument('label')
    af.add_argument('--after-journal', dest='after_journal', required=True)
    af.add_argument('--waiting', action='store_true', help=argparse.SUPPRESS)
    add_start_options(af, True)
    ps = sub.add_parser('ps')
    ps.add_argument('--out', required=True)
    a = ap.parse_args()

    if a.cmd == 'ps':
        out = str(pathlib.Path(a.out).expanduser().resolve())
        print('runners:', ', '.join(map(str, runners(out))) or 'none')
        for l, (pid, n) in sorted(jobs(out).items()):
            print(f'  job {l} attempt {n} pid {pid}')
        return

    if a.cmd == 'start':
        rec = record_from(a)
        if runners(rec['out']):
            sys.exit(f'a runner for {rec["out"]} is already going ({runners(rec["out"])}); use restart')
        pid = launch(rec)
        save_record(rec, 'start', pid)
        print('wfrun pid', pid, 'for', rec['out'])
        return

    if a.cmd == 'after':
        rec = record_from(a)
        j = pathlib.Path(a.after_journal).expanduser()
        if not a.waiting:
            args = [sys.executable, '-I', str(pathlib.Path(__file__).resolve())] + [x for x in sys.argv[1:]] + ['--waiting']
            # --waiting must come before the "--" that starts the extra wfrun arguments.
            if '--' in sys.argv[1:]:
                i = sys.argv[1:].index('--')
                args = [sys.executable, '-I', str(pathlib.Path(__file__).resolve())] + sys.argv[1:1 + i] + ['--waiting'] + sys.argv[1 + i:]
            pathlib.Path(rec['out']).mkdir(parents=True, exist_ok=True)
            w = subprocess.Popen(args, stdout=open(pathlib.Path(rec['out']) / 'wait.log', 'a'), stderr=subprocess.STDOUT,
                                 stdin=subprocess.DEVNULL, start_new_session=True)
            print('waiter pid', w.pid, '- starts the run once', a.label, 'is done in', j)
            return
        poll = float(os.environ.get('KEYRUN_POLL_S', '30'))
        print(stamp(), 'waiting for', a.label, 'in', j, flush=True)

        def finished():
            if not j.exists():
                return False
            for line in j.read_text().splitlines():
                try:
                    d = json.loads(line)
                except Exception:
                    continue
                if d.get('label') == a.label and d.get('ok'):
                    return True
            return False
        while not finished():
            time.sleep(poll)
        print(stamp(), a.label, 'is done; starting', flush=True)
        pid = launch(rec)
        save_record(rec, 'after ' + a.label, pid)
        print(stamp(), 'wfrun pid', pid, flush=True)
        return

    # restart
    out = str(pathlib.Path(a.out).expanduser().resolve())
    recf = pathlib.Path(out) / 'keyrun.json'
    if not recf.exists():
        sys.exit(f'no {recf}: this run was not started with keyrun.py start, so pass every start option and use start')
    rec = record_from(a, json.loads(recf.read_text()))
    kill = [l for l in a.kill.split(',') if l]
    ports = {}
    for fp in a.free_port:
        label, _, rest = fp.partition('=')
        port, _, folder = rest.partition(':')
        if not (label and port.isdigit() and folder):
            sys.exit(f'--free-port wants label=PORT:DIR, got {fp}')
        ports.setdefault(label, []).append((int(port), folder))
    running = jobs(out)
    adopt, stop = {}, {}
    for label, (pid, attempt) in running.items():
        if label in kill:
            stop[label] = pid
            continue
        if attempt != 1:
            sys.exit(f'not restarted: {label} is on attempt {attempt}, and take-over covers only a first attempt. Wait for it to finish.')
        adopt[label] = pid
    for l in kill:
        if l not in stop:
            print(f'{l} is not running now: it will start from the script like any job that has not finished')
    print('jobs to take over:', ', '.join(f'{l} (pid {p})' for l, p in sorted(adopt.items())) or 'none')
    print('jobs to stop and start again:', ', '.join(f'{l} (pid {p})' for l, p in sorted(stop.items())) or 'none')
    old = runners(out)
    for p in old:
        print('stopping runner', p)
        os.kill(p, signal.SIGTERM)
    for _ in range(60):
        if not any(alive(p) for p in old):
            break
        time.sleep(0.5)
    else:
        sys.exit(f'not restarted: runner {old} did not stop')
    # The runner is stopped first, so it records nothing and retries nothing for the jobs stopped now.
    for label, pid in sorted(stop.items()):
        print(f'stopping {label}: pids {stop_tree(pid)}')
    for label, pairs in sorted(ports.items()):
        for port, folder in pairs:
            print(f'{label}: port {port} freed from pids {free_port(port, folder) or "none"}')
    # A job that ended while the old runner stopped stays in --adopt: its pid is gone, so the new runner
    # reads its raw/<label>.1.json at once instead of starting it again.
    gone = [l for l, p in adopt.items() if not alive(p)]
    if gone:
        print('finished meanwhile (the new runner reads their results from raw/):', ', '.join(gone))
    pid = launch(rec, adopt)
    save_record(rec, 'restart', pid, why=a.why, adopted=sorted(adopt), restarted=sorted(kill))
    print('wfrun pid', pid, 'taking over', ', '.join(sorted(adopt)) or 'nothing')


if __name__ == '__main__':
    main()
