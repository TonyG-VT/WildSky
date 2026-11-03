#!/opt/homebrew/bin/python3 -I
"""safeio.py: file input and output across the sandbox boundary (kit/harness/DESIGN.md, section 10.3).

Everything under --root is treated as hostile data. Every path part is opened relative to its parent's
descriptor with O_NOFOLLOW, starting from the root's descriptor. A directory must be a real directory, and
a file a regular file with exactly one link; anything else is refused and named. Nothing here follows a
symbolic link, and nothing read here is ever run.

  safeio.py take          --root CLONE --rel local/m1-check/request.json --to NAME [--max-bytes 65536]
                          renames the request to NAME in the same folder, then prints its bytes on stdout
                          (the request's cap, 64 KiB unless set, is always on)
  safeio.py copy-tree     --root ROOT --rel DIR --dest DIR [--max-files N] [--max-bytes N] [--refuse-top m1-kit]
                          copies the regular files and folders under ROOT/DIR into DEST (a new folder) and
                          prints a JSON list of what it copied and what it refused. Both caps are off unless
                          set, and 0 also turns a cap off: nothing in the build-off sets them, so no size limit
                          applies to any build (DESIGN.md sections 6.4, 10.1 and 10.3)
  safeio.py write-results --root CLONE --rel local/m1-check/results/ID --from DIR
                          writes each regular file of DIR into ROOT/REL, making missing folders; result.json
                          is written last, so its arrival means the rest is in place

Exit codes: 0 done; 2 nothing to take (take only); 3 refused, with {"refused": why, "path": path} on stderr;
1 error. Run it as /opt/homebrew/bin/python3 -I safeio.py ..., with the standard library only.
"""

import argparse
import errno
import hashlib
import json
import os
import secrets
import stat
import sys

MAX_NAME_BYTES = 255
MAX_DEPTH = 32
CHUNK = 1 << 20

DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
READ_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
WRITE_FLAGS = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC


class Refused(Exception):
    def __init__(self, why, path):
        super().__init__(why)
        self.why = why
        self.path = path


class Nothing(Exception):
    pass


def kind_of(mode):
    if stat.S_ISLNK(mode):
        return 'symlink'
    if stat.S_ISDIR(mode):
        return 'folder'
    if stat.S_ISREG(mode):
        return 'file'
    if stat.S_ISFIFO(mode):
        return 'fifo'
    if stat.S_ISSOCK(mode):
        return 'socket'
    if stat.S_ISCHR(mode) or stat.S_ISBLK(mode):
        return 'device'
    return 'special file'


def check_name(name, shown):
    if name in ('', '.', '..'):
        raise Refused('the name . or .. or an empty name', shown)
    if '/' in name or '\0' in name:
        raise Refused('a name with / or a NUL byte', shown)
    if len(os.fsencode(name)) > MAX_NAME_BYTES:
        raise Refused('a name over 255 bytes', shown)


def split_rel(rel):
    if not isinstance(rel, str) or rel == '':
        raise Refused('an empty path', rel)
    if rel.startswith('/'):
        raise Refused('an absolute path', rel)
    parts = rel.split('/')
    if len(parts) > MAX_DEPTH:
        raise Refused('a path deeper than 32 levels', rel)
    for i, part in enumerate(parts):
        check_name(part, '/'.join(parts[:i + 1]))
    return parts


def lkind(dir_fd, name):
    """What the entry name in dir_fd is, without following it; None when it doesn't exist."""
    try:
        return kind_of(os.stat(name, dir_fd=dir_fd, follow_symlinks=False).st_mode)
    except FileNotFoundError:
        return None


def open_root(root):
    # The root is the lead's own path (the clone, or a folder under ~/ai-runs), so it may be reached through
    # links; everything below it is opened part by part.
    try:
        return os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    except OSError as e:
        raise RuntimeError('cannot open the root %s: %s' % (root, e.strerror))


def open_dir_at(dir_fd, name, shown, create=False):
    """Open the real folder name inside dir_fd. Raises FileNotFoundError when it is missing and create is
    False, and Refused when it is a link or not a folder."""
    for attempt in range(2):
        try:
            return os.open(name, DIR_FLAGS, dir_fd=dir_fd)
        except FileNotFoundError:
            if not create or attempt:
                raise
            try:
                os.mkdir(name, 0o755, dir_fd=dir_fd)
            except FileExistsError:
                pass
        except OSError as e:
            if e.errno in (errno.ELOOP, errno.ENOTDIR, errno.EACCES, errno.EPERM, errno.EMLINK):
                kind = lkind(dir_fd, name) or 'something that vanished'
                raise Refused('%s, not a real folder' % kind if kind != 'folder' else
                              'a folder that cannot be opened (%s)' % e.strerror, shown)
            raise
    raise FileNotFoundError(shown)


def walk(root_fd, parts, create=False):
    """Open every part in turn from root_fd. Returns the last folder's descriptor."""
    fd = os.dup(root_fd)
    for i, part in enumerate(parts):
        shown = '/'.join(parts[:i + 1])
        try:
            nfd = open_dir_at(fd, part, shown, create=create)
        finally:
            os.close(fd)
        fd = nfd
    return fd


def same_inode(a, b):
    return a.st_dev == b.st_dev and a.st_ino == b.st_ino


# ----------------------------------------------------------------------------------------------- take

def cmd_take(a):
    parts = split_rel(a.rel)
    check_name(a.to, a.to)
    if a.to == parts[-1]:
        raise Refused('--to is the same name as the request', a.to)
    root = open_root(a.root)
    try:
        try:
            d = walk(root, parts[:-1], create=False)
        except FileNotFoundError:
            raise Nothing()
    finally:
        os.close(root)
    try:
        name = parts[-1]
        if lkind(d, name) is None:
            raise Nothing()
        if lkind(d, a.to) is not None:
            raise Refused('the name it would be taken to already exists', '/'.join(parts[:-1] + [a.to]))
        # Rename first, then open the renamed entry: whatever was swapped in before the rename is what gets
        # checked, and the request can't be taken twice.
        try:
            os.rename(name, a.to, src_dir_fd=d, dst_dir_fd=d)
        except FileNotFoundError:
            raise Nothing()
        try:
            fd = os.open(a.to, READ_FLAGS, dir_fd=d)
        except OSError as e:
            kind = lkind(d, a.to) or 'something that vanished'
            if kind == 'file':
                raise Refused('the request cannot be opened (%s)' % e.strerror, a.rel)
            raise Refused('the request is a %s, not a regular file' % kind, a.rel)
        try:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode):
                raise Refused('the request is a %s, not a regular file' % kind_of(st.st_mode), a.rel)
            if st.st_nlink != 1:
                raise Refused('the request is a hard link (%d links)' % st.st_nlink, a.rel)
            if st.st_size > a.max_bytes:
                raise Refused('the request is over %d bytes' % a.max_bytes, a.rel)
            data = bytearray()
            while len(data) <= a.max_bytes:
                chunk = os.read(fd, min(CHUNK, a.max_bytes + 1 - len(data)))
                if not chunk:
                    break
                data += chunk
            if len(data) > a.max_bytes:
                raise Refused('the request is over %d bytes' % a.max_bytes, a.rel)
        finally:
            os.close(fd)
    finally:
        os.close(d)
    sys.stdout.buffer.write(bytes(data))
    sys.stdout.buffer.flush()


# ------------------------------------------------------------------------------------------ copy-tree

class Copy:
    def __init__(self, a):
        self.a = a
        self.files = []
        self.refused = []
        self.dirs = 0
        self.count = 0
        self.bytes = 0

    def refuse(self, path, why):
        self.refused.append({'path': path, 'why': why})

    def counted(self, path):
        self.count += 1
        if self.a.max_files and self.count > self.a.max_files:
            raise Refused('more than %d files and folders' % self.a.max_files, path)

    def copy_file(self, sfd, dfd, name, rel, lst):
        try:
            f = os.open(name, READ_FLAGS, dir_fd=sfd)
        except OSError:
            self.refuse(rel, '%s (changed while copying)' % (lkind(sfd, name) or 'vanished'))
            return
        try:
            st = os.fstat(f)
            if not stat.S_ISREG(st.st_mode) or not same_inode(st, lst):
                self.refuse(rel, 'changed while copying')
                return
            if st.st_nlink != 1:
                self.refuse(rel, 'a hard link (%d links)' % st.st_nlink)
                return
            self.counted(rel)
            tmp = '.%s.%s.part' % (name[:200], secrets.token_hex(6))
            out = os.open(tmp, WRITE_FLAGS, 0o644, dir_fd=dfd)
            h = hashlib.sha256()
            n = 0
            try:
                while True:
                    chunk = os.read(f, CHUNK)
                    if not chunk:
                        break
                    n += len(chunk)
                    if self.a.max_bytes and self.bytes + n > self.a.max_bytes:
                        raise Refused('more than %d bytes in all' % self.a.max_bytes, rel)
                    h.update(chunk)
                    view = memoryview(chunk)
                    while view:
                        w = os.write(out, view)
                        view = view[w:]
            except BaseException:
                os.close(out)
                os.unlink(tmp, dir_fd=dfd)
                raise
            os.close(out)
            os.rename(tmp, name, src_dir_fd=dfd, dst_dir_fd=dfd)
            self.bytes += n
            self.files.append({'path': rel, 'bytes': n, 'sha256': h.hexdigest()})
        finally:
            os.close(f)

    def copy_dir(self, sfd, dfd, prefix, depth):
        for name in sorted(os.listdir(sfd)):
            rel = prefix + name
            try:
                check_name(name, rel)
            except Refused as r:
                self.refuse(rel, r.why)
                continue
            try:
                lst = os.stat(name, dir_fd=sfd, follow_symlinks=False)
            except FileNotFoundError:
                self.refuse(rel, 'vanished while copying')
                continue
            kind = kind_of(lst.st_mode)
            if kind == 'folder':
                if depth >= MAX_DEPTH:
                    self.refuse(rel, 'deeper than 32 levels')
                    continue
                try:
                    cfd = os.open(name, DIR_FLAGS, dir_fd=sfd)
                except OSError:
                    self.refuse(rel, '%s (changed while copying)' % (lkind(sfd, name) or 'vanished'))
                    continue
                try:
                    if not same_inode(os.fstat(cfd), lst):
                        self.refuse(rel, 'changed while copying')
                        continue
                    self.counted(rel)
                    os.mkdir(name, 0o755, dir_fd=dfd)
                    dcfd = os.open(name, DIR_FLAGS, dir_fd=dfd)
                    try:
                        self.dirs += 1
                        self.copy_dir(cfd, dcfd, rel + '/', depth + 1)
                    finally:
                        os.close(dcfd)
                finally:
                    os.close(cfd)
            elif kind == 'file':
                if lst.st_nlink != 1:
                    self.refuse(rel, 'a hard link (%d links)' % lst.st_nlink)
                    continue
                self.copy_file(sfd, dfd, name, rel, lst)
            else:
                self.refuse(rel, 'a %s' % kind)


def cmd_copy_tree(a):
    parts = split_rel(a.rel)
    root = open_root(a.root)
    try:
        try:
            src = walk(root, parts, create=False)
        except FileNotFoundError:
            raise Refused('no such folder', a.rel)
    finally:
        os.close(root)
    try:
        if a.refuse_top and lkind(src, a.refuse_top) is not None:
            raise Refused('the build has a top-level %s, which is the harness\'s own path' % a.refuse_top,
                          a.rel + '/' + a.refuse_top)
        dest = os.path.abspath(a.dest)
        try:
            os.mkdir(dest, 0o755)  # a new folder; its parent must exist
        except FileExistsError:
            raise RuntimeError('--dest already exists: %s' % dest)
        dst = os.open(dest, DIR_FLAGS)
        try:
            c = Copy(a)
            c.copy_dir(src, dst, '', len(parts))
        finally:
            os.close(dst)
    finally:
        os.close(src)
    json.dump({'format': 'm1-copy-tree/1', 'src': a.rel, 'files': c.files, 'refused': c.refused,
               'dirs': c.dirs, 'bytes': c.bytes}, sys.stdout, separators=(',', ':'))
    sys.stdout.write('\n')


# -------------------------------------------------------------------------------------- write-results

def cmd_write_results(a):
    parts = split_rel(a.rel)
    src = os.open(os.path.abspath(a.from_dir), DIR_FLAGS)
    try:
        names = []
        for name in os.listdir(src):
            check_name(name, name)
            lst = os.stat(name, dir_fd=src, follow_symlinks=False)
            if not stat.S_ISREG(lst.st_mode):
                raise RuntimeError('--from holds a %s: %s' % (kind_of(lst.st_mode), name))
            names.append(name)
        names.sort(key=lambda n: (n == 'result.json', n))  # result.json last
        root = open_root(a.root)
        try:
            d = walk(root, parts, create=True)
        finally:
            os.close(root)
        written = []
        try:
            for name in names:
                shown = a.rel + '/' + name
                if lkind(d, name) == 'folder':
                    raise Refused('a folder is in the way', shown)
                f = os.open(name, READ_FLAGS, dir_fd=src)
                tmp = '.%s.%s.part' % (name[:200], secrets.token_hex(6))
                out = os.open(tmp, WRITE_FLAGS, 0o644, dir_fd=d)
                try:
                    while True:
                        chunk = os.read(f, CHUNK)
                        if not chunk:
                            break
                        view = memoryview(chunk)
                        while view:
                            w = os.write(out, view)
                            view = view[w:]
                    os.fsync(out)
                except BaseException:
                    os.close(out)
                    os.unlink(tmp, dir_fd=d)
                    raise
                finally:
                    os.close(f)
                os.close(out)
                try:
                    # renameat replaces a link that sits at the name, never what it points to
                    os.rename(tmp, name, src_dir_fd=d, dst_dir_fd=d)
                except OSError as e:
                    os.unlink(tmp, dir_fd=d)
                    raise Refused('cannot put the file in place (%s)' % e.strerror, shown)
                written.append(name)
        finally:
            os.close(d)
    finally:
        os.close(src)
    json.dump({'format': 'm1-write-results/1', 'rel': a.rel, 'written': written}, sys.stdout,
              separators=(',', ':'))
    sys.stdout.write('\n')


# ------------------------------------------------------------------------------------------------ main

def whole(text):
    """A whole number, 0 or more (argparse type)."""
    try:
        n = int(text, 10)
    except ValueError:
        raise argparse.ArgumentTypeError('not a whole number: %r' % text)
    if n < 0:
        raise argparse.ArgumentTypeError('must be 0 or more, not %d' % n)
    return n


def positive(text):
    """A whole number, 1 or more (argparse type): take's cap is always on."""
    n = whole(text)
    if n < 1:
        raise argparse.ArgumentTypeError('must be 1 or more, not %d' % n)
    return n


class Parser(argparse.ArgumentParser):
    """Wrong usage exits 1 (an error), never 2, which means "nothing to take"."""

    def error(self, message):
        sys.stderr.write(json.dumps({'error': 'usage: %s' % message}) + '\n')
        sys.exit(1)


def main(argv):
    p = Parser(prog='safeio.py', description=__doc__.split('\n\n')[0])
    sub = p.add_subparsers(dest='cmd', required=True)
    t = sub.add_parser('take')
    t.add_argument('--root', required=True)
    t.add_argument('--rel', required=True)
    t.add_argument('--to', required=True)
    t.add_argument('--max-bytes', type=positive, default=65536)  # the request's own cap, which stays on
    c = sub.add_parser('copy-tree')
    c.add_argument('--root', required=True)
    c.add_argument('--rel', required=True)
    c.add_argument('--dest', required=True)
    c.add_argument('--max-files', type=whole, default=0)  # 0: no cap
    c.add_argument('--max-bytes', type=whole, default=0)  # 0: no cap
    c.add_argument('--refuse-top', default=None)
    w = sub.add_parser('write-results')
    w.add_argument('--root', required=True)
    w.add_argument('--rel', required=True)
    w.add_argument('--from', dest='from_dir', required=True)
    a = p.parse_args(argv)
    try:
        {'take': cmd_take, 'copy-tree': cmd_copy_tree, 'write-results': cmd_write_results}[a.cmd](a)
        return 0
    except Nothing:
        return 2
    except Refused as r:
        sys.stderr.write(json.dumps({'refused': r.why, 'path': r.path}) + '\n')
        return 3
    except (OSError, RuntimeError) as e:
        sys.stderr.write(json.dumps({'error': str(e)}) + '\n')
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
