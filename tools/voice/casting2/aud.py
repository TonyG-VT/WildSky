"""Join a voice's takes into one audition file, 0.5 s apart, evened to -20 LUFS (as voice_round.py join does).
  aud.py OUT.wav TAKE.wav [TAKE.wav ...]"""
import subprocess, sys
FF = '/opt/homebrew/bin/ffmpeg'
out, files = sys.argv[1], sys.argv[2:]
n = len(files)
args = [FF, '-v', 'error', '-y']
for f in files: args += ['-i', f]
fg = ''.join(f'[{i}:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur={0.5 if i < n - 1 else 0}[a{i}];' for i in range(n))
fg += ''.join(f'[a{i}]' for i in range(n)) + f'concat=n={n}:v=0:a=1,loudnorm=I=-20:TP=-1.5:LRA=11[o]'
subprocess.run(args + ['-filter_complex', fg, '-map', '[o]', '-ar', '48000', '-ac', '1', out], check=True)
