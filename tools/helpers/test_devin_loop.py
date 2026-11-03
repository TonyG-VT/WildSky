"""Checks devin-loop.py's refusal handling and --note checks without starting Devin.

Run: /opt/homebrew/bin/python3 -I tools/helpers/test_devin_loop.py (prints PASS or FAIL per check, then ALL PASS)."""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'devin-loop.py')
spec = importlib.util.spec_from_file_location('devin_loop', SRC)
dl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dl)
ok = True


def check(name, cond):
    global ok
    ok &= bool(cond)
    print(('PASS ' if cond else 'FAIL ') + name)


def export(call=None, fn='exec_command', session='s1', extra=None):
    steps = []
    if call is not None:
        args = {'command': call} if fn == 'exec_command' else call
        steps = [{'tool_calls': [{'tool_call_id': 't1', 'function_name': fn, 'arguments': args}],
                  'observation': {'results': [{'source_call_id': 't1', 'content': dl.REFUSAL + ' by the user'}]}}]
    d = {'session_id': session, 'steps': steps}
    d.update(extra or {})
    return d


tmp = tempfile.mkdtemp(prefix='devin-loop-test-')

# refused_call on its own
p = os.path.join(tmp, 'x.json')
check('missing export gives None', dl.refused_call(os.path.join(tmp, 'nope.json')) is None)
open(p, 'w').write('not json')
check('unreadable export gives None', dl.refused_call(p) is None)
open(p, 'w').write('[1, 2]')
check('a list export gives None, not a crash', dl.refused_call(p) is None)
json.dump(export(), open(p, 'w'))
check('no refused call gives None', dl.refused_call(p) is None)
json.dump(export('blender -b x'), open(p, 'w'))
check('a shell call gives its command', dl.refused_call(p) == 'blender -b x')
json.dump(export({'path': 'a', 'content': 'y' * 2000}, fn='write_file'), open(p, 'w'))
r = dl.refused_call(p)
check('another call gives its tool and all its arguments', r.startswith('write_file {') and len(r) > 2000)

# --note checks, run as a program: each must stop before any file in the job is read
def prog(*args):
    return subprocess.run([sys.executable, '-I', SRC, *args], capture_output=True, text=True)

r = prog('/nonexistent-job', '/nonexistent-clone', '--note', '/etc/hosts')
check('--note without --resume is a usage error', r.returncode == 2 and '--note goes with --resume' in r.stderr)
r = prog('/nonexistent-job', '/nonexistent-clone', '--resume', 's', '--note', tmp)
check('a folder as --note is refused', r.returncode == 2 and 'is not a file' in r.stderr)
job = os.path.join(tmp, 'job')
os.mkdir(job)
open(os.path.join(job, 'resume-note.md'), 'w').write('RULES')
empty = os.path.join(tmp, 'empty.md')
open(empty, 'w').write('  \n\n ')
r = prog(job, tmp, '--resume', 's', '--note', empty)
check('an empty --note is refused', r.returncode == 2 and 'is empty' in r.stderr)
check('a refused --note starts nothing', not os.path.exists(os.path.join(job, 'loop.log')))


# the loop itself, with Devin replaced by a script of results
def loop(results, argv):
    job = tempfile.mkdtemp(dir=tmp)
    open(os.path.join(job, 'resume-note.md'), 'w').write('RULES')
    open(os.path.join(job, 'prompt.md'), 'w').write('BRIEF\n')
    sent = []

    def fake_run(job_, clone, n, text, session, stall):
        sent.append((text, session))
        code, refused, exp = results[len(sent) - 1]
        log, out = os.path.join(job_, f'log-{n}'), os.path.join(job_, f'out-{n}.json')
        open(log, 'w').write(dl.REFUSED if refused else 'ok')
        if exp is not None:
            json.dump(exp, open(out, 'w'))
        return code, log, out, False

    dl.run, dl.sessions = fake_run, lambda clone: ['s1']
    sys.argv = ['devin-loop.py', job, tmp] + [a.replace('JOB', job) for a in argv]
    code = dl.main()
    return code, sent, open(os.path.join(job, 'loop.log')).read()


A = export('blender A')
code, sent, log = loop([(1, True, A), (1, True, export()), (1, True, A), (1, True, A)], [])
check('fresh start sends the brief', sent[0] == ('BRIEF', None))
check('A, unknown, A, A gives up on the fourth run', code == 2 and len(sent) == 4 and 'GAVE-UP' in log)
check('the note after A shows A and asks for it as sent',
      'refused this call' in sent[1][0] and 'blender A' in sent[1][0]
      and 'run it again exactly as you sent it' in sent[1][0] and sent[1][0].endswith('RULES'))
check('the note after an unknown call points to the conversation, with no placeholder',
      'your conversation shows which' in sent[2][0] and 'export' not in sent[2][0]
      and 'stopped.\n\nThe check' in sent[2][0])
check('loop.log names the unknown refusal', 'that its export does not show' in log)

code, sent, log = loop([(1, True, A), (1, True, None), (1, True, None), (1, True, None), (0, False, A)], [])
check('unreadable exports keep the session and never give up alone',
      code == 0 and [s for _, s in sent[1:]] == ['s1'] * 4 and 'DONE' in log)

B = export({'path': 'a', 'content': 'z' * 2000}, fn='write_file')
code, sent, log = loop([(1, True, B), (1, True, A), (0, False, A)], [])
check('a long call is shown cut short', '[cut short here]' in sent[1][0] and len(sent[1][0]) < 1600)
check('a different call starts the count over', code == 0 and 'GAVE-UP' not in log)

note = os.path.join(tmp, 'note.md')
open(note, 'w', encoding='utf-8').write('\nLEAD NOTE é\n\n')
code, sent, log = loop([(0, False, A)], ['--resume', 's9', '--note', note])
check('--note goes first, then the rules, on the given session',
      sent[0] == ('LEAD NOTE é\n\nRULES', 's9') and code == 0)
check('loop.log has the note path', os.path.realpath(note) in log)
code, sent, log = loop([(0, False, A)], ['--resume', 's9'])
check('--resume alone sends the stall note', sent[0] == (dl.STALLED + 'RULES', 's9'))


# Grok's second review (S3s): the note is read before the job, odd exports never crash, the real refusal wins
r = prog(os.path.join(tmp, 'no-job'), tmp, '--resume', 's', '--note', empty)
check('an empty --note is refused before the job is read', r.returncode == 2 and 'is empty' in r.stderr)
bad = os.path.join(tmp, 'bad.md')
open(bad, 'wb').write(b'\xff\xfe\x00bad')
r = prog(os.path.join(tmp, 'no-job'), tmp, '--resume', 's', '--note', bad)
check('a --note that is not UTF-8 is a usage error', r.returncode == 2 and 'not readable as UTF-8' in r.stderr)
for name, body in (('steps null', {'steps': None}), ('a step not an object', {'steps': [1]}),
                   ('a result not an object', {'steps': [{'tool_calls': [], 'observation': {'results': [1]}}]})):
    json.dump(body, open(p, 'w'))
    check(f'{name} gives None, not a crash', dl.refused_call(p) is None)
two = {'steps': [{'tool_calls': [
    {'tool_call_id': 'e', 'function_name': 'edit', 'arguments': {'path': 'n.md'}},
    {'tool_call_id': 'c', 'function_name': 'exec_command', 'arguments': {'command': 'echo other'}},
    {'tool_call_id': 'x', 'function_name': 'exec_command', 'arguments': {'command': 'blender REAL'}}],
    'observation': {'results': [
        {'source_call_id': 'e', 'content': 'edited: the step was rejected earlier'},
        {'source_call_id': 'c', 'content': 'Tool call canceled because another tool call in this step was rejected'},
        {'source_call_id': 'x', 'content': 'Tool execution was rejected by the user'}]}}]}
json.dump(two, open(p, 'w'))
check('the refused call wins over an edit or a cancelled sibling that says "rejected"', dl.refused_call(p) == 'blender REAL')
code, sent, log = loop([(1, True, A), (1, True, [1, 2]), (0, False, A)], [])
check('a list export in the loop keeps the session and goes on', code == 0 and sent[2][1] == 's1' and 'does not show' in log)

shutil.rmtree(tmp, ignore_errors=True)
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
