"""TEST DOUBLE of kit/harness/builder-check/safeio.py copy-tree (DESIGN.md §10.3).

Only the server unit's tests use it, and only while the builder-check unit's real safeio.py doesn't exist
yet; the tests switch to the real one as soon as it is there. Never use it to take in a real build.

copy-tree --root ROOT --rel DIR --dest DIR [--max-files N] [--max-bytes N] [--refuse-top NAME]

Both caps are off unless set, and 0 also turns a cap off, as in the real safeio.py (DESIGN.md §10.3).

Every path part is opened with openat(..., O_NOFOLLOW) from the root's descriptor. Regular files with one
link are copied (O_CREAT|O_EXCL|O_NOFOLLOW on a temporary name, then renameat); links, special files, extra
hard links, bad names and too-deep paths are skipped and named in "refused". A top-level entry named by
--refuse-top, or more files or bytes than allowed, refuses the whole copy: exit 3 with the reason as JSON
on stderr. stdout: {"files": [{"path", "bytes", "sha256"}], "refused": [{"path", "why"}]}.
"""
import argparse
import hashlib
import json
import os
import stat
import sys

MAX_DEPTH = 32
MAX_NAME = 255


class Refused(Exception):
    def __init__(self, reason, path=None):
        super().__init__(reason)
        self.reason = reason
        self.path = path


def bad_name(name):
    return name in ('.', '..') or len(name.encode('utf-8', 'surrogateescape')) > MAX_NAME or '/' in name


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('copy-tree')
    c.add_argument('--root', required=True)
    c.add_argument('--rel', required=True)
    c.add_argument('--dest', required=True)
    c.add_argument('--max-files', type=int, default=0)  # 0: no cap
    c.add_argument('--max-bytes', type=int, default=0)  # 0: no cap
    c.add_argument('--refuse-top', action='append', default=[])
    a = ap.parse_args()

    files, refused = [], []
    counts = {'files': 0, 'bytes': 0}
    try:
        fd = os.open(a.root, os.O_RDONLY | os.O_DIRECTORY)
        for part in a.rel.split('/'):
            if bad_name(part) or part == '':
                raise Refused('bad name in --rel', a.rel)
            try:
                nfd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            except OSError:
                raise Refused('--rel is not a plain folder', a.rel)
            os.close(fd)
            fd = nfd
        top = set(os.listdir(fd))
        for name in a.refuse_top:
            if name in top:
                raise Refused('top-level ' + name, name)
        os.mkdir(a.dest, 0o755)
        dfd = os.open(a.dest, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)

        def walk(sfd, tfd, prefix, depth):
            for name in sorted(os.listdir(sfd)):
                rel = prefix + name
                if bad_name(name):
                    refused.append({'path': rel, 'why': 'name'})
                    continue
                st = os.stat(name, dir_fd=sfd, follow_symlinks=False)
                if stat.S_ISLNK(st.st_mode):
                    refused.append({'path': rel, 'why': 'symlink'})
                elif stat.S_ISDIR(st.st_mode):
                    if depth + 1 > MAX_DEPTH:
                        refused.append({'path': rel, 'why': 'depth'})
                        continue
                    cfd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=sfd)
                    try:
                        cst = os.fstat(cfd)
                        if (cst.st_dev, cst.st_ino) != (st.st_dev, st.st_ino):
                            refused.append({'path': rel, 'why': 'changed'})
                            continue
                        os.mkdir(name, 0o755, dir_fd=tfd)
                        ctfd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=tfd)
                        try:
                            walk(cfd, ctfd, rel + '/', depth + 1)
                        finally:
                            os.close(ctfd)
                    finally:
                        os.close(cfd)
                elif stat.S_ISREG(st.st_mode):
                    if st.st_nlink != 1:
                        refused.append({'path': rel, 'why': 'hard-link'})
                        continue
                    ffd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=sfd)
                    try:
                        fst = os.fstat(ffd)
                        if not stat.S_ISREG(fst.st_mode) or fst.st_nlink != 1 or fst.st_ino != st.st_ino:
                            refused.append({'path': rel, 'why': 'changed'})
                            continue
                        counts['files'] += 1
                        counts['bytes'] += fst.st_size
                        if a.max_files and counts['files'] > a.max_files:
                            raise Refused('more than %d files' % a.max_files)
                        if a.max_bytes and counts['bytes'] > a.max_bytes:
                            raise Refused('more than %d bytes' % a.max_bytes)
                        tmp = '.safeio-tmp-' + name[:200]
                        wfd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644, dir_fd=tfd)
                        h = hashlib.sha256()
                        try:
                            while True:
                                chunk = os.read(ffd, 1 << 20)
                                if not chunk:
                                    break
                                h.update(chunk)
                                view = memoryview(chunk)
                                while view:
                                    n = os.write(wfd, view)
                                    view = view[n:]
                        finally:
                            os.close(wfd)
                        os.rename(tmp, name, src_dir_fd=tfd, dst_dir_fd=tfd)
                        files.append({'path': rel, 'bytes': fst.st_size, 'sha256': h.hexdigest()})
                    finally:
                        os.close(ffd)
                else:
                    refused.append({'path': rel, 'why': 'special'})

        walk(fd, dfd, '', 1)
    except Refused as r:
        sys.stderr.write(json.dumps({'reason': r.reason, 'path': r.path}) + '\n')
        return 3
    except OSError as e:
        sys.stderr.write(json.dumps({'error': str(e)}) + '\n')
        return 1
    sys.stdout.write(json.dumps({'files': files, 'refused': refused}) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
