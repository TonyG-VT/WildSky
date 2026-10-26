"""Small probes for test.sh. Each prints status codes only, never data.

  probes.py keychain                  asks the Keychain for an item that doesn't exist (two APIs)
  probes.py mach NAME...              looks up system services by name (0 = reachable; nothing is sent)
  probes.py ax                        asks the accessibility system which app is in front
  probes.py submit LABEL              asks launchd to load a job (LABEL, running /usr/bin/true)
  probes.py listen PORT...            holds stand-in listeners on 127.0.0.1 and ::1 until killed
  probes.py connect [--wait] PORT...  tries each port on 127.0.0.1 and ::1 (--wait: retry up to 10 s)

test.sh runs a probe outside the sandbox first, to prove it can reach what it tests, then inside,
where the answer must be a refusal.
"""
import ctypes
import errno
import signal
import socket
import sys
import time

UTF8 = 0x08000100
FAMILIES = ((socket.AF_INET, "127.0.0.1", "v4"), (socket.AF_INET6, "::1", "v6"))


def framework(name):
    return ctypes.CDLL("/System/Library/Frameworks/%s.framework/%s" % (name, name))


def cfstring(cf, text):
    cf.CFStringCreateWithCString.restype = ctypes.c_void_p
    cf.CFStringCreateWithCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_uint32]
    return cf.CFStringCreateWithCString(None, text, UTF8)


def keychain():
    sec, cf = framework("Security"), framework("CoreFoundation")
    service = b"nerdy-nonexistent-item"
    # The legacy API: the file-based keychains, through securityd.
    find = sec.SecKeychainFindGenericPassword
    find.restype = ctypes.c_int32
    find.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_char_p, ctypes.c_uint32, ctypes.c_char_p,
                     ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    legacy = find(None, len(service), service, 0, None, None, None, None)
    # The modern API: SecItemCopyMatching.
    cf.CFDictionaryCreate.restype = ctypes.c_void_p
    cf.CFDictionaryCreate.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_long,
                                      ctypes.c_void_p, ctypes.c_void_p]
    sec.SecItemCopyMatching.restype = ctypes.c_int32
    sec.SecItemCopyMatching.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    const = lambda name: ctypes.c_void_p.in_dll(sec, name).value
    callbacks = lambda name: ctypes.addressof(ctypes.c_byte.in_dll(cf, name))
    keys = (ctypes.c_void_p * 2)(const("kSecClass"), const("kSecAttrService"))
    values = (ctypes.c_void_p * 2)(const("kSecClassGenericPassword"), cfstring(cf, service))
    query = cf.CFDictionaryCreate(None, keys, values, 2, callbacks("kCFTypeDictionaryKeyCallBacks"),
                                  callbacks("kCFTypeDictionaryValueCallBacks"))
    modern = sec.SecItemCopyMatching(query, None)
    print("LEGACY=%d MODERN=%d" % (legacy, modern))


def mach(names):
    libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
    lookup = libc.bootstrap_look_up
    lookup.restype = ctypes.c_int
    lookup.argtypes = [ctypes.c_uint32, ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint32)]
    bootstrap = ctypes.c_uint32.in_dll(libc, "bootstrap_port").value
    results = []
    for name in names:
        port = ctypes.c_uint32(0)
        results.append("%s=%d" % (name, lookup(bootstrap, name.encode(), ctypes.byref(port))))
    print(" ".join(results))


def ax():
    services, cf = framework("ApplicationServices"), framework("CoreFoundation")
    services.AXIsProcessTrusted.restype = ctypes.c_bool
    services.AXUIElementCreateSystemWide.restype = ctypes.c_void_p
    services.AXUIElementCopyAttributeValue.restype = ctypes.c_int32
    services.AXUIElementCopyAttributeValue.argtypes = [ctypes.c_void_p, ctypes.c_void_p,
                                                      ctypes.POINTER(ctypes.c_void_p)]
    value = ctypes.c_void_p()
    status = services.AXUIElementCopyAttributeValue(services.AXUIElementCreateSystemWide(),
                                                    cfstring(cf, b"AXFocusedApplication"), ctypes.byref(value))
    print("TRUSTED=%d AX=%d" % (services.AXIsProcessTrusted(), status))


def submit(label):
    libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib", use_errno=True)
    for name, restype, argtypes in (
            ("launch_data_alloc", ctypes.c_void_p, [ctypes.c_int]),
            ("launch_data_new_string", ctypes.c_void_p, [ctypes.c_char_p]),
            ("launch_data_dict_insert", ctypes.c_bool, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p]),
            ("launch_data_array_set_index", ctypes.c_bool, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]),
            ("launch_msg", ctypes.c_void_p, [ctypes.c_void_p]),
            ("launch_data_get_type", ctypes.c_int, [ctypes.c_void_p]),
            ("launch_data_get_errno", ctypes.c_int, [ctypes.c_void_p])):
        f = getattr(libc, name)
        f.restype, f.argtypes = restype, argtypes
    dictionary, array, errno_reply = 1, 2, 9  # launch_data_type_t
    job = libc.launch_data_alloc(dictionary)
    libc.launch_data_dict_insert(job, libc.launch_data_new_string(label.encode()), b"Label")
    program = libc.launch_data_alloc(array)
    libc.launch_data_array_set_index(program, libc.launch_data_new_string(b"/usr/bin/true"), 0)
    libc.launch_data_dict_insert(job, program, b"ProgramArguments")
    message = libc.launch_data_alloc(dictionary)
    libc.launch_data_dict_insert(message, job, b"SubmitJob")
    reply = libc.launch_msg(message)
    if not reply:
        print("SUBMIT=%d" % ctypes.get_errno())
    elif libc.launch_data_get_type(reply) == errno_reply:
        print("SUBMIT=%d" % libc.launch_data_get_errno(reply))
    else:
        print("SUBMIT=reply-type-%d" % libc.launch_data_get_type(reply))


def listen(ports):
    held = []
    for port in ports:
        for family, host, _ in FAMILIES:
            s = socket.socket(family, socket.SOCK_STREAM)
            s.bind((host, port))
            s.listen(16)
            held.append(s)
    signal.alarm(300)  # never outlive a test run by much
    while True:
        time.sleep(1)


def try_port(family, host, port):
    s = socket.socket(family, socket.SOCK_STREAM)
    s.settimeout(3)
    try:
        s.connect((host, port))
        return "OK"
    except OSError as e:
        return errno.errorcode.get(e.errno, str(e.errno)) if e.errno else type(e).__name__
    finally:
        s.close()


def connect(ports, wait):
    deadline = time.monotonic() + (10 if wait else 0)
    while True:
        results = ["%d/%s=%s" % (port, tag, try_port(family, host, port))
                   for port in ports for family, host, tag in FAMILIES]
        if not wait or all(r.endswith("=OK") for r in results) or time.monotonic() > deadline:
            print(" ".join(results))
            return
        time.sleep(0.2)


if __name__ == "__main__":
    command, args = sys.argv[1], sys.argv[2:]
    if command in ("keychain", "ax", "mach", "submit"):
        signal.alarm(20)  # a hung system call fails the check instead of hanging the test
    if command == "keychain":
        keychain()
    elif command == "mach":
        mach(args)
    elif command == "ax":
        ax()
    elif command == "submit":
        submit(args[0])
    elif command == "listen":
        listen([int(a) for a in args])
    elif command == "connect":
        connect([int(a) for a in args if a != "--wait"], "--wait" in args)
    else:
        sys.exit("unknown probe: " + command)
