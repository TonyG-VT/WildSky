"""Physical footprint and CPU time of processes on macOS, with no special permission.

kit/harness/DESIGN.md §7.3 and §12. Runs as `/opt/homebrew/bin/python3 -I footprint.py ...`, standard
library only. It reads the same number Activity Monitor calls Memory (the physical footprint), through
libproc's proc_pid_rusage with RUSAGE_INFO_V4, which works for any process of the same user.

  footprint.py sample PID...              -> {"PID": {"footprint": B, "lifetime_max": B, "cpu_ns": N}, ...}
  footprint.py list --responsible PID     -> [{"pid": P, "name": "...", "path": "..."}]  processes PID is
                                             responsible for
  footprint.py find --name TEXT           -> [{"pid": P, "name": "...", "path": "..."}]  processes whose name
                                             (or the last part of whose path) contains TEXT, ignoring case
  footprint.py watch --every MS (--responsible PID | --path TEXT) [--relist MS]
                                          -> NDJSON lines {"t": epoch_ms, "procs": {"PID": [cpu_ns, footprint,
                                             lifetime_max, "name"]}} every MS, for the processes PID is
                                             responsible for (or whose path contains TEXT), listed again every
                                             --relist MS (default 5000); for m1 safari, which has no driver
                                             binding (DESIGN.md §7.3, §7.8). SIGTERM ends it.
  footprint.py map                        -> [{"pid": P, "responsible": R, "name": "..."}]  every process this
                                             user can see, with the process responsible for it (the pause
                                             runner's tree walk, DESIGN.md §7.10)

A process that has gone, or that this user can't read, gets {"error": errno} in sample and is left out of
list and find. Bytes are bytes; cpu_ns is user plus system CPU time in nanoseconds.
"""

import ctypes
import json
import sys

LIB = ctypes.CDLL("/usr/lib/libSystem.B.dylib", use_errno=True)
RUSAGE_INFO_V4 = 4
PROC_PIDPATHINFO_MAXSIZE = 4096


class RUsageInfoV4(ctypes.Structure):
    _fields_ = [("ri_uuid", ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in (
        "ri_user_time", "ri_system_time", "ri_pkg_idle_wkups", "ri_interrupt_wkups", "ri_pageins",
        "ri_wired_size", "ri_resident_size", "ri_phys_footprint", "ri_proc_start_abstime",
        "ri_proc_exit_abstime", "ri_child_user_time", "ri_child_system_time", "ri_child_pkg_idle_wkups",
        "ri_child_interrupt_wkups", "ri_child_pageins", "ri_child_elapsed_abstime", "ri_diskio_bytesread",
        "ri_diskio_byteswritten", "ri_cpu_time_qos_default", "ri_cpu_time_qos_maintenance",
        "ri_cpu_time_qos_background", "ri_cpu_time_qos_utility", "ri_cpu_time_qos_legacy",
        "ri_cpu_time_qos_user_initiated", "ri_cpu_time_qos_user_interactive", "ri_billed_system_time",
        "ri_serviced_system_time", "ri_logical_writes", "ri_lifetime_max_phys_footprint", "ri_instructions",
        "ri_cycles", "ri_billed_energy", "ri_serviced_energy", "ri_interval_max_phys_footprint",
        "ri_runnable_time")]


class TimebaseInfo(ctypes.Structure):
    _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]


LIB.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
LIB.proc_pid_rusage.restype = ctypes.c_int
LIB.proc_listallpids.argtypes = [ctypes.c_void_p, ctypes.c_int]
LIB.proc_listallpids.restype = ctypes.c_int
LIB.proc_name.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
LIB.proc_name.restype = ctypes.c_int
LIB.proc_pidpath.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
LIB.proc_pidpath.restype = ctypes.c_int
LIB.responsibility_get_pid_responsible_for_pid.argtypes = [ctypes.c_int]
LIB.responsibility_get_pid_responsible_for_pid.restype = ctypes.c_int

_tb = TimebaseInfo()
LIB.mach_timebase_info(ctypes.byref(_tb))
# proc_pid_rusage's CPU times are in mach absolute time units (41.67 ns each on Apple silicon).
TICK_NUMER, TICK_DENOM = _tb.numer or 1, _tb.denom or 1


def sample(pid):
    info = RUsageInfoV4()
    if LIB.proc_pid_rusage(pid, RUSAGE_INFO_V4, ctypes.byref(info)) != 0:
        return {"error": ctypes.get_errno()}
    ticks = info.ri_user_time + info.ri_system_time
    return {
        "footprint": info.ri_phys_footprint,
        "lifetime_max": info.ri_lifetime_max_phys_footprint,
        "cpu_ns": ticks * TICK_NUMER // TICK_DENOM,
    }


def all_pids():
    n = LIB.proc_listallpids(None, 0)
    if n <= 0:
        return []
    cap = n + 256
    buf = (ctypes.c_int * cap)()
    got = LIB.proc_listallpids(buf, ctypes.sizeof(buf))
    return [p for p in buf[:max(got, 0)] if p > 0]


def name_of(pid):
    buf = ctypes.create_string_buffer(256)
    if LIB.proc_name(pid, buf, ctypes.sizeof(buf)) > 0 and buf.value:
        return buf.value.decode("utf-8", "replace")
    path = ctypes.create_string_buffer(PROC_PIDPATHINFO_MAXSIZE)
    if LIB.proc_pidpath(pid, path, ctypes.sizeof(path)) > 0:
        return path.value.decode("utf-8", "replace").rsplit("/", 1)[-1]
    return None


def path_of(pid):
    path = ctypes.create_string_buffer(PROC_PIDPATHINFO_MAXSIZE)
    if LIB.proc_pidpath(pid, path, ctypes.sizeof(path)) > 0:
        return path.value.decode("utf-8", "replace")
    return None


def listing(pids):
    out = []
    for pid in pids:
        name = name_of(pid)
        if name is not None:
            out.append({"pid": pid, "name": name, "path": path_of(pid)})
    return out


def responsible_for(pid):
    mine = []
    for p in all_pids():
        if p == pid:
            continue
        if LIB.responsibility_get_pid_responsible_for_pid(p) == pid:
            mine.append(p)
    return listing(sorted(mine))


def find(text):
    needle = text.lower()
    hits = []
    for p in all_pids():
        name = name_of(p)
        if name is None:
            continue
        path = path_of(p) or ""
        if needle in name.lower() or needle in path.rsplit("/", 1)[-1].lower():
            hits.append(p)
    return listing(sorted(hits))


def responsible_map():
    out = []
    for p in all_pids():
        name = name_of(p)
        if name is None:
            continue
        r = LIB.responsibility_get_pid_responsible_for_pid(p)
        out.append({"pid": p, "responsible": r if r > 0 else None, "name": name})
    return out


def watch(every_ms, relist_ms, responsible=None, path_text=None):
    import signal
    import time
    stop = {"now": False}

    def on_signal(signum, frame):
        stop["now"] = True

    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)

    def listed():
        if responsible is not None:
            return [(p["pid"], p["name"]) for p in responsible_for(responsible)]
        needle = path_text.lower()
        out = []
        for p in all_pids():
            path = path_of(p) or ""
            if needle in path.lower():
                out.append((p, name_of(p) or ""))
        return out

    procs = listed()
    last_list = time.monotonic()
    start = time.monotonic()
    k = 0
    while not stop["now"]:
        if (time.monotonic() - last_list) * 1000 >= relist_ms:
            procs = listed()
            last_list = time.monotonic()
        line = {"t": round(time.time() * 1000, 3), "procs": {}}
        for pid, name in procs:
            s = sample(pid)
            if "error" in s:
                continue
            line["procs"][str(pid)] = [s["cpu_ns"], s["footprint"], s["lifetime_max"], name]
        try:
            print(json.dumps(line), flush=True)
        except BrokenPipeError:
            break
        k += 1
        delay = start + k * every_ms / 1000.0 - time.monotonic()
        if delay > 0:
            time.sleep(delay)
    return 0


def usage():
    sys.stderr.write(__doc__)
    return 2


def main(argv):
    if not argv:
        return usage()
    cmd, rest = argv[0], argv[1:]
    if cmd == "sample":
        try:
            pids = [int(a) for a in rest]
        except ValueError:
            return usage()
        print(json.dumps({str(p): sample(p) for p in pids}))
        return 0
    if cmd == "list" and len(rest) == 2 and rest[0] == "--responsible" and rest[1].isdigit():
        print(json.dumps(responsible_for(int(rest[1]))))
        return 0
    if cmd == "watch":
        every, relist, resp, ptext = 250.0, 5000.0, None, None
        i = 0
        try:
            while i < len(rest):
                if rest[i] == "--every":
                    every = float(rest[i + 1]); i += 2
                elif rest[i] == "--relist":
                    relist = float(rest[i + 1]); i += 2
                elif rest[i] == "--responsible":
                    resp = int(rest[i + 1]); i += 2
                elif rest[i] == "--path":
                    ptext = rest[i + 1]; i += 2
                else:
                    return usage()
        except (ValueError, IndexError):
            return usage()
        if (resp is None) == (ptext is None) or every <= 0:
            return usage()
        return watch(every, relist, resp, ptext)
    if cmd == "map" and not rest:
        print(json.dumps(responsible_map()))
        return 0
    if cmd == "find" and len(rest) == 2 and rest[0] == "--name" and rest[1]:
        print(json.dumps(find(rest[1])))
        return 0
    return usage()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
