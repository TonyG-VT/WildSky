"""blind_round.py: blind listening rounds by Gemini through the ai-team skill's `nerdy ai-accounts gemini` (USES THE GEMINI
SUBSCRIPTION in `run`; prep and read are offline). The listener only helps leave weak takes out; the user has the last word.

  /opt/homebrew/bin/python3 -I blind_round.py takes  PLAN.json DIR [--group N]   sets of takes of one line each: "which
      take sounds most said, and is it said or read?" --group N splits the sets into batches of N (DIR/b01, b02 ...) that
      `run` sends side by side: Riverheart's whole passes of 19 sets never answered, groups of 4 or 5 took 2 to 4 min.
  /opt/homebrew/bin/python3 -I blind_round.py sounds PLAN.json DIR   sound takes in batches, with known-bad controls in
                                                                    every batch: rated or classified, the plan's questions
  ~/.local/opt/coacd-1.0.14/bin/python -I blind_round.py ...         (sounds needs numpy for the levelled copies)
  /opt/homebrew/bin/python3 -I blind_round.py run DIR --model MODEL [--mode accept-edits] [--timeout 900] [--cmd PROGRAM]
      runs every batch of DIR at once, each in its own folder (`nerdy ai-accounts gemini 1 -p PROMPT --model MODEL --mode
      MODE --output-format json`, stdin closed) -> gemini.json, gemini.err. A batch still running at --timeout seconds is
      stopped by its own process id. --model: Gemini's top model from the ai-team skill. --cmd: a stand-in program, for tests.
  /opt/homebrew/bin/python3 -I blind_round.py read DIR [DIR ...]     the answers -> DIR/verdicts.json (sounds) or
      picks.json beside the first DIR (takes: several passes combined: most votes, then heard "said" more often, then the
      lowest "measure"). Exit 1 if a control was heard as passing (that batch's verdicts aren't trusted) or an answer is missing.

PLAN for takes:  {"about": "the game, in its own words", "sets": [{"id", "text", "who", "before",
                  "takes": {"t1": "a.wav", ...}, "measure": {"t1": -82.1, ...} (optional, lower is better)}],
                  "refs": {"NAME": {"file": "ref.wav", "text": "its words", "who": "who says it"}} (optional: how each
                  character already sounds in the game, copied into every batch as listen/ref_NAME.wav)}
                  An audio tag at the start of a text ("[casually] ...") is left out of sets.txt: it isn't said.
PLAN for sounds: {"kind": "rate" or "classify", "about": "...", "batch": 15,
                  "sounds": {"ID": {"want": "what it is for and should sound like", "loop": false, "takes": {"t1": "a.wav"}}},
                  "controls": {"ID": {"want": "...", "loop": false, "file": "bad.wav"}},
                  rate:     "questions": {"natural": "true if ...", ...}, "keep": {"natural": true, ...}
                  classify: "answers": {"name": "what it means", ...}, "pass": "name", "avoid": "a thing it must not sound like"}
Nothing in a plan has a default: the questions, what passes and the controls come from what the user said about the game.
Copies are levelled for listening (loops by RMS to -26 dBFS, short sounds by peak to -3 dBFS, never over -1 dBFS) and
named at random (classify: x01.wav ..., with nothing about their purpose; rate: ID_A.wav ... with wanted.txt).

Made general for the voices-and-sounds skill 2026-11-26 from Riverheart's ~/ai-runs/riverheart/wed/granny-voice-c/tools/judge.py
(takes; 17 recordings, every pick heard "said", 2026-11-26), ~/ai-runs/riverheart/content/sfx/tools/sound3_judge.py (rate,
7 rounds 2026-11-25, and 3 monday-sound rounds run the same way on 11-26) and ripple2_judge.py (classify, 10 rounds
2026-11-24). On 2026-11-27, from the words jobs' judge.py (`~/ai-runs/riverheart/wed/monday-words/tools/`, every pick heard "said"):
`takes --group`, the "no second rounds" sentence, the optional reference voices and leaving audio tags out of sets.txt.
Changed: the prompts carry no game, the
controls go in every batch (Riverheart put them in one batch or spread them at random) and read checks them (Riverheart
printed them for a person to look at). Proven offline only, with stand-in programs (see the skill's Scripts section).
"""
import argparse
import concurrent.futures as cf
import json
import os
import random
import re
import shutil
import signal
import subprocess
import sys
import wave

NERDY = os.path.expanduser('~/.local/bin/nerdy')
SAFETY = ('Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender '
          'bridge) or to any local server you did not start yourself.')

TAKES_PROMPT = """The folder "listen" holds sets of voice takes from a game. {about} In each set (sNN_A.wav, sNN_B.wav and so on), every take is the same words in the same voice. listen/sets.txt gives each set's words, who is speaking and when, and what was heard just before it.{refs} Use only your file tools to read and listen: do not run any shell command.

For each set, listen to every take and pick the one that sounds most like a real person saying it in that moment: natural and conversational, not read aloud, not announced like a TV host or narrator, not sing-song, not flat like a list item, and not over-acted. If two or more are equally best, pick any one of them. Work through the sets one after another and answer as soon as every set has its pick: no second rounds. Then say whether your pick really sounds said ("said") or still sounds read ("read"). Note any problem in any take: a wrong or missing word, a cut-off start or ending, a glitch, an odd pause, a strange noise, hiss or echo, or a voice that suddenly changes{refnote}.

Answer with JSON only, in this shape:
{{"sets": {{"s01": {{"best": "A", "verdict": "said", "why": "one plain sentence", "problems": "take letters and what is wrong, or empty"}}, ...}}}}

{safety}
"""
PROBLEMS = ('anything wrong: a click, a cut-off, distortion, hiss or noise, a voice or music where none belongs, a sound that '
            'does not belong, a spot that would jump out of a quiet background loop, a long silence, anything that could startle '
            'a player. For loops, say at what second anything stands out. "" if nothing.')
RATE_PROMPT = """These are sounds for a game. {about}

listen/wanted.txt says, for each sound, what it is for and what it should sound like, and lists its takes (NAME_A.wav, NAME_B.wav and so on). Listen to every take all the way through. Read files only: do not run any shell command.

For each take, answer:
{questions}
- "hear": a few words on what you actually hear
- "problems": {problems}

Then, for each sound, name the best take, or "none" if no take is right ({keep}).

Be strict and honest.

Answer with JSON only, in this shape, with every take:
{{"takes": {{"{first}_A": {{{shape}, "hear": "a few words", "problems": ""}}, ...}}, "best": {{"{first}": "A", ...}}}}

{safety}
"""
CLASSIFY_PROMPT = """Each .wav file in the folder "listen" is one short sound. Listen to every file and say what it sounds like to you. Read files only: do not run any shell command.

For each file, pick the one answer that fits best:
{answers}

Also say in a few words what you hear{avoid_q}, and note {problems}

Answer with JSON only, in this shape, with every file:
{{"files": {{"x01.wav": {{"is": "{first}", "hear": "a few words",{avoid_shape} "problems": ""}}, ...}}}}

{safety}
"""


def level(src, dst, loop):
    import numpy as np
    with wave.open(src) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        assert w.getsampwidth() == 2, f'{src}: not 16-bit'
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    x = x.reshape(-1, ch)
    g = (10 ** (-26 / 20) / max(1e-9, np.sqrt((x ** 2).mean()))) if loop else (10 ** (-3 / 20) / max(1e-9, np.abs(x).max()))
    g = min(g, 10 ** (-1 / 20) / max(1e-9, np.abs(x).max()))
    y = np.clip(np.round(x * g * 32767), -32768, 32767).astype('<i2')
    with wave.open(dst, 'wb') as w:
        w.setnchannels(ch); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


def need(paths):
    missing = [p for p in paths if not os.path.exists(p)]
    if missing:
        print('missing:', *missing, file=sys.stderr)
        sys.exit(2)


def fresh(d):
    if os.path.isdir(d):
        shutil.rmtree(d)
    os.makedirs(os.path.join(d, 'listen'))


TAG = re.compile(r'^\[[^\]]+\]\s*')   # an audio tag before the words is not said


def prep_takes(plan, d, group=0):
    sets, refs = plan['sets'], plan.get('refs', {})
    need([p for s in sets for p in s['takes'].values()] + [r['file'] for r in refs.values()])
    chunks = [sets] if not group or group >= len(sets) else [sets[i:i + group] for i in range(0, len(sets), group)]
    if len(chunks) == 1:
        fresh(d)
    else:
        if os.path.isdir(d):
            shutil.rmtree(d)
        os.makedirs(d)
        json.dump({'kind': 'takes', 'groups': [f'b{b:02d}' for b in range(1, len(chunks) + 1)]}, open(os.path.join(d, 'key.json'), 'w'), indent=1)
    rnd = random.Random(os.path.basename(os.path.normpath(d)))
    ref_text = (' The listen/ref_*.wav files are how each character already sounds in the game (their words are in sets.txt too): '
                'every pick should sound like that same character.') if refs else ''
    files_total = 0
    for b, chunk in enumerate(chunks, 1):
        bd = d if len(chunks) == 1 else os.path.join(d, f'b{b:02d}')
        os.makedirs(os.path.join(bd, 'listen'), exist_ok=True)
        key, rows = {}, []
        for name, r in refs.items():
            shutil.copy(r['file'], os.path.join(bd, 'listen', f'ref_{name}.wav'))
            rows.append(f'ref_{name}.wav: "{TAG.sub("", r.get("text", ""))}" ({r.get("who", name)}), as the game already has it.')
        for i, s in enumerate(chunk, 1):
            sid = f's{i:02d}'
            tk = list(s['takes'].items())
            rnd.shuffle(tk)
            key[sid] = {'id': s['id'], 'text': s['text'], 'takes': {}, 'measure': s.get('measure', {})}
            for letter, (tid, path) in zip('ABCDEFGHIJKL', tk):
                shutil.copy(path, os.path.join(bd, 'listen', f'{sid}_{letter}.wav'))
                key[sid]['takes'][letter] = tid
            files = ', '.join(f'{sid}_{l}.wav' for l in key[sid]['takes'])
            rows.append(f'{sid}: "{TAG.sub("", s["text"])}" ({s.get("who", "")}; heard just before: {s.get("before", "nothing")}). Takes: {files}')
        open(os.path.join(bd, 'listen', 'sets.txt'), 'w').write('\n'.join(rows) + '\n')
        json.dump({'kind': 'takes', 'sets': key}, open(os.path.join(bd, 'key.json'), 'w'), indent=1)
        open(os.path.join(bd, 'prompt.md'), 'w').write(TAKES_PROMPT.format(
            about=plan.get('about', ''), refs=ref_text, refnote=', or a take that doesn\'t sound like the reference voice' if refs else '',
            safety=SAFETY))
        files_total += sum(len(k['takes']) for k in key.values())
    print(f'{len(sets)} sets, {files_total} files in {len(chunks)} batch{"es" if len(chunks) > 1 else ""} under {d}')


def prep_sounds(plan, d):
    kind = plan['kind']
    if kind not in ('rate', 'classify'):
        sys.exit('kind must be rate or classify')
    for k in (['questions', 'keep'] if kind == 'rate' else ['answers', 'pass']):
        if k not in plan:
            sys.exit(f'a {kind} plan needs "{k}" (nothing has a default: it comes from what the user said about the game)')
    sounds, controls, most = plan['sounds'], plan.get('controls', {}), int(plan.get('batch', 15))
    if not controls:
        print('warning: no controls, so nothing shows whether the listener hears what is wrong', file=sys.stderr)
    need([p for s in sounds.values() for p in s['takes'].values()] + [c['file'] for c in controls.values()])
    room = most - len(controls)
    if room < 1:
        sys.exit('batch is too small for the controls')
    rnd = random.Random(os.path.basename(os.path.normpath(d)))
    if kind == 'rate':   # a sound's takes stay together, so the listener can name the best
        groups, cur = [], []
        for sid, s in sounds.items():
            n = len(s['takes'])
            if n > room:
                sys.exit(f'{sid} has {n} takes: more than a batch holds with the controls ({room})')
            if cur and sum(len(sounds[x]['takes']) for x in cur) + n > room:
                groups.append(cur); cur = []
            cur.append(sid)
        groups.append(cur)
    else:
        items = [(sid, t) for sid, s in sounds.items() for t in s['takes']]
        rnd.shuffle(items)
        groups = [items[i:i + room] for i in range(0, len(items), room)]
    if os.path.isdir(d):
        shutil.rmtree(d)
    key = {'kind': kind, 'pass': plan.get('pass'), 'keep': plan.get('keep'), 'avoid': plan.get('avoid'), 'files': {}}
    for b, group in enumerate(groups, 1):
        bd = os.path.join(d, f'b{b}')
        os.makedirs(os.path.join(bd, 'listen'))
        if kind == 'rate':
            rows = []
            for sid in list(group) + list(controls):
                c = sid in controls
                srcs = [('control', controls[sid]['file'])] if c else list(sounds[sid]['takes'].items())
                rnd.shuffle(srcs)
                names = []
                for letter, (take, src) in zip('ABCDEFGHIJKLMNOP', srcs):
                    fn = f'{sid}_{letter}.wav'
                    names.append(fn)
                    level(src, os.path.join(bd, 'listen', fn), bool((controls if c else sounds)[sid].get('loop')))
                    key['files'][f'b{b}/{fn}'] = {'id': sid, 'take': take, 'control': c}
                rows.append(f'{sid}: {(controls if c else sounds)[sid].get("want", "")} Takes: {", ".join(names)}')
            open(os.path.join(bd, 'listen', 'wanted.txt'), 'w').write('\n\n'.join(rows) + '\n')
            qs = '\n'.join(f'- "{q}": {m}' for q, m in plan['questions'].items())
            keep = ', '.join(f'"{q}" {json.dumps(v)}' for q, v in plan['keep'].items())
            shape = ', '.join(f'"{q}": {json.dumps(v)}' for q, v in plan['keep'].items())
            prompt = RATE_PROMPT.format(about=plan.get('about', ''), questions=qs, problems=PROBLEMS, keep=keep, shape=shape,
                                        first=group[0], safety=SAFETY)
        else:
            entries = [(sid, t, sounds[sid]['takes'][t], False, bool(sounds[sid].get('loop'))) for sid, t in group]
            entries += [(cid, 'control', c['file'], True, bool(c.get('loop'))) for cid, c in controls.items()]
            rnd.shuffle(entries)
            for i, (sid, take, src, c, loop) in enumerate(entries, 1):
                fn = f'x{i:02d}.wav'
                level(src, os.path.join(bd, 'listen', fn), loop)
                key['files'][f'b{b}/{fn}'] = {'id': sid, 'take': take, 'control': c}
            ans = '\n'.join(f'- "{n}": {m}' for n, m in plan['answers'].items())
            av = plan.get('avoid')
            prompt = CLASSIFY_PROMPT.format(answers=ans, problems=PROBLEMS, first=plan['pass'], safety=SAFETY,
                                            avoid_q=(f', whether anything in it sounds even a little like {av} ("none", "a little" or "yes")' if av else ''),
                                            avoid_shape=(' "like": "none",' if av else ''))
        open(os.path.join(bd, 'prompt.md'), 'w').write(prompt)
    json.dump(key, open(os.path.join(d, 'key.json'), 'w'), indent=1)
    print(f"{len(key['files'])} files ({len(controls)} controls in each batch) in {len(groups)} batches under {d}")


def run_one(bd, base, model, mode, timeout):
    prompt = open(os.path.join(bd, 'prompt.md')).read()
    with open(os.path.join(bd, 'gemini.json'), 'w') as out, open(os.path.join(bd, 'gemini.err'), 'w') as err:
        p = subprocess.Popen(base + ['-p', prompt, '--model', model, '--mode', mode, '--output-format', 'json'], cwd=bd,
                             stdin=subprocess.DEVNULL, stdout=out, stderr=err, start_new_session=True)
        try:
            return bd, p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGTERM)   # its own process group only: this round's listener and nothing else
            try:
                p.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(p.pid, signal.SIGKILL)
                p.wait()
            err.write(f'\nblind_round.py: no answer after {timeout} s; stopped by its own process id {p.pid}\n')
            return bd, 'timed out'


def run(a):
    d = a.dir
    need([d])
    dirs = [d] if os.path.exists(os.path.join(d, 'prompt.md')) else \
        [os.path.join(d, b) for b in sorted(os.listdir(d)) if re.fullmatch(r'b\d+', b) and os.path.exists(os.path.join(d, b, 'prompt.md'))]
    if not dirs:
        sys.exit(f'no prompt.md in {d} or its batches: run takes or sounds first')
    base = a.cmd.split() if a.cmd else [NERDY, 'ai-accounts', 'gemini', '1']
    with cf.ThreadPoolExecutor(len(dirs)) as pool:
        for bd, code in pool.map(lambda x: run_one(x, base, a.model, a.mode, a.timeout), dirs):
            print(bd, 'exit', code, flush=True)


def parse(path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        return None
    try:
        raw = json.load(open(path))
        resp = raw.get('response', raw) if isinstance(raw, dict) else raw
        if isinstance(resp, str):
            m = re.search(r'\{.*\}', resp, re.S)
            resp = json.loads(m.group(0))
        return resp
    except Exception as e:  # noqa: BLE001
        print(f'could not read {path}: {e}', file=sys.stderr)
        return None


def read_takes(dirs):
    parts, answered = [], 0
    for d in dirs:
        top = json.load(open(os.path.join(d, 'key.json')))
        for part in ([os.path.join(d, g) for g in top['groups']] if 'groups' in top else [d]):
            key = top if part == d else json.load(open(os.path.join(part, 'key.json')))
            ans = parse(os.path.join(part, 'gemini.json'))
            if ans is None:
                print(f'{part}: no answer, left out', file=sys.stderr)
            else:
                answered += 1
            parts.append((part, key['sets'], None if ans is None else ans.get('sets', {})))
    if not answered:
        sys.exit('no pass has an answer')
    by_id = {}
    for d, sets, ans in parts:
        for sid, s in sets.items():
            row = by_id.setdefault(s['id'], {'text': s['text'], 'takes': sorted(s['takes'].values()), 'measure': s['measure'], 'votes': {}, 'notes': []})
            if ans is None:
                continue   # a batch with no answer: its lines still count, so a line no pass answered is reported
            a = ans.get(sid) or {}
            tid = s['takes'].get(str(a.get('best') or '').strip().upper())
            if tid:
                row['votes'].setdefault(tid, []).append(a.get('verdict'))
            row['notes'].append({'pass': d, 'set': sid, 'best': tid, 'verdict': a.get('verdict'), 'why': a.get('why'), 'problems': a.get('problems')})
    out, missing, read_aloud = {}, 0, []
    for lid, r in by_id.items():
        v, m = r['votes'], r['measure']
        if not v:
            missing += 1
        best = sorted(r['takes'], key=lambda t: (-len(v.get(t, [])), -v.get(t, []).count('said'), m.get(t, 0), t))[0]
        out[lid] = {'text': r['text'], 'pick': best, 'votes': v, 'verdicts': v.get(best, []), 'notes': r['notes']}
        if v.get(best) and v[best].count('said') < len(v[best]):
            read_aloud.append(lid)
        print(f"{lid:32s} pick {best:6s} votes {json.dumps(v)}")
    dst = os.path.join(os.path.dirname(os.path.normpath(dirs[0])), 'picks.json')
    json.dump(out, open(dst, 'w'), indent=1)
    print(f'{len(out)} lines, {len(dirs)} passes ({answered} of {len(parts)} batches answered) -> {dst}; pick heard "read" at least once: {read_aloud or "none"}'
          + (f'; {missing} with no vote' if missing else ''))
    return 1 if missing else 0


def read_sounds(d):
    key = json.load(open(os.path.join(d, 'key.json')))
    kind = key['kind']
    answers = {b: parse(os.path.join(d, b, 'gemini.json')) for b in sorted({k.split('/')[0] for k in key['files']})}
    verdicts, controls, missing, untrusted, best = {}, [], [], set(), {}
    for k, v in key['files'].items():
        b, fn = k.split('/')
        a = answers.get(b) or {}
        got = (a.get('takes', {}).get(fn[:-4]) or a.get('takes', {}).get(fn)) if kind == 'rate' else a.get('files', {}).get(fn)
        if not got:
            missing.append(k)
            continue
        if kind == 'rate':
            ok = all(got.get(q) == want for q, want in key['keep'].items())
        else:
            ok = got.get('is') == key['pass'] and (not key.get('avoid') or got.get('like') == 'none')
        row = {'batch': b, 'file': fn, 'take': v['take'], 'passes': ok, **got}
        if v['control']:
            controls.append({'id': v['id'], **row})
            if ok:
                untrusted.add(b)
        else:
            verdicts.setdefault(v['id'], []).append(row)
    control_ids = {v['id'] for v in key['files'].values() if v['control']}
    for b, a in answers.items():
        for sid, letter in ((a or {}).get('best') or {}).items():
            if sid in control_ids:
                continue
            hit = key['files'].get(f'{b}/{sid}_{str(letter).strip().upper()}.wav')
            if hit:
                best[sid] = hit['take'] if b not in untrusted else f'{hit["take"]} (untrusted batch)'
            else:
                best.setdefault(sid, None)   # "none", or a letter that isn't there
    for rows in verdicts.values():
        for r in rows:
            r['trusted'] = r['batch'] not in untrusted
    json.dump({'kind': kind, 'verdicts': verdicts, 'best': best, 'controls': controls, 'untrusted': sorted(untrusted),
               'missing': missing}, open(os.path.join(d, 'verdicts.json'), 'w'), indent=1)
    for c in controls:
        print(f"CONTROL {c['id']:18} {c['batch']:4} {'HEARD AS PASSING' if c['passes'] else 'heard as failing (good)'}: {str(c.get('hear', ''))[:60]}")
    for sid, rows in verdicts.items():
        for r in sorted(rows, key=lambda r: str(r['take'])):
            flag = 'PASS' if r['passes'] and r['trusted'] else ('pass?' if r['passes'] else '    ')
            print(f"{flag:5} {sid:20} {str(r['take']):8} {str(r.get('hear', ''))[:50]}{(' | ' + r['problems'][:60]) if r.get('problems') else ''}")
        if kind == 'rate':
            print(f'      {sid:20} best: {best.get(sid)}')
    if untrusted:
        print(f'UNTRUSTED batches (a control was heard as passing): {sorted(untrusted)}')
    if missing:
        print(f'missing answers: {len(missing)} ({missing[:4]}...)')
    return 1 if (untrusted or missing) else 0


def main():
    ap = argparse.ArgumentParser(description='Blind listening rounds by Gemini (see the header of this file)')
    sub = ap.add_subparsers(dest='cmd_', required=True)
    for n in ('takes', 'sounds'):
        p = sub.add_parser(n)
        p.add_argument('plan')
        p.add_argument('dir')
        if n == 'takes':
            p.add_argument('--group', type=int, default=0, help='sets per batch (0: every set in one batch)')
    p = sub.add_parser('run')
    p.add_argument('dir')
    p.add_argument('--model', required=True)
    p.add_argument('--mode', default='accept-edits')
    p.add_argument('--timeout', type=float, default=900)
    p.add_argument('--cmd')
    p = sub.add_parser('read')
    p.add_argument('dirs', nargs='+')
    a = ap.parse_args()
    if a.cmd_ in ('takes', 'sounds'):
        need([a.plan])
        plan = json.load(open(a.plan))
        if a.cmd_ == 'takes':
            prep_takes(plan, a.dir, a.group)
        else:
            prep_sounds(plan, a.dir)
    elif a.cmd_ == 'run':
        run(a)
    else:
        need([os.path.join(x, 'key.json') for x in a.dirs])
        kinds = {json.load(open(os.path.join(x, 'key.json'))).get('kind') for x in a.dirs}
        if kinds == {'takes'}:
            sys.exit(read_takes(a.dirs))
        if len(a.dirs) != 1:
            sys.exit('read one sounds round at a time')
        sys.exit(read_sounds(a.dirs[0]))


if __name__ == '__main__':
    main()
