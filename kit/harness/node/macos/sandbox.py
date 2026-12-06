"""Whether macOS runs a process inside a sandbox, with no special permission.

kit/harness/DESIGN.md §7.1 (Chrome's sandbox). Runs as `/opt/homebrew/bin/python3 -I sandbox.py ...`, standard
library only. It asks the kernel through libSystem's sandbox_check(pid, NULL, 0), which answers 1 for a process
in any sandbox (tools/sandbox/run.sh's, an app's own, Chrome's seatbelt) and 0 for one in none.

  sandbox.py self      -> {"self": 0|1, "parent": 0|1}  this process, which runs in its parent's sandbox (a child
                          inherits it), and its parent (the harness process that started it)
  sandbox.py PID...    -> {"PID": 0|1|-1, ...}  each process; -1 when the kernel gave no answer (a process
                          that has gone, or one this process may not ask about)

The harness reads `self` to decide whether Chrome's own sandbox can start: inside tools/sandbox/run.sh it can't,
and the outer sandbox confines Chrome anyway; everywhere else it stays on. No flag or environment variable
changes the answer.
"""

import ctypes
import json
import os
import sys

LIB = ctypes.CDLL("/usr/lib/libSystem.B.dylib", use_errno=True)
LIB.sandbox_check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
LIB.sandbox_check.restype = ctypes.c_int


def check(pid):
    r = LIB.sandbox_check(int(pid), None, 0)
    return r if r in (0, 1) else -1


def usage():
    sys.stderr.write("usage: sandbox.py self | sandbox.py PID...\n")
    return 2


def main(argv):
    if argv == ["self"]:
        print(json.dumps({"self": check(os.getpid()), "parent": check(os.getppid())}))
        return 0
    if argv and all(a.isdigit() for a in argv):
        print(json.dumps({a: check(int(a)) for a in argv}))
        return 0
    return usage()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
