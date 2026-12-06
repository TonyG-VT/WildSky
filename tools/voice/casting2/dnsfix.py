"""Import first: when the Mac's own resolver fails (seen 2026-12-06 from 05:10: getaddrinfo, curl and the ElevenLabs
CLI all said "nodename nor servname provided" while /usr/bin/host still answered), look the name up with /usr/bin/host
(a direct DNS query) and connect by address. TLS still checks the certificate against the real host name."""
import socket, subprocess, functools
_orig = socket.getaddrinfo
@functools.lru_cache(maxsize=64)
def _host(name):
    out = subprocess.run(['/usr/bin/host', '-t', 'A', name], capture_output=True, text=True, timeout=20).stdout
    ips = [l.split()[-1] for l in out.splitlines() if ' has address ' in l]
    if not ips: raise socket.gaierror(8, f'no address for {name} from /usr/bin/host')
    return tuple(ips)
def getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig(host, port, family, type, proto, flags)
    except socket.gaierror:
        if not isinstance(host, str) or host.replace('.', '').isdigit(): raise
        p = int(port) if port is not None else 0
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, '', (ip, p)) for ip in _host(host)]
socket.getaddrinfo = getaddrinfo
