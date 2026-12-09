"""imgio.py: read and write pictures through ffmpeg (this Mac's Python has no PIL)."""
import subprocess
import numpy as np
FF = '/opt/homebrew/bin/ffmpeg'
def load(p):
    w, h = map(int, subprocess.run(['/opt/homebrew/bin/ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip().split(','))
    raw = subprocess.run([FF, '-v', 'error', '-i', p, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).copy()
def save(p, a):
    a = np.ascontiguousarray(np.clip(a, 0, 255).astype(np.uint8))
    h, w, _ = a.shape
    subprocess.run([FF, '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-i', '-', p], input=a.tobytes(), check=True)
