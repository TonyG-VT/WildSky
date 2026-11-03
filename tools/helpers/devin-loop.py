#!/usr/bin/env python3
"""Runs a headless Devin job in smart mode and carries it past refusals and stalls.

Devin's smart mode ends a print run at the first command its safety check refuses (nobody can
approve one), and its service sometimes stalls (docs/runbooks/helpers.md). This starts the job
and, whenever a run ends on a refusal or makes no progress for --stall seconds, resumes the same
Devin session with a short note: the refused command, word for word, then the command rules
from JOB_DIR/resume-note.md. Devin keeps its conversation, so finished work isn't redone.

Usage: devin-loop.py JOB_DIR CLONE [--max-resumes N] [--stall SECONDS] [--resume SESSION [--note FILE]]
  JOB_DIR  ~/ai-runs/JOB, holding prompt.md (the brief) and resume-note.md (the rules to repeat
           after a refusal). Run N logs to log-N and exports to out-N.json, numbered on after the
           highest log-N or out-N.json already there. loop.log gets one line per event, and its
           last line starts DONE, GAVE-UP or FAILED. The running Devin's PID is in JOB_DIR/pid.
           Run one loop per JOB_DIR at a time.
  CLONE    the helper's own clone (tools/helpers/clone.sh), where Devin runs.
  --resume carries on an earlier run's session by its id (`devin list` in the clone) instead
           of starting the brief afresh.
  --note   with --resume, the lead's note to send first (then the rules), instead of the
           stall note: a UTF-8 file that isn't empty. loop.log gets its path.
After a refused call the note asks Devin to run the call again as it sent it when it is in a
form the brief allows: the safety check refuses calls it allows at other times when it is slow,
and on 2026-11-02 a note that only said "another way" left Devin writing a whole round without
running any of it. The same call refused 3 times in a row still ends the loop (GAVE-UP). When
the export doesn't show which call was refused, the note points Devin to its own conversation,
and that refusal neither adds to the 3 nor starts them over.

Progress means any of: the run's log or export grew, a file in the clone changed (git's own
folder aside), or a Blender started by the run is still working. Devin writes its export only
when a run ends, so a run stopped for a stall has none: its session is then the one that
`devin list --format json` shows in the clone and didn't show before the run. The stall limit
is generous because Devin can think, or write one long edit, for many minutes without touching
a file (on 2026-11-02 a 12-minute limit stopped a working run).

Run it with /opt/homebrew/bin/python3 -I, under nohup for a long job, after checking that the
Blender bridge is off (the runbook's "Before every run").
"""
import argparse
import json
import os
import re
import signal
import subprocess
import time

NERDY = '/Users/tony.guillaro/.local/bin/nerdy'
FLAGS = ['--model', 'claude-opus-5-5-max', '--permission-mode', 'smart',
         '--respect-workspace-trust', 'false']
REFUSED = 'rejected a tool call that requires confirmation'
REFUSAL = 'Tool execution was rejected'   # the refused call's own result in the export
STALLED = ('The lead here. Your run made no progress for a long while, so it was stopped and '
           'resumed. Carry on with the job from where you left off. Check what your last step '
           'left behind before you repeat it. Write a long change as a few smaller edits, so '
           'each reaches the disk sooner.\n\n')


def note(job, line):
    with open(os.path.join(job, 'loop.log'), 'a') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + line + '\n')


def newest_change(clone):
    newest = 0.0
    for root, dirs, files in os.walk(clone):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules')]
        for name in files:
            try:
                newest = max(newest, os.lstat(os.path.join(root, name)).st_mtime)
            except OSError:
                pass
    return newest


def blender_below(pid):
    rows = subprocess.run(['/bin/ps', '-A', '-o', 'pid=,ppid=,comm='], capture_output=True,
                          text=True).stdout.splitlines()
    kids, names = {}, {}
    for row in rows:
        parts = row.split(None, 2)
        if len(parts) == 3:
            kids.setdefault(int(parts[1]), []).append(int(parts[0]))
            names[int(parts[0])] = parts[2]
    todo, seen = [pid], set()
    while todo:
        p = todo.pop()
        for k in kids.get(p, []):
            if k not in seen:
                seen.add(k)
                todo.append(k)
    return any('Blender' in names.get(k, '') for k in seen)


def stop(p):
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(p.pid, sig)
        except ProcessLookupError:
            return
        for _ in range(30):
            if p.poll() is not None:
                return
            time.sleep(1)


def run(job, clone, n, text, session, stall):
    log = os.path.join(job, f'log-{n}')
    out = os.path.join(job, f'out-{n}.json')
    args = [NERDY, 'ai-accounts', 'devin', '1']
    if session:
        args += ['-r', session]
    args += ['-p', text] + FLAGS + ['--export', out]
    with open(log, 'wb') as lf:
        p = subprocess.Popen(args, cwd=clone, stdin=subprocess.DEVNULL, stdout=lf,
                             stderr=subprocess.STDOUT, start_new_session=True)
    with open(os.path.join(job, 'pid'), 'w') as f:
        f.write(f'{p.pid}\n')
    marks, since, stalled = None, time.time(), False
    while p.poll() is None:
        time.sleep(15)
        now = (os.path.getsize(log), os.path.getsize(out) if os.path.exists(out) else -1,
               newest_change(clone))
        if now != marks or blender_below(p.pid):
            marks, since = now, time.time()
        elif time.time() - since > stall:
            stalled = True
            stop(p)
    return p.returncode, log, out, stalled


def sessions(clone):
    """The ids of Devin's sessions in the clone, or None when the list can't be read."""
    try:
        r = subprocess.run([NERDY, 'ai-accounts', 'devin', '1', 'list', '--format', 'json'],
                           cwd=clone, stdin=subprocess.DEVNULL, capture_output=True, timeout=120)
        d = json.loads(r.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    if r.returncode != 0 or not isinstance(d, list):
        return None
    return [s['id'] for s in d if isinstance(s, dict) and s.get('id')]


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read().strip()


def refused_call(out):
    """The tool call the safety check refused, as text, from the run's export (a shell call's
    command alone, any other call's tool and arguments), or None when the export doesn't show it."""
    try:
        for step in reversed(json.loads(read(out)).get('steps') or []):
            calls = {c.get('tool_call_id'): c for c in step.get('tool_calls') or []}
            for r in (step.get('observation') or {}).get('results') or []:
                if REFUSAL in str(r.get('content', '')) and r.get('source_call_id') in calls:
                    c = calls[r['source_call_id']]
                    a = c.get('arguments') or {}
                    return str(a['command']) if 'command' in a else \
                        f"{c.get('function_name')} {json.dumps(a)}"
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('job')
    ap.add_argument('clone')
    ap.add_argument('--max-resumes', type=int, default=40)
    ap.add_argument('--stall', type=int, default=1800)
    ap.add_argument('--resume', metavar='SESSION')
    ap.add_argument('--note', metavar='FILE')
    a = ap.parse_args()
    if a.note and not a.resume:
        ap.error('--note goes with --resume')
    if a.note and not os.path.isfile(a.note):
        ap.error(f'--note {a.note} is not a file')
    try:
        first_note = read(a.note) if a.note else None
    except (OSError, ValueError) as e:
        ap.error(f'--note {a.note} is not readable as UTF-8 text: {e}')
    if a.note and not first_note:
        ap.error(f'--note {a.note} is empty')
    job, clone = os.path.realpath(a.job), os.path.realpath(a.clone)
    rules = read(os.path.join(job, 'resume-note.md'))
    if a.resume:
        text, session = (first_note + '\n\n' if a.note else STALLED) + rules, a.resume
    else:
        text, session = read(os.path.join(job, 'prompt.md')), None
    last_refused, repeats, errors = None, 0, 0
    if a.note:
        note(job, f'the first run sends the note in {os.path.realpath(a.note)}')
    used = [int(re.search(r'\d+', f).group()) for f in os.listdir(job)
            if re.fullmatch(r'log-\d+|out-\d+\.json', f)]
    first = max(used) + 1 if used else 0
    for n in range(first, first + a.max_resumes + 1):
        known = None if session else sessions(clone)
        note(job, f'run {n} starts' + (f' (resuming session {session})' if session else ''))
        code, log, out, stalled = run(job, clone, n, text, session, a.stall)
        try:
            session = json.loads(read(out)).get('session_id') or session
        except (OSError, ValueError, AttributeError):
            pass
        if not session and known is not None:
            # only when the list before the run was read: then the one new id is this run's
            now = sessions(clone) or []
            new = [s for s in now if s not in known]
            if len(new) == 1:
                session = new[0]
                note(job, f'run {n} gave no session id; Devin lists one new session, {session}')
        tail = open(log, errors='replace').read()[-3000:]
        if not session:
            note(job, f'FAILED: run {n} ended (exit {code}) with no session id to resume')
            return 1
        if stalled:
            note(job, f'run {n} made no progress for {a.stall} s and was stopped')
            text = STALLED + rules
            last_refused, repeats = None, 0
        elif REFUSED in tail:
            cmd = refused_call(out)
            if cmd is None:
                # nothing to compare, so this refusal neither adds to the streak nor ends it
                note(job, f'run {n} ended at a refused call that its export does not show')
                which, shown = 'one of your tool calls (your conversation shows which)', '.'
            else:
                repeats = repeats + 1 if cmd == last_refused else 1
                last_refused = cmd
                note(job, f'run {n} ended at a refused call: {cmd[:300]}')
                if repeats >= 3:
                    note(job, 'GAVE-UP: the same call was refused 3 times in a row')
                    return 2
                which = 'this call'
                shown = ':\n\n' + (cmd if len(cmd) <= 600 else cmd[:600] + ' [cut short here]')
            text = (f"The lead here. Devin's safety check refused {which}, and nobody can approve "
                    f'one, so your run stopped{shown}\n\nThe check is a fast remote model with a '
                    'short time limit, and when it is slow it refuses calls it allows at other '
                    'times. If the refused call is in a form your brief allows, run it again '
                    'exactly as you sent it; if not, reach the same goal another way that keeps '
                    'to these rules. Carry on with the job from where you left off, without '
                    'redoing finished steps.\n\n' + rules)
        elif code != 0:
            errors += 1
            note(job, f'run {n} ended with exit {code}: {tail[-300:]!r}')
            if errors >= 3:
                note(job, 'FAILED: 3 runs ended with an error from Devin itself')
                return 1
            text = ('The lead here. Your run stopped with an error from Devin itself, not '
                    'from your work. Carry on with the job from where you left off.\n\n' + rules)
        else:
            note(job, f'DONE: run {n} finished; session {session}')
            return 0
    note(job, f'GAVE-UP: {a.max_resumes} resumes used')
    return 2


if __name__ == '__main__':
    raise SystemExit(main())
