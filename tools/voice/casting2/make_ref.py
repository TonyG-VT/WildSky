"""Join WAV takes (48 kHz mono 16-bit) with 0.35 s gaps into one reference file for a reference-audio voice design.
  make_ref.py OUT.wav IN.wav [IN.wav ...]      then ffmpeg makes the mp3 next to it."""
import sys, wave, subprocess
out, ins = sys.argv[1], sys.argv[2:]
frames = []; rate = None
for f in ins:
    with wave.open(f) as w:
        assert w.getnchannels() == 1 and w.getsampwidth() == 2, f
        rate = rate or w.getframerate(); assert w.getframerate() == rate, f
        frames.append(w.readframes(w.getnframes()))
gap = b'\x00\x00' * int(rate * 0.35)
with wave.open(out, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(gap.join(frames))
mp3 = out[:-4] + '.mp3'
subprocess.run(['/opt/homebrew/bin/ffmpeg', '-v', 'error', '-y', '-i', out, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '192k', mp3], check=True)
print(out, sum(len(x) for x in frames) / 2 / rate + 0.35 * (len(frames) - 1), 's')
