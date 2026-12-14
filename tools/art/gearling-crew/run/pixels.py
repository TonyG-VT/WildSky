"""Minimal 8-bit image I/O; filter/geometry computations use numpy/scipy."""
import struct, zlib, subprocess
from pathlib import Path
import numpy as np

def read(path, channels=4):
    path = str(path)
    size=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0:s=x',path],text=True).strip().split('x')
    w,h=map(int,size)
    pixfmt={4:'rgba',3:'rgb24',1:'gray'}[channels]
    data=subprocess.check_output(['ffmpeg','-v','error','-threads','1','-i',path,'-frames:v','1','-pix_fmt',pixfmt,'-f','rawvideo','pipe:1'])
    return np.frombuffer(data,np.uint8).reshape((h,w) if channels==1 else (h,w,channels))
def write(path, data):
    a=np.asarray(data,dtype=np.uint8)
    h,w=a.shape[:2]
    kind=0 if a.ndim==2 else {3:2,4:6}[a.shape[2]]
    def chunk(t,b):
        return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
    stream=zlib.compress(b''.join(b'\0'+a[r].tobytes() for r in range(h)),6)
    Path(path).write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,kind,0,0,0))+chunk(b'IDAT',stream)+chunk(b'IEND',b''))
