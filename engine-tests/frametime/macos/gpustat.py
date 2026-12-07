"""GPU utilisation on macOS through IOKit, with no special permission.

kit/harness/DESIGN.md §7.2 (idle load), §7.5 (the iokit method) and §12. Runs as
`/opt/homebrew/bin/python3 -I gpustat.py --hz 20 --seconds N`, standard library only.

It reads the IOAccelerator service's PerformanceStatistics dictionary, the same numbers Activity
Monitor's GPU history shows, and prints one NDJSON line per sample:

  {"t": epoch_ms, "device": %, "renderer": %, "tiler": %}

t is the wall clock in milliseconds (with fractions), so a page's performance.timeOrigin + now() maps onto
it. A value the driver doesn't report is null. --seconds 0 samples until the process is stopped (SIGTERM
or SIGINT end it cleanly). The first line is {"gpu": "<IOAccelerator class>", "keys": [...]}.
"""

import ctypes
import ctypes.util
import json
import signal
import sys
import time

IOKIT = ctypes.CDLL(ctypes.util.find_library("IOKit"))
CF = ctypes.CDLL(ctypes.util.find_library("CoreFoundation"))

IOKIT.IOServiceMatching.restype = ctypes.c_void_p
IOKIT.IOServiceMatching.argtypes = [ctypes.c_char_p]
IOKIT.IOServiceGetMatchingServices.restype = ctypes.c_int
IOKIT.IOServiceGetMatchingServices.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint32)]
IOKIT.IOIteratorNext.restype = ctypes.c_uint32
IOKIT.IOIteratorNext.argtypes = [ctypes.c_uint32]
IOKIT.IORegistryEntryCreateCFProperty.restype = ctypes.c_void_p
IOKIT.IORegistryEntryCreateCFProperty.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32]
IOKIT.IOObjectGetClass.restype = ctypes.c_int
IOKIT.IOObjectGetClass.argtypes = [ctypes.c_uint32, ctypes.c_char_p]
IOKIT.IOObjectRelease.argtypes = [ctypes.c_uint32]
CF.CFStringCreateWithCString.restype = ctypes.c_void_p
CF.CFStringCreateWithCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_uint32]
CF.CFDictionaryGetValue.restype = ctypes.c_void_p
CF.CFDictionaryGetValue.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
CF.CFNumberGetValue.restype = ctypes.c_bool
CF.CFNumberGetValue.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
CF.CFGetTypeID.restype = ctypes.c_ulong
CF.CFGetTypeID.argtypes = [ctypes.c_void_p]
CF.CFNumberGetTypeID.restype = ctypes.c_ulong
CF.CFRelease.argtypes = [ctypes.c_void_p]

UTF8 = 0x08000100
SINT64 = 4
KEYS = {"device": "Device Utilization %", "renderer": "Renderer Utilization %", "tiler": "Tiler Utilization %"}


def cfstr(s):
    return CF.CFStringCreateWithCString(None, s.encode(), UTF8)


def accelerator():
    it = ctypes.c_uint32()
    if IOKIT.IOServiceGetMatchingServices(0, IOKIT.IOServiceMatching(b"IOAccelerator"), ctypes.byref(it)) != 0:
        return None, None
    svc = IOKIT.IOIteratorNext(it.value)
    if not svc:
        return None, None
    cls = ctypes.create_string_buffer(128)
    IOKIT.IOObjectGetClass(svc, cls)
    return svc, cls.value.decode("utf-8", "replace")


PERF = cfstr("PerformanceStatistics")
CFKEYS = {k: cfstr(v) for k, v in KEYS.items()}


def read(svc):
    d = IOKIT.IORegistryEntryCreateCFProperty(svc, PERF, None, 0)
    out = {k: None for k in KEYS}
    if not d:
        return out
    try:
        for k, key in CFKEYS.items():
            v = CF.CFDictionaryGetValue(d, key)
            if v and CF.CFGetTypeID(v) == CF.CFNumberGetTypeID():
                n = ctypes.c_int64()
                if CF.CFNumberGetValue(v, SINT64, ctypes.byref(n)):
                    out[k] = n.value
    finally:
        CF.CFRelease(d)
    return out


def main(argv):
    hz, seconds = 20.0, 10.0
    try:
        i = 0
        while i < len(argv):
            if argv[i] == "--hz":
                hz = float(argv[i + 1]); i += 2
            elif argv[i] == "--seconds":
                seconds = float(argv[i + 1]); i += 2
            else:
                raise ValueError(argv[i])
        if hz <= 0 or seconds < 0:
            raise ValueError("range")
    except (ValueError, IndexError):
        sys.stderr.write(__doc__)
        return 2
    svc, cls = accelerator()
    if svc is None:
        print(json.dumps({"error": "no IOAccelerator service"}), flush=True)
        return 1
    stop = {"now": False}

    def on_signal(signum, frame):
        stop["now"] = True

    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)
    print(json.dumps({"gpu": cls, "keys": list(KEYS.values())}), flush=True)
    period = 1.0 / hz
    start = time.monotonic()
    k = 0
    while not stop["now"]:
        if seconds and time.monotonic() - start >= seconds:
            break
        line = {"t": round(time.time() * 1000, 3)}
        line.update(read(svc))
        try:
            print(json.dumps(line), flush=True)
        except BrokenPipeError:
            break
        k += 1
        delay = start + k * period - time.monotonic()
        if delay > 0:
            time.sleep(delay)
    IOKIT.IOObjectRelease(svc)
    return 0


if __name__ == "__main__":
    try:
        code = main(sys.argv[1:])
    except BrokenPipeError:
        code = 0
    try:
        sys.stdout.flush()
    except BrokenPipeError:
        pass
    import os
    os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
    sys.exit(code)
