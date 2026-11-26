#!/usr/bin/env python3
"""selftest.py: proves the key-run tools work, with a fake claude, so no AI job starts and no key is read.

  /opt/homebrew/bin/python3 -I selftest.py

It checks, in a temporary folder that it deletes afterwards:
 1. wfrun.mjs runs jobs in parallel, retries a failed attempt, returns structured output for a schema,
    adds live notes, passes --args, waits for files, and logs every attempt's cost to --spend-log;
 2. a second run reuses every finished job (no new spend), --redo reruns one, --dry runs nothing;
 3. continue.mjs turns an app journal into a continuation that runs only the unfinished call;
 4. keyrun.py start, then restart while a job runs: the job is taken over (not started again) and finishes once;
 5. jobwatch.py exits when a job finishes;
 6. failover.py sees a usage-limit message in an app run and moves the unfinished calls to wfrun;
 7. limitwatch.py sees the limit message;
 8. keystatus.py lists the spend and new media once, and not again after --mark;
 9. keyrun.py restart --kill stops one running job with its whole process tree (and, with --free-port, the
    server it left on its port), takes over the other, and the stopped job starts again and finishes;
10. gate_queue.py gates queued commits one at a time and records each exit code.
Prints PASS or the first failure, and exits 0 or 1.
"""
import json, os, pathlib, shutil, subprocess, sys, tempfile, time

HERE = pathlib.Path(__file__).resolve().parent
NODE = str(pathlib.Path.home() / '.local/share/fnm/aliases/default/bin/node')
PY = sys.executable
tmp = pathlib.Path(tempfile.mkdtemp(prefix='studio-runs-selftest-'))
procs = []

FAKE = r'''#!/opt/homebrew/bin/python3 -I
import json, os, pathlib, sys, time
prompt = sys.stdin.read()
args = sys.argv[1:]
d = pathlib.Path(os.environ['FAKE_DIR'])
for tok in prompt.split():
    if tok.startswith('FAKE:sleep='):
        time.sleep(float(tok.split('=')[1]))
    if tok.startswith('FAKE:serve-once='):
        port = tok.split('=')[1]
        f = d / ('served-' + port)
        if not f.exists():
            f.write_text('1')
            import subprocess
            subprocess.Popen(['/opt/homebrew/bin/python3', '-I', '-m', 'http.server', port, '--bind', '127.0.0.1'], cwd=os.getcwd(),
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(60)
    if tok.startswith('FAKE:fail-once:'):
        f = d / ('failed-' + tok.split(':')[2])
        if not f.exists():
            f.write_text('1')
            print(json.dumps({'is_error': True, 'result': 'fake failure', 'total_cost_usd': 0.001})); sys.exit(1)
out = {'is_error': False, 'result': 'fake result for: ' + prompt[:40], 'total_cost_usd': 0.01}
if '--json-schema' in args:
    out['structured_output'] = {'summary': 'fake summary', 'problems': []}
with open(d / 'calls.log', 'a') as f:
    f.write(prompt.split()[0] + '\n')
print(json.dumps(out))
'''


def fail(msg):
    print('FAIL:', msg)
    cleanup()
    sys.exit(1)


def cleanup():
    for p in procs:
        try:
            p.kill()
        except Exception:
            pass
    subprocess.run(['/usr/bin/pkill', '-f', str(tmp)], capture_output=True)


def run(cmd, env=None, timeout=120, check=True):
    r = subprocess.run(cmd, capture_output=True, text=True, env=env, timeout=timeout)
    if check and r.returncode != 0:
        fail(f'{cmd[:3]} exited {r.returncode}: {r.stdout[-800:]} {r.stderr[-800:]}')
    return r


def lines(p):
    return [json.loads(l) for l in pathlib.Path(p).read_text().splitlines() if l.strip()] if pathlib.Path(p).exists() else []


def wait(cond, secs, what):
    t = time.time()
    while time.time() - t < secs:
        if cond():
            return
        time.sleep(0.2)
    fail(f'timed out waiting for {what}')


fake = tmp / 'claude'
fake.write_text(FAKE)
fake.chmod(0o755)
(tmp / 'fake').mkdir()
env = dict(os.environ, FAKE_DIR=str(tmp / 'fake'), ANTHROPIC_API_KEY='fake-not-a-key', WFRUN_RETRY_MS='100',
           WFRUN_ADOPT_POLL_MS='200', WFRUN_WAIT_POLL_MS='200', JOBWATCH_POLL_S='0.3', FAILOVER_POLL_S='0.3',
           LIMITWATCH_POLL_S='0.3', KEYRUN_POLL_S='0.3', FAILOVER_NO_NOTIFY='1')
spend = tmp / 'spend.jsonl'
work = tmp / 'work'
work.mkdir()
WF = [NODE, str(HERE / 'wfrun.mjs'), '--claude', str(fake), '--spend-log', str(spend), '--cwd', str(work)]

try:
    # 1. a run with three jobs
    s1 = tmp / 's1.js'
    s1.write_text('''export const meta = { name: 'selftest', description: 'selftest', phases: [{ title: 'A' }] }
phase('A')
const S = { type: 'object', properties: { summary: { type: 'string' }, problems: { type: 'array', items: { type: 'string' } } }, required: ['summary'] }
const r = await parallel([
  () => agent('one FAKE:ok', { label: 'one' }),
  () => agent('two FAKE:fail-once:two', { label: 'two' }),
  () => agent('three', { label: 'three', schema: S }),
])
const missing = await waitFiles([args.exists], '2099-01-01T00:00:00')
return { r, missing }
''')
    (tmp / 'args.json').write_text(json.dumps({'exists': str(s1)}))
    (tmp / 'live.json').write_text(json.dumps({'three': 'LIVE NOTE FOR THREE'}))
    out1 = tmp / 'out1'
    run(WF + ['--script', str(s1), '--out', str(out1), '--args', str(tmp / 'args.json'), '--live-notes', str(tmp / 'live.json')], env)
    j = lines(out1 / 'journal.jsonl')
    if sorted(d['label'] for d in j if d['ok']) != ['one', 'three', 'two']:
        fail(f'journal after run 1: {j}')
    if len(lines(spend)) != 4:
        fail(f'spend log should have 4 attempts (two failed once), has {len(lines(spend))}')
    if 'LIVE NOTE FOR THREE' not in (out1 / 'prompts/three.md').read_text():
        fail('live note not added to the prompt')
    final = json.loads((out1 / 'final.json').read_text())
    if final['r'][2]['summary'] != 'fake summary' or final['missing'] != []:
        fail(f'final.json: {final}')
    if not json.loads((out1 / 'status.json').read_text())['finished']:
        fail('status not finished')
    print('ok 1 wfrun: parallel jobs, a retry, structured output, live notes, args, waitFiles, spend log')

    # 2. rerun reuses, redo reruns one, dry runs nothing
    run(WF + ['--script', str(s1), '--out', str(out1), '--args', str(tmp / 'args.json')], env)
    if len(lines(spend)) != 4:
        fail('a second run redid finished jobs')
    run(WF + ['--script', str(s1), '--out', str(out1), '--args', str(tmp / 'args.json'), '--redo', 'one'], env)
    if len(lines(spend)) != 5:
        fail('--redo one did not rerun exactly one job')
    r = run([NODE, str(HERE / 'wfrun.mjs'), '--dry', '--script', str(s1), '--out', str(tmp / 'dry'), '--args', str(tmp / 'args.json')], env)
    if r.stdout.count('WOULD RUN') != 3 or len(lines(spend)) != 5:
        fail(f'--dry: {r.stdout}')
    print('ok 2 saved results reused, --redo, --dry')

    # 3. continue.mjs from an app journal
    appj = tmp / 'app-journal.jsonl'
    appj.write_text('\n'.join(json.dumps(x) for x in [
        {'type': 'started', 'key': 'k1', 'label': 'one'}, {'type': 'result', 'key': 'k1', 'result': 'saved one'},
        {'type': 'started', 'key': 'k2', 'label': 'two'}, {'type': 'result', 'key': 'k2', 'result': "You've hit your 5-hour limit · resets 7:50am"},
        {'type': 'started', 'key': 'k3', 'label': 'three'}]) + '\n')
    cont = tmp / 's1-cont.js'
    r = run([NODE, str(HERE / 'continue.mjs'), '--script', str(s1), '--journal', str(appj), '--out', str(cont)], env)
    if 'saved results [one]' not in r.stdout:
        fail(f'continue.mjs: {r.stdout}')
    r = run([NODE, str(HERE / 'wfrun.mjs'), '--dry', '--script', str(cont), '--out', str(tmp / 'dry2'), '--args', str(tmp / 'args.json')], env)
    if 'WOULD RUN two' not in r.stdout or 'WOULD RUN three' not in r.stdout or 'WOULD RUN one' in r.stdout:
        fail(f'continuation dry run: {r.stdout}')
    print('ok 3 continue.mjs: finished calls come back saved; a call cut off by a limit runs again')

    # 4. keyrun start, then restart while a job runs: the job is taken over
    s2 = tmp / 's2.js'
    s2.write_text('''export const meta = { name: 'selftest2', description: 'selftest', phases: [{ title: 'A' }] }
const a = await agent('slow FAKE:sleep=5', { label: 'slow' })
const b = await agent('next', { label: 'next' })
return { a, b }
''')
    out2 = tmp / 'out2'
    KR = [PY, '-I', str(HERE / 'keyrun.py')]
    common = ['--key-cmd', '/bin/echo fake-not-a-key', '--claude', str(fake), '--node', NODE]
    run(KR + ['start', '--out', str(out2), '--script', str(s2), '--spend-log', str(spend), '--cwd', str(work), '--max', '2'] + common, env)
    wait(lambda: 'slow' in run(KR + ['ps', '--out', str(out2)], env).stdout, 20, 'the slow job to start')
    r = run(KR + ['restart', '--out', str(out2), '--why', 'selftest'], env)
    if 'taking over slow' not in r.stdout:
        fail(f'restart did not take over the slow job: {r.stdout}')
    wait(lambda: (out2 / 'status.json').exists() and json.loads((out2 / 'status.json').read_text()).get('finished'), 40, 'run 2 to finish')
    if (tmp / 'fake/calls.log').read_text().split().count('slow') != 1:
        fail('the slow job was started again instead of taken over')
    if 'adopt   slow' not in (out2 / 'run.log').read_text():
        fail('run.log has no adopt line')
    if [d['label'] for d in lines(out2 / 'journal.jsonl')] != ['slow', 'next']:
        fail(f'run 2 journal: {lines(out2 / "journal.jsonl")}')
    rec = json.loads((out2 / 'keyrun.json').read_text())
    if [h['action'] for h in rec['history']] != ['start', 'restart']:
        fail(f'keyrun.json history: {rec["history"]}')
    print('ok 4 keyrun start and restart: a running job taken over, not redone')

    # 5. jobwatch exits when a job finishes
    out3 = tmp / 'out3'
    s3 = tmp / 's3.js'
    s3.write_text("export const meta = { name: 's3', description: 's', phases: [] }\nreturn await agent('w FAKE:sleep=2', { label: 'w' })\n")
    run(KR + ['start', '--out', str(out3), '--script', str(s3), '--spend-log', str(spend), '--cwd', str(work)] + common, env)
    wait(lambda: (out3 / 'status.json').exists(), 10, 'run 3 status')
    r = run([PY, '-I', str(HERE / 'jobwatch.py'), str(out3), '0'], env, timeout=40)
    if 'done  w' not in r.stdout:
        fail(f'jobwatch: {r.stdout}')
    print('ok 5 jobwatch: told when a job finished')

    # 6. failover moves an app run cut off by a limit to the key
    apprun = tmp / 'apprun'
    apprun.mkdir()
    (apprun / 'journal.jsonl').write_text(json.dumps({'type': 'started', 'key': 'k1', 'label': 'one'}) + '\n' + json.dumps({'type': 'result', 'key': 'k1', 'result': 'saved one'}) + '\n')
    agentf = apprun / 'agent-x.jsonl'
    agentf.write_text(json.dumps({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'working'}]}}) + '\n')
    out4 = tmp / 'out4'
    fo = subprocess.Popen([PY, '-I', str(HERE / 'failover.py'), '--name', 'selftest', '--run', str(apprun), '--script', str(s1),
                           '--out', str(out4), '--done', str(tmp / 'never'), '--spend-log', str(spend), '--cwd', str(work), '--quiet', '1',
                           '--wfrun-arg=--args', f'--wfrun-arg={tmp / "args.json"}'] + common,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    procs.append(fo)
    lw = subprocess.Popen([PY, '-I', str(HERE / 'limitwatch.py'), str(apprun)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    procs.append(lw)
    time.sleep(1.5)
    with open(agentf, 'a') as f:
        f.write(json.dumps({'type': 'assistant', 'isApiErrorMessage': True, 'message': {'content': [{'type': 'text', 'text': "You've hit your 5-hour limit · resets 7:50am"}]}}) + '\n')
    wait(lambda: fo.poll() is not None, 30, 'failover to hand over')
    wait(lambda: (out4 / 'status.json').exists() and json.loads((out4 / 'status.json').read_text()).get('finished'), 40, 'the failover run to finish')
    st = json.loads((out4 / 'status.json').read_text())
    if st['cached'] != ['one'] or sorted(st['done']) != ['three', 'two']:
        fail(f'failover run status: {st}')
    print('ok 6 failover: limit seen, unfinished calls moved to wfrun, finished call reused')
    wait(lambda: lw.poll() is not None, 10, 'limitwatch')
    if 'LIMIT in' not in lw.stdout.read():
        fail('limitwatch did not report the limit')
    print('ok 7 limitwatch: limit seen')

    # 8. keystatus
    media = tmp / 'media'
    media.mkdir()
    (media / 'shot.png').write_bytes(b'\x89PNG fake')
    KS = [PY, '-I', str(HERE / 'keystatus.py'), '--out', str(out1), '--out', str(out2), '--spend-log', str(spend), '--media', str(media), '--state', str(tmp / 'ks')]
    r = run(KS, env)
    if 'new pictures, films and sound since 1970-01-01 00:00:00: 1' not in r.stdout or 'in all in spend.jsonl: $' not in r.stdout:
        fail(f'keystatus: {r.stdout}')
    run(KS + ['--mark'], env)
    (media / 'copy.png').write_bytes(b'\x89PNG fake')
    r = run(KS, env)
    if ': 0' not in r.stdout.split('new pictures, films and sound since')[1].splitlines()[0]:
        fail(f'keystatus after --mark: {r.stdout}')
    print('ok 8 keystatus: spend and new media, each file shown once')

    # 9. restart --kill one job (and the server it left), take over the other
    import socket
    def port_open(port):
        with socket.socket() as so:
            so.settimeout(0.3)
            return so.connect_ex(('127.0.0.1', port)) == 0
    port = 5440
    while port_open(port):
        port += 1
    s5 = tmp / 's5.js'
    s5.write_text(f'''export const meta = {{ name: 's5', description: 's', phases: [] }}
return await parallel([
  () => agent('stuck FAKE:serve-once={port}', {{ label: 'stuck' }}),
  () => agent('keep FAKE:sleep=6', {{ label: 'keep' }}),
])
''')
    out5 = tmp / 'out5'
    run(KR + ['start', '--out', str(out5), '--script', str(s5), '--spend-log', str(spend), '--cwd', str(work)] + common, env)
    wait(lambda: port_open(port) and 'keep' in run(KR + ['ps', '--out', str(out5)], env).stdout, 20, 'both jobs to run and the server to listen')
    r = run(KR + ['restart', '--out', str(out5), '--why', 'selftest kill', '--kill', 'stuck', '--free-port', f'stuck={port}:{work}'], env)
    if 'taking over keep' not in r.stdout or 'stopping stuck' not in r.stdout:
        fail(f'restart --kill: {r.stdout}')
    wait(lambda: not port_open(port), 10, 'the stopped job\'s server to be gone')
    wait(lambda: (out5 / 'status.json').exists() and json.loads((out5 / 'status.json').read_text()).get('finished'), 40, 'run 5 to finish')
    labels = sorted(d['label'] for d in lines(out5 / 'journal.jsonl') if d['ok'])
    if labels != ['keep', 'stuck']:
        fail(f'run 5 journal: {labels}')
    calls = (tmp / 'fake/calls.log').read_text().split()
    if calls.count('keep') != 1 or calls.count('stuck') != 1:
        fail(f'calls: keep {calls.count("keep")}, stuck {calls.count("stuck")} (each should finish once)')
    print('ok 9 keyrun restart --kill: one job stopped with its server and started again, the other taken over')

    # 10. gate_queue on a scratch repo
    repo = tmp / 'repo'
    repo.mkdir()
    g = lambda *x: run(['git', '-C', str(repo)] + list(x), env)
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
    (repo / 'ok').write_text('1'); g('add', 'ok'); g('commit', '-qm', 'one')
    sha1 = g('rev-parse', 'HEAD').stdout.strip()
    g('rm', '-q', 'ok'); g('commit', '-qm', 'two')
    sha2 = g('rev-parse', 'HEAD').stdout.strip()
    gd = tmp / 'gate-copy'
    g('worktree', 'add', '-q', '--detach', str(gd), sha1)
    logs = tmp / 'gate-logs'
    logs.mkdir()
    (logs / 'queue.txt').write_text(sha1 + '\n' + sha2 + '\n')
    (logs / 'stop').write_text('')
    run([PY, '-I', str(HERE / 'gate_queue.py'), '--gate-dir', str(gd), '--log-dir', str(logs), '--setup', '', '--poll', '0.2', '--',
         '/bin/sh', '-c', 'test -f ok && echo "gate: green" || { echo "gate: red"; exit 1; }'], env, timeout=60)
    got = [l.split()[:2] + [l.split()[-1]] for l in (logs / 'done.txt').read_text().splitlines()]
    if got != [[sha1, 'rc=0', 'green'], [sha2, 'rc=1', 'red']]:
        fail(f'gate_queue done.txt: {got}')
    print('ok 10 gate_queue: each queued commit gated once, exit codes recorded')
    print('PASS')
finally:
    cleanup()
    shutil.rmtree(tmp, ignore_errors=True)
