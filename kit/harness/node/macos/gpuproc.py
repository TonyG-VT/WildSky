"""GPU time of processes on macOS through IOKit, with no special permission.

kit/harness/DESIGN.md §7.5 (the gpu-process-time method, review finding GPU-2, 2026-11-05). Runs as
`/opt/homebrew/bin/python3 -I gpuproc.py ...`, standard library only.

The GPU driver keeps, for every process that opened the GPU, one user client (class AGXDeviceUserClient, a child of
the IOAccelerator service) per device connection. Each client's "AppUsage" lists its command queues with
"accumulatedGPUTime": the GPU's own busy time for that queue in nanoseconds, as Activity Monitor's GPU time counts it.
"IOUserClientCreator" names the process ("pid N, name"). Summing a process's clients gives its GPU time so far; the
rise over a frame interval is the GPU time that process's work took in it. These are the numbers `ioreg -r -c
AGXDeviceUserClient -l` prints, read here in about a millisecond instead of tens.

  gpuproc.py sample PID...                 -> {"PID": ns, ...}  (a process with no client gets 0)
  gpuproc.py watch --hz HZ --pid PID ...   -> NDJSON {"t": epoch_ms, "ns": {"PID": ns, ...}} HZ times a second, until
                                             SIGTERM or SIGINT; the first line is {"clients": n, "class": "..."}
  gpuproc.py list                          -> [{"pid": P, "name": "...", "ns": N}]  every process with a client

t is the wall clock in milliseconds (with fractions), so a page's performance.timeOrigin + now() maps onto it.
"""

import ctypes
import ctypes.util
import json
import re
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
IOKIT.IORegistryEntryGetChildIterator.restype = ctypes.c_int
IOKIT.IORegistryEntryGetChildIterator.argtypes = [ctypes.c_uint32, ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint32)]
IOKIT.IORegistryEntryCreateCFProperty.restype = ctypes.c_void_p
IOKIT.IORegistryEntryCreateCFProperty.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32]
IOKIT.IOObjectGetClass.restype = ctypes.c_int
IOKIT.IOObjectGetClass.argtypes = [ctypes.c_uint32, ctypes.c_char_p]
IOKIT.IOObjectRelease.argtypes = [ctypes.c_uint32]
CF.CFStringCreateWithCString.restype = ctypes.c_void_p
CF.CFStringCreateWithCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_uint32]
CF.CFStringGetCString.restype = ctypes.c_bool
CF.CFStringGetCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]
CF.CFDictionaryGetValue.restype = ctypes.c_void_p
CF.CFDictionaryGetValue.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
CF.CFArrayGetCount.restype = ctypes.c_long
CF.CFArrayGetCount.argtypes = [ctypes.c_void_p]
CF.CFArrayGetValueAtIndex.restype = ctypes.c_void_p
CF.CFArrayGetValueAtIndex.argtypes = [ctypes.c_void_p, ctypes.c_long]
CF.CFNumberGetValue.restype = ctypes.c_bool
CF.CFNumberGetValue.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
CF.CFGetTypeID.restype = ctypes.c_ulong
CF.CFGetTypeID.argtypes = [ctypes.c_void_p]
CF.CFNumberGetTypeID.restype = ctypes.c_ulong
CF.CFStringGetTypeID.restype = ctypes.c_ulong
CF.CFArrayGetTypeID.restype = ctypes.c_ulong
CF.CFDictionaryGetTypeID.restype = ctypes.c_ulong
CF.CFRelease.argtypes = [ctypes.c_void_p]

UTF8 = 0x08000100
SINT64 = 4
CLIENT_CLASS = "AGXDeviceUserClient"


def cfstr(s):
    return CF.CFStringCreateWithCString(None, s.encode(), UTF8)


K_APP_USAGE = cfstr("AppUsage")
K_CREATOR = cfstr("IOUserClientCreator")
K_GPU_TIME = cfstr("accumulatedGPUTime")
CREATOR = re.compile(r"^pid (\d+), (.*)$")


def accelerators():
    it = ctypes.c_uint32()
    if IOKIT.IOServiceGetMatchingServices(0, IOKIT.IOServiceMatching(b"IOAccelerator"), ctypes.byref(it)) != 0:
        return []
    out = []
    while True:
        svc = IOKIT.IOIteratorNext(it.value)
        if not svc:
            break
        out.append(svc)
    IOKIT.IOObjectRelease(it.value)
    return out


def class_of(obj):
    buf = ctypes.create_string_buffer(128)
    IOKIT.IOObjectGetClass(obj, buf)
    return buf.value.decode("utf-8", "replace")


def string_of(v):
    if not v or CF.CFGetTypeID(v) != CF.CFStringGetTypeID():
        return None
    buf = ctypes.create_string_buffer(1024)
    return buf.value.decode("utf-8", "replace") if CF.CFStringGetCString(v, buf, 1024, UTF8) else None


def int_of(v):
    if not v or CF.CFGetTypeID(v) != CF.CFNumberGetTypeID():
        return None
    n = ctypes.c_int64()
    return n.value if CF.CFNumberGetValue(v, SINT64, ctypes.byref(n)) else None


def client_reading(client):
    """(pid, name, ns) for one user client, or None when it names no process."""
    creator = IOKIT.IORegistryEntryCreateCFProperty(client, K_CREATOR, None, 0)
    if not creator:
        return None
    try:
        m = CREATOR.match(string_of(creator) or "")
    finally:
        CF.CFRelease(creator)
    if not m:
        return None
    ns = 0
    usage = IOKIT.IORegistryEntryCreateCFProperty(client, K_APP_USAGE, None, 0)
    if usage:
        try:
            if CF.CFGetTypeID(usage) == CF.CFArrayGetTypeID():
                for i in range(CF.CFArrayGetCount(usage)):
                    d = CF.CFArrayGetValueAtIndex(usage, i)
                    if d and CF.CFGetTypeID(d) == CF.CFDictionaryGetTypeID():
                        ns += int_of(CF.CFDictionaryGetValue(d, K_GPU_TIME)) or 0
        finally:
            CF.CFRelease(usage)
    return int(m.group(1)), m.group(2), ns


def readings():
    """Every user client's (pid, name, ns), and how many clients there were."""
    out = []
    clients = 0
    for acc in accelerators():
        it = ctypes.c_uint32()
        if IOKIT.IORegistryEntryGetChildIterator(acc, b"IOService", ctypes.byref(it)) == 0:
            while True:
                child = IOKIT.IOIteratorNext(it.value)
                if not child:
                    break
                try:
                    if class_of(child) == CLIENT_CLASS:
                        clients += 1
                        r = client_reading(child)
                        if r:
                            out.append(r)
                finally:
                    IOKIT.IOObjectRelease(child)
            IOKIT.IOObjectRelease(it.value)
        IOKIT.IOObjectRelease(acc)
    return out, clients


def totals(pids):
    got, _ = readings()
    tot = {str(p): 0 for p in pids}
    for pid, _name, ns in got:
        if str(pid) in tot:
            tot[str(pid)] += ns
    return tot


def usage():
    sys.stderr.write(__doc__)
    return 2


def main(argv):
    if not argv:
        return usage()
    cmd, rest = argv[0], argv[1:]
    if cmd == "sample" and rest and all(a.isdigit() for a in rest):
        print(json.dumps(totals(rest)))
        return 0
    if cmd == "list" and not rest:
        got, _ = readings()
        by = {}
        for pid, name, ns in got:
            e = by.setdefault(pid, {"pid": pid, "name": name, "ns": 0})
            e["ns"] += ns
        print(json.dumps(sorted(by.values(), key=lambda e: e["pid"])))
        return 0
    if cmd == "watch":
        hz, pids = 20.0, []
        try:
            i = 0
            while i < len(rest):
                if rest[i] == "--hz":
                    hz = float(rest[i + 1]); i += 2
                elif rest[i] == "--pid" and rest[i + 1].isdigit():
                    pids.append(rest[i + 1]); i += 2
                else:
                    raise ValueError(rest[i])
            if hz <= 0 or not pids:
                raise ValueError("range")
        except (ValueError, IndexError):
            return usage()
        stop = {"now": False}

        def on_signal(signum, frame):
            stop["now"] = True

        signal.signal(signal.SIGTERM, on_signal)
        signal.signal(signal.SIGINT, on_signal)
        _, clients = readings()
        print(json.dumps({"clients": clients, "class": CLIENT_CLASS}), flush=True)
        period = 1.0 / hz
        start = time.monotonic()
        k = 0
        while not stop["now"]:
            t = round(time.time() * 1000, 3)
            try:
                print(json.dumps({"t": t, "ns": totals(pids)}), flush=True)
            except BrokenPipeError:
                break
            k += 1
            delay = start + k * period - time.monotonic()
            if delay > 0:
                time.sleep(delay)
        return 0
    return usage()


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
