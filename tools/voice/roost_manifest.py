"""Write the voice builder's manifest (library/rh-voice-builder) for the roost's lines, from the story room's line files.

  python3 -I tools/voice/roost_manifest.py LINES_DIR CAST.json OUT.json

LINES_DIR  the story room's content/lines (roost.lines.json, roost-story.lines.json): every line whose scene is the
           roost, by its id. The numbers a numbered line is said with come from the lesson's LINE_NUMBERS
           (packages/roost-lesson/src/data.ts), copied into NUMBERS below; each number gets its own whole recording
           (contract: "voiced whole, numbers included"), its id `<line id>.n<N>`.
CAST.json  {"rafi": {"voiceId": "...", "label": "..."}, "tassel": {...}, "child": {...}} (the stand-in or picked voices).
The Skywright's numbered lines get three takes each (LINE_KINDS: "two or three takes each so a long count doesn't
loop"): ids `<line id>.n<N>`, `<line id>.n<N>.t2`, `.t3` (builder `take` 1 to 3). Counted numbers are asked for in the
middle of a count (the voices-and-sounds skill, number bank: the two numbers before as previousText, the two after as
nextText, never heard; stability 0.7)."""
import json, os, sys

WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
NUMBERS = {  # line id -> numbers (from the lesson's LINE_NUMBERS by line kind; welcome-back split as the story room does)
    'rafi.dawn.chalk.01': [3], 'rafi.count.01': list(range(1, 11)), 'rafi.thats-how-many.01': list(range(3, 11)),
    'rafi.example.start.01': [3], 'rafi.example.last.01': [4, 5], 'rafi.welcome-back.01': list(range(3, 10)),
    'rafi.welcome-back.02': [10], 'sky.count.01': list(range(1, 12)), 'sky.think.01': list(range(1, 11)),
    'sky.tell.01': list(range(1, 11)),
}
COUNTING = {'rafi.count.01', 'sky.count.01'}   # a number said in the middle of a count
SPEAKER = {'rafi': 'rafi', 'tassel': 'tassel', 'child': 'child'}

def fill(text, n):
    w = WORDS[n]
    return text.replace('{N}', w.capitalize()).replace('{n}', w)

def main(lines_dir, cast_file, out):
    cast = json.load(open(cast_file))
    lines = []
    for fn in ('roost.lines.json', 'roost-story.lines.json'):
        d = json.load(open(os.path.join(lines_dir, fn)))
        lines += [l for l in d['lines'] if l.get('scene', d.get('scene')) == 'roost']
    seen = set(); entries = []; problems = []
    for l in lines:
        lid, sp, text = l['id'], l['speaker'], l['text']
        if lid in seen: problems.append(f'{lid}: twice'); continue
        seen.add(lid)
        if sp not in cast: problems.append(f'{lid}: no voice for speaker {sp}'); continue
        slotted = '{' in text
        if not slotted:
            entries.append({'id': lid, 'text': text, 'speaker': sp, 'clip': f'{sp}/{lid}'}); continue
        nums = NUMBERS.get(lid)
        if not nums: problems.append(f'{lid}: has a number slot but no numbers'); continue
        takes = 3 if sp == 'child' else 1
        for n in nums:
            for t in range(1, takes + 1):
                cid = f'{lid}.n{n}' + ('' if t == 1 else f'.t{t}')
                e = {'id': cid, 'text': fill(text, n), 'speaker': sp, 'clip': f'{sp}/{cid}', 'take': t}
                if lid in COUNTING:
                    before = [WORDS[k].capitalize() for k in range(max(1, n - 2), n)]
                    after = [WORDS[k].capitalize() for k in range(n + 1, min(12, n + 3))]
                    if before: e['previousText'] = ' '.join(f'{w}.' for w in before)
                    if after: e['nextText'] = ' '.join(f'{w}.' for w in after)
                    e['settings'] = {'stability': 0.7, 'similarity_boost': 0.75}
                entries.append(e)
    man = {'version': 1,
           'defaults': {'model': 'eleven_v4', 'outputFormat': 'wav_48000', 'language': 'en'},
           'speakers': {sp: {'voiceId': c['voiceId'], 'settings': {'stability': 0.5, 'similarity_boost': 0.75}} for sp, c in cast.items()},
           'lines': entries}
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    json.dump(man, open(out, 'w'), indent=1)
    chars = sum(len(e['text']) for e in entries)
    print(json.dumps({'lines': len(lines), 'clips': len(entries), 'chars': chars, 'problems': problems}))
    return 1 if problems else 0

if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:4]))
