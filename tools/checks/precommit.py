"""Checks run before every commit (.githooks/pre-commit and commit-msg) and push (.githooks/pre-push).

A commit is blocked when a file in it:
- holds something that looks like a key or token (Tripo, OpenRouter, ElevenLabs, GitHub and others), in
  its contents or its name. Packed contents (zstd, gzip or zip, and anything packed inside those) are
  unpacked and checked too, because the Tripo add-on saves its key inside every .blend file saved while a
  key is set, and Blender's Compress option zstd-compresses them. So are the files a .blend holds packed
  in its blocks, such as a library packed with Pack Linked Libraries, which is the library's own bytes,
  compressed if it was saved so. Contents that can't be fully unpacked block, since they can't be checked,
  and so does a zip archive whose index doesn't account for every byte of its members' data, or whose
  members hold more data than the index says, and a .blend whose blocks don't run from its header to its end;
- uses the companion's retired name (the user's words, 2026-10-26, are in docs/decisions.md) as a word (an
  underscore counts as a break between words), in its name or, for a text file, its contents. Only the
  files that record the user's own words and the original brief may contain it, in their contents. Every
  text file is checked, whatever its name; binary files (images, models, sounds) aren't, because their
  bytes spell short words by chance;
- is over 50 MB and not stored with Git LFS (GitHub refuses files over 100 MB);
- is a gitleaks settings file (.gitleaks.toml or .gitleaksignore, in any mix of capitals, as a Mac's disk
  finds them), which could switch gitleaks' checks off.
A file stored with Git LFS is checked through its contents in the local LFS store, because git itself
holds only a small pointer; git-lfs itself says which files are pointers. If a pointer's contents aren't
on this Mac, or don't match it, the commit or push is blocked. When gitleaks is installed, it scans the
same changes with its own rules. When the commit touches the slice contract, the IXL groups or their tool
(docs/slice/, docs/learning/, tools/slice/), it runs tools/slice/contract.mjs on those files as the commit
will hold them (this part needs node and the repo's node_modules). The commit's own message is checked
for keys and the retired name by the commit-msg hook, all of it, since git may keep what's below a
scissors line. A commit is also blocked while the repo has git replace refs or a grafts file (below).

A commit that finishes a merge is also checked for every file version and message in the commits the
merge brings in, so a key that one of them added and a later one deleted can't arrive through a merge.
Git skips the pre-commit hook when it makes a merge commit by itself, and doesn't tell the
pre-merge-commit hook which commits it merges, so that hook stops such a merge and `git commit` finishes
it, with this check.

Before a push it checks every file version that any commit being pushed adds or changes, the folders
they add, those commits' and tags' messages and the names of the refs being pushed, so a key that a
commit added and a later commit deleted is still caught before it leaves this Mac. That covers commits
made with --no-verify, rebased commits and commits made in a helper's clone, where no hooks run. The only
commits it skips are ones reachable from what the destination holds now, as git tells the hook; this
repo's copies of a remote's branches don't count, since a remote's name or address can change. git-lfs
skips less (it can send files from commits the destination holds), so the check also asks git-lfs which
Git LFS files it would upload and checks those too; the retired name in one of those is allowed only if
every name that file has in the history being pushed is allowed. A push of anything but commits (a tag of
a file, say) is blocked, and so is a commit, push or merge while the repo has git replace refs or a grafts
file, which make git show history differently from what it sends.

Problems are reported by file and line, never by printing the secret itself.

Usage:
  precommit.py                  check the staged files (what the next commit will hold)
  precommit.py --message FILE   check a commit message (git gives the commit-msg hook the file holding it)
  precommit.py --all            check every file in HEAD (and the slice files as HEAD holds them)
  precommit.py --push REMOTE URL
                                check what a push sends, from the lines git gives the pre-push hook on stdin
                                (one per ref being pushed) and its arguments, the remote's name and address,
                                which git-lfs needs to list the files it would upload
  precommit.py --test           check that it catches planted mistakes
"""

import contextlib
import gzip
import hashlib
import io
import mmap
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import zipfile
import zlib
from compression import zstd

CLT = "/Library/Developer/CommandLineTools"
SCRIPT = os.path.abspath(__file__)
MERGE_HOOK = ".githooks/pre-merge-commit"
MESSAGE_HOOK = ".githooks/commit-msg"
MAX_BYTES = 50 * 1024 * 1024
PIECE = 16 * 1024 * 1024            # unpacked data is searched this much at a time
OVERLAP = 4096                      # and each search also sees this much of the piece before
LOOKAHEAD = 64                      # and this much of the piece after, so a pattern ending in \b sees real bytes
MAX_LAYERS = 8                      # packing deeper than this isn't unpacked, and blocks
MAX_UNPACKED = 16 * 1024 ** 3       # nor does more unpacked data than this from one file
MAX_MEMBERS = 100_000               # nor more files than this in one file's zip archives
TEXT_SNIFF = 8000                   # git's own test: a NUL byte in a file's first 8000 bytes makes it binary
LFS_CUTOFF = 1024                   # git-lfs takes only blobs smaller than this for pointers
LFS_WORDS = (b"git-lfs", b"hawser", b"git-media")     # and only ones holding one of these
LFS_VERSION = b"version https://git-lfs.github.com/spec/v1\n"
ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
ZSTD_SKIPPABLE = re.compile(rb"[\x50-\x5f]\x2a\x4d\x18")   # a skippable frame: 0x184D2A50 to 5F, little-endian
GZIP_MAGIC = b"\x1f\x8b"
ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06")                  # a zip's first file, or an empty zip
ZIP_METHODS = (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)    # the ways of packing a zip member this check reads
# A .blend file's header: BLENDER, then _ or - (4- or 8-byte pointers), v or V (little- or big-endian) and
# Blender's version in 3 digits; or, since Blender 5.0, the header's length in 2 digits, a pointer size, the
# file format's version in 2 digits, v or V and Blender's version in 4 digits. Blender 5.2 writes
# BLENDER17-01v0502. blend_blocks() reads only the forms Blender's own reader does (_blendfile_header.py).
BLEND_HEADER = re.compile(rb"BLENDER(?:[_-][vV][0-9]{3}|[0-9]{2}[_-][0-9]{2}[vV][0-9]{4})")
HEAD = 17                           # how many first bytes say how data is packed (a .blend header is 12 or 17)
# What `git lfs pre-push --dry-run` prints for each Git LFS file it would upload.
LFS_UPLOAD = re.compile(rb"push ([0-9a-f]{64}) => (.*)")
OBJECT_NAME = re.compile(rb"[0-9a-f]{40}|[0-9a-f]{64}")
ZERO_NAME = re.compile(rb"0{40}|0{64}")
# What git gives the pre-push hook: "<local ref> <local object> <remote ref> <remote object>". Ref names
# can't hold ASCII spaces or control characters, but can hold other Unicode spaces, so only ASCII ones split.
REF_LINE = re.compile(rb"(\S+) ([0-9a-f]{40}|[0-9a-f]{64}) (\S+) ([0-9a-f]{40}|[0-9a-f]{64})")
GITLEAKS_FILES = {b".gitleaks.toml", b".gitleaksignore"}

SECRET_PATTERNS = [
    ("a Tripo key", rb"tsk_[!-~]{20,}"),
    ("an OpenRouter key", rb"sk-or-v1-[0-9a-fA-F]{20,}"),
    ("an Anthropic key", rb"sk-ant-[A-Za-z0-9_\-]{20,}"),
    ("an OpenAI-style key", rb"\bsk-(?:proj-)?[A-Za-z0-9_\-]{32,}"),
    ("an ElevenLabs-style key", rb"\bsk_[0-9a-fA-F]{32,}"),
    ("a GitHub token", rb"\bgh[opsur]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}"),
    ("an AWS key", rb"\bAKIA[0-9A-Z]{16}\b"),
    ("a Google API key", rb"\bAIza[0-9A-Za-z_\-]{35}\b"),
    ("a Slack token", rb"\bxox[abprs]-[A-Za-z0-9\-]{10,}"),
    ("a private key", rb"-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----"),
]
SECRETS = [(label, re.compile(p)) for label, p in SECRET_PATTERNS]

# Built from parts, so this file doesn't contain the name itself. A whole word, where an underscore also
# separates words (as in file names like name_idle.glb), but a digit doesn't, as with \b.
RETIRED = "P" + "ip"
RETIRED_NAME = re.compile(rb"(?<![A-Za-z0-9])(?:" + RETIRED.encode() + rb"|" + RETIRED.upper().encode()
                          + rb")(?![A-Za-z0-9])")
# The original brief and the records of the user's words keep it. \Z, because $ also matches before a final
# line break, and a file's name can end in one.
RETIRED_NAME_OK = re.compile(rb"docs/(?:brief/|background/|decisions\.md\Z|plan\.md\Z)")
SLICE_DIRS = (b"docs/slice/", b"docs/learning/", b"tools/slice/")
SLICE_TOOL = b"tools/slice/contract.mjs"
SLICE_CONTRACT = b"docs/slice/contract.yaml"
SLICE_OUTPUT = b"docs/slice/generated/assets.md"     # one of the generated files, for the self-test


def git_env():
    """The environment for git and gitleaks. GIT_NO_REPLACE_OBJECTS: git replace refs make git show one object
    in place of another, but a push sends the original, so the original is what's checked."""
    for env in (os.environ, dict(os.environ, DEVELOPER_DIR=CLT)):
        if subprocess.run(["git", "--version"], capture_output=True, env=env).returncode == 0:
            return dict(env, GIT_NO_REPLACE_OBJECTS="1")
    sys.exit("precommit: git doesn't run here")


ENV = git_env()


def git(*args, data=None, env=None):
    out = subprocess.run(["git", *args], input=data, capture_output=True, env=env or ENV)
    if out.returncode != 0:
        sys.exit(f"precommit: git {' '.join(map(os.fsdecode, args))} failed: "
                 f"{out.stderr.decode(errors='replace').strip()}")
    return out.stdout


def show(name):
    """A file or ref name for a report. Git names are bytes and may hold anything but NUL, so bytes that
    aren't UTF-8 and control characters such as line breaks are written as \\x.. escapes, and anything that
    looks like a key is left out."""
    for _, pattern in SECRETS:
        name = pattern.sub(b"[key]", name)
    text = name.decode("utf-8", "backslashreplace")
    return re.sub(r"[\x00-\x1f\x7f]", lambda m: f"\\x{ord(m.group()):02x}", text)


def raw_pairs(out, trees=False):
    """(path, blob) pairs from `git diff --raw -z` output, whose records are ":<old mode> <new mode> <old blob>
    <new blob> <status>" NUL "<path>" NUL. The blob is None where only the name needs checking: a submodule
    (what it records isn't a file), a folder (listed with -t, along with its files; trees says to expect
    them) and a file whose contents didn't change, only its mode, since those contents were there before."""
    fields = out.split(b"\0")
    if fields[-1] or len(fields) % 2 == 0:
        sys.exit("precommit: git's list of changed files wasn't in the expected form")
    pairs = []
    for meta, path in zip(fields[0:-1:2], fields[1:-1:2]):
        parts = meta.split(b" ")
        if len(parts) != 5 or not parts[0].startswith(b":") or not OBJECT_NAME.fullmatch(parts[3]):
            sys.exit(f"precommit: git's list of changed files wasn't in the expected form ({show(meta)})")
        if parts[1] == b"040000" and not trees:
            sys.exit(f"precommit: git listed a folder, {show(path)}, among the changed files instead of its files")
        name_only = parts[1] in (b"160000", b"040000") or parts[2] == parts[3]
        pairs.append((path, None if name_only else parts[3]))
    return pairs


def tree_pairs(rev, *paths, names=False):
    """(path, blob) pairs for every file in this commit (under these folders). With names, also (path, None)
    for every folder and submodule, whose names are checked too: an empty folder holds no file to name it."""
    pairs = []
    for entry in git("ls-tree", "-r", *(["-t"] if names else []), "-z", "--full-tree", rev, "--", *paths).split(b"\0"):
        if entry:
            meta, path = entry.split(b"\t", 1)
            _, kind, name = meta.split(b" ")
            if kind == b"blob":
                pairs.append((path, name))
            elif names:
                pairs.append((path, None))
    return pairs


def index_pairs(*paths):
    """(path, blob) pairs for the files staged under these folders."""
    pairs = []
    for entry in git("ls-files", "-s", "-z", "--", *paths).split(b"\0"):
        if entry:
            meta, path = entry.split(b"\t", 1)
            mode, name, stage = meta.split(b" ")
            if mode != b"160000" and stage == b"0":
                pairs.append((path, name))
    return pairs


def object_info(names):
    """[(object, type, size), or None if it doesn't resolve] for these object names (such as
    "<name>^{commit}"), from one `git cat-file --batch-check` run."""
    if not names:
        return []
    lines = git("cat-file", "--batch-check", data=b"".join(n + b"\n" for n in names)).split(b"\n")
    info = []
    for i in range(len(names)):
        parts = lines[i].split(b" ") if i < len(lines) else []
        info.append((parts[0], parts[1], int(parts[2])) if len(parts) == 3 else None)
    return info


def read_objects(names):
    """Yield (name, type, content) for these objects, one at a time, from one `git cat-file --batch` run, so
    only one is held in memory at once. A missing object stops the check: the names come from git's own
    listings, so a missing one means something is wrong."""
    if not names:
        return
    proc = subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            env=ENV)

    def feed():                                     # from its own thread, so neither side waits on the other
        try:
            proc.stdin.write(b"".join(n + b"\n" for n in names))
            proc.stdin.close()
        except OSError:
            pass

    threading.Thread(target=feed, daemon=True).start()
    try:
        for name in names:
            header = proc.stdout.readline().split()
            if len(header) != 3:
                sys.exit(f"precommit: git object {name.decode()} is missing")
            size = int(header[2])
            content = proc.stdout.read(size)
            if len(content) != size or proc.stdout.read(1) != b"\n":
                sys.exit(f"precommit: git stopped partway through object {name.decode()}")
            yield name, header[1], content
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        proc.stdout.close()


def new_commits(tips, exclude, limit=None):
    """The commits reachable from tips but not from exclude (object names)."""
    if not tips:
        return []
    request = b"".join(t + b"\n" for t in tips) + b"".join(b"^" + e + b"\n" for e in exclude)
    return git("rev-list", "--stdin", *([f"--max-count={limit}"] if limit else []), data=request).split()


def line_of(data, offset):
    return sum(data[i:min(i + PIECE, offset)].count(b"\n") for i in range(0, offset, PIECE)) + 1


def packing(head):
    """How data that starts with these bytes is packed: "zstd" (what Blender's Compress option writes; it can
    start with a skippable frame), "gzip", "zip" (also .docx and the like), "blend" (a .blend file, which
    can hold other files packed inside it, such as a packed library), or None."""
    if head[:4] == ZSTD_MAGIC or ZSTD_SKIPPABLE.match(head[:4]):
        return "zstd"
    if head[:2] == GZIP_MAGIC:
        return "gzip"
    if head[:4] in ZIP_MAGIC:
        return "zip"
    if BLEND_HEADER.match(head):
        return "blend"
    return None


def block_packing(head):
    """How the data of a .blend block that starts with these bytes is packed: Blender keeps a packed file,
    such as a packed library (the library's own bytes, compressed if it was saved so), as one block's data.
    Only kinds whose first bytes leave no doubt count, since a big .blend has a great many blocks: zstd
    without a skippable frame first (as Blender writes it), a zip's first file and a .blend. So gzip there,
    as Blender 2.x compressed files, isn't unpacked."""
    if head[:4] == ZSTD_MAGIC:
        return "zstd"
    if head[:4] == ZIP_MAGIC[0]:
        return "zip"
    if BLEND_HEADER.match(head):
        return "blend"
    return None


class Unpackable(Exception):
    """Packed data this check won't unpack in full, so it can't vouch for it."""


class Budget:
    """How much more unpacked data, and how many more zip members, one file may lead to."""

    def __init__(self):
        self.bytes, self.members = MAX_UNPACKED, MAX_MEMBERS

    def spend(self, size=0, members=0):
        self.bytes -= size
        self.members -= members
        if self.bytes < 0:
            raise Unpackable(f"more than {MAX_UNPACKED // 1024 ** 3} GB once unpacked")
        if self.members < 0:
            raise Unpackable(f"more than {MAX_MEMBERS} packed files")


def stream_keys(f, found, budget):
    """Search a stream for key patterns a piece at a time, adding the labels of any found to found, so memory
    use stays the same however much the data expands; returns its first bytes. Each search also sees the
    OVERLAP bytes before its piece, so a key split between two pieces is still found, and starts one byte
    in, except at the very start, so that the cut doesn't look like the start of a word. It counts only
    matches that start in its own piece, and also sees LOOKAHEAD bytes of the next piece, so that the
    piece's end doesn't look like the end of a word either."""
    tail, total = b"", 0
    data = f.read(PIECE + LOOKAHEAD)                # a piece, and what follows it
    head = data[:HEAD]
    while data:
        piece = data[:PIECE]
        budget.spend(len(piece))
        view = tail + data
        start = 0 if total == len(tail) else 1
        for label, pattern in SECRETS:
            if label not in found:
                m = pattern.search(view, start)
                if m and m.start() < len(tail) + len(piece):
                    found.append(label)
        total += len(piece)
        tail = (tail + piece)[-OVERLAP:]
        data = data[PIECE:] + f.read(PIECE)
    return head


@contextlib.contextmanager
def unpacked(source, kind):
    """What source() opens, unpacked from zstd or gzip."""
    with source() as raw, (zstd.ZstdFile(raw) if kind == "zstd" else gzip.GzipFile(fileobj=raw)) as f:
        yield f


@contextlib.contextmanager
def seekable(source, budget):
    """What source() opens, as a file a zip reader can seek in: the stored bytes or Git LFS file itself, or a
    copy of an unpacked layer on disk."""
    with source() as f:
        if isinstance(f, io.BytesIO) or isinstance(getattr(f, "raw", None), io.FileIO):
            yield f
            return
        with tempfile.TemporaryFile() as copy:
            while piece := f.read(PIECE):
                budget.spend(len(piece))
                copy.write(piece)
            copy.seek(0)
            yield copy


def zip_descriptor(f, at, length):
    """(CRC, packed size, size) from the data descriptor of this length at this offset, which follows a zip
    member's data when its local header leaves those out, or None if it isn't one: 12 or 20 bytes (32- or
    64-bit sizes), or 16 or 24 with a signature first."""
    f.seek(at)
    data = f.read(length)
    if len(data) in (16, 24) and data[:4] == b"PK\x07\x08":
        data = data[4:]
    if len(data) == 12:
        return struct.unpack("<LLL", data)
    if len(data) == 20:
        return struct.unpack("<LQQ", data)
    return None


def zip64_sizes(extra):
    """(packed size, size) from the ZIP64 field of a local header's extra fields, or None."""
    at = 0
    while at + 4 <= len(extra):
        tag, length = struct.unpack("<HH", extra[at:at + 4])
        if tag == 1 and length >= 16:
            size, packed = struct.unpack("<QQ", extra[at + 4:at + 20])
            return packed, size
        at += 4 + length
    return None


def zip_members(f, archive):
    """[(member, offset, length)]: where each member's packed data is, once it's checked that the members, one
    after another from the first byte, account for every byte up to the zip's index, that each one's local
    header agrees with the index, and that the index's end record is the file's end. Otherwise data the index
    doesn't list, or that a reader going by the local headers sees differently, would go unchecked."""
    unaccounted = "a zip archive holding data its index doesn't account for"
    if f.seek(0, 2) < 22:
        raise Unpackable(unaccounted)
    f.seek(-22, 2)
    end = f.read(22)
    if end[:4] != b"PK\x05\x06" or end[20:] != b"\0\0":
        raise Unpackable("a zip archive with a comment or data after its end, where data its index doesn't list "
                         "could be")
    members = sorted(archive.infolist(), key=lambda m: m.header_offset)
    spans, at = [], 0
    for i, member in enumerate(members):
        f.seek(member.header_offset)
        header = f.read(30)
        if member.header_offset != at or len(header) != 30 or header[:4] != b"PK\x03\x04":
            raise Unpackable(unaccounted)
        flags, method, crc, packed, size, name_length, extra_length = struct.unpack("<6xHH4xLLLHH", header)
        if (flags | member.flag_bits) & 1:
            raise Unpackable("an encrypted zip member")
        if method != member.compress_type or method not in ZIP_METHODS:
            raise Unpackable(f"a zip member packed in a way this check doesn't read (method {member.compress_type})")
        start = member.header_offset + 30 + name_length + extra_length
        if (packed, size) == (0xFFFFFFFF, 0xFFFFFFFF):
            f.seek(start - extra_length)
            packed, size = zip64_sizes(f.read(extra_length)) or (None, None)
        local = (crc, packed, size)
        if local != (member.CRC, member.compress_size, member.file_size) and not (flags & 8 and local == (0, 0, 0)):
            raise Unpackable("a zip member whose local header doesn't match the zip's index")
        following = members[i + 1].header_offset if i + 1 < len(members) else archive.start_dir
        gap = following - start - member.compress_size      # a data descriptor's room, if the header says so
        if gap and not (flags & 8 and gap in (12, 16, 20, 24) and zip_descriptor(f, start + member.compress_size, gap)
                        == (member.CRC, member.compress_size, member.file_size)):
            raise Unpackable(unaccounted)
        spans.append((member, start, member.compress_size))
        at = following
    if at != archive.start_dir:
        raise Unpackable(unaccounted)
    return spans


class Chunks(io.RawIOBase):
    """A file that reads the byte strings an iterator yields, one after another."""

    def __init__(self, chunks):
        self.chunks, self.left = chunks, memoryview(b"")

    def readable(self):
        return True

    def readinto(self, buffer):
        while not self.left:
            chunk = next(self.chunks, None)
            if chunk is None:
                return 0
            self.left = memoryview(chunk)
        n = min(len(buffer), len(self.left))
        buffer[:n] = self.left[:n]
        self.left = self.left[n:]
        return n


def member_chunks(f, member, start, length):
    """Yield a zip member's data, unpacked from every byte of its span: data that ends before its span does,
    or that doesn't match the size and CRC in the zip's index, raises Unpackable, since a reader that trusts
    the index would show only part of it."""
    inflate = zlib.decompressobj(-15) if member.compress_type == zipfile.ZIP_DEFLATED else None
    at, end, size, crc, pending = start, start + length, 0, 0, b""
    while True:
        if not pending and at < end:
            f.seek(at)
            pending = f.read(min(PIECE, end - at))
            if not pending:
                raise Unpackable("a zip member cut short")
            at += len(pending)
        if inflate:
            out = inflate.decompress(pending, PIECE)
            pending = inflate.unconsumed_tail
        else:
            out, pending = pending, b""
        if out:
            size += len(out)
            crc = zlib.crc32(out, crc)
            yield out
        if inflate and inflate.eof:
            if inflate.unused_data or pending or at < end:
                raise Unpackable("a zip member holding more data after its packed data ends")
            break
        if not out and not pending and at >= end:
            if inflate:
                raise Unpackable("a zip member cut short")
            break
    if size != member.file_size or crc != member.CRC:
        raise Unpackable("a zip member whose data doesn't match the size and CRC in the zip's index")


@contextlib.contextmanager
def member_reader(f, member, start, length):
    """A zip member's data as a file, read with member_chunks."""
    chunks = member_chunks(f, member, start, length)
    try:
        yield io.BufferedReader(Chunks(chunks))
    finally:
        chunks.close()


def blend_blocks(f):
    """Yield (offset, length, first bytes) for the data of each block of a .blend file, the way Blender's own
    reader finds the blocks: each has a header (its code, its data's length and three other fields, in an
    order and sizes the file's header sets), and the last is ENDB. Raises Unpackable unless they follow one
    another from the file's header to its end, since data no block holds would go unchecked."""
    size = f.seek(0, 2)
    f.seek(0)
    header = f.read(HEAD)
    if header[7:8] in (b"_", b"-") and header[8:9] in (b"v", b"V"):
        at, length_field = 12, 1
        block = struct.Struct(("<" if header[8:9] == b"v" else ">") + ("4siIii" if header[7:8] == b"_" else "4siQii"))
    elif header[7:13] == b"17-01v":
        at, length_field, block = 17, 3, struct.Struct("<4siQqq")
    else:
        raise Unpackable(f"a Blender file in a form this check doesn't know ({show(header[:HEAD])})")
    while True:
        f.seek(at)
        raw = f.read(block.size + HEAD)             # a block's header, and the first bytes of its data
        if len(raw) < block.size:
            if size - at == 8 and raw[:4] == b"ENDB":   # older Blender could end a file with a short ENDB
                return
            raise Unpackable("a Blender file cut short")
        fields = block.unpack_from(raw)
        length = fields[length_field]
        at += block.size
        if fields[0] == b"ENDB":
            if at != size:
                raise Unpackable("a Blender file with data after its last block")
            return
        if length < 0 or at + length > size:
            raise Unpackable("a Blender file whose blocks run past its end")
        yield at, length, raw[block.size:block.size + min(length, HEAD)]
        at += length


def stretch(f, start, length):
    """Yield length bytes of f from start, a piece at a time."""
    while length:
        f.seek(start)
        piece = f.read(min(PIECE, length))
        if not piece:
            raise Unpackable("a file cut short")
        yield piece
        start += len(piece)
        length -= len(piece)


def unpacked_keys(source, kind, found, budget, depth=1):
    """Add to found the labels of the key patterns in data that source() opens, packed as kind, and in
    anything packed inside it, layer by layer (Blender writes several zstd frames, then a seek table). A
    .blend's own bytes were searched in the layer that holds it; what's packed in its blocks is unpacked."""
    if depth > MAX_LAYERS:
        raise Unpackable(f"packed more than {MAX_LAYERS} layers deep")
    if kind == "blend":
        with seekable(source, budget) as f:
            for start, length, head in blend_blocks(f):
                inner = block_packing(head)
                if inner:
                    budget.spend(members=1)
                    unpacked_keys(lambda s=start, n=length: io.BufferedReader(Chunks(stretch(f, s, n))), inner,
                                  found, budget, depth + 1)
        return
    if kind != "zip":
        opener = lambda: unpacked(source, kind)
        with opener() as f:
            inner = packing(stream_keys(f, found, budget))
        if inner:
            unpacked_keys(opener, inner, found, budget, depth + 1)
        return
    with seekable(source, budget) as f, zipfile.ZipFile(f) as archive:
        for member, start, length in zip_members(f, archive):
            budget.spend(members=1)
            opener = lambda m=member, s=start, n=length: member_reader(f, m, s, n)
            with opener() as g:
                inner = packing(stream_keys(g, found, budget))
            if inner:
                unpacked_keys(opener, inner, found, budget, depth + 1)


def issues(data, lfs_file=None):
    """[(rule, text)] for a file's contents: bytes, or an mmap of its Git LFS contents, read from lfs_file. The
    rule is "key", for what looks like a key, as stored or once unpacked, or "name", for the retired name in
    a text file (some files may hold it). The text follows the file's name in a report."""
    of = " of its Git LFS contents" if lfs_file else ""
    found = []
    for label, pattern in SECRETS:
        m = pattern.search(data)
        if m:
            found.append(("key", f"line {line_of(data, m.start())}{of} looks like {label}"))
    kind = packing(data[:HEAD])
    if kind:
        source = (lambda: open(lfs_file, "rb")) if lfs_file else (lambda: io.BytesIO(data))
        labels, failure = [], None
        try:
            unpacked_keys(source, kind, labels, Budget())
        except Unpackable as e:
            failure = str(e)
        except Exception as e:                      # damaged, cut short, encrypted, or a kind zip can't read
            failure = f"damaged, or packed in a way this check can't unpack ({type(e).__name__})"
        found += [("key", f"{'its Git LFS contents hold' if lfs_file else 'it holds'} what looks like {label} "
                          "once unpacked") for label in labels]
        if failure:
            found.append(("key", f"{'its Git LFS contents' if lfs_file else 'its contents'} couldn't all be "
                                 f"checked for keys: {failure}"))
    if b"\0" not in data[:TEXT_SNIFF]:
        m = RETIRED_NAME.search(data)
        if m:
            found.append(("name", f"line {line_of(data, m.start())}{of} uses the companion's retired name "
                                  "(the companion is Tassel)"))
    return found


def find_git_lfs():
    for candidate in (shutil.which("git-lfs"), "/opt/homebrew/bin/git-lfs", os.path.expanduser("~/.local/bin/git-lfs")):
        if candidate and os.access(candidate, os.X_OK):
            return candidate
    return None


def lfs_pointer(content):
    """(oid, size) if git-lfs would take this blob for a pointer, else None. git-lfs uploads the file named by
    any pointer it takes, and it's lenient (Unicode spaces around a pointer, CRLF line ends, old version
    names), so git-lfs itself decides, for the small blobs that hold one of its words. Without git-lfs, any
    such blob with an oid line counts. An oid or size this check can't read comes back as "" or None."""
    if len(content) >= LFS_CUTOFF or not any(word in content for word in LFS_WORDS):
        return None
    tool = find_git_lfs()
    if tool:
        verdict = subprocess.run([tool, "pointer", "--check", "--stdin"], input=content, capture_output=True,
                                 env=ENV).returncode
        if verdict == 1:
            return None
        if verdict != 0:
            sys.exit("precommit: git-lfs couldn't say whether a file is a Git LFS pointer "
                     f"(`git lfs pointer --check` exited {verdict})")
    fields = {}
    for line in content.decode("utf-8", "surrogateescape").strip().split("\n"):
        key, _, value = line.rstrip("\r").partition(" ")
        fields.setdefault(key, value)
    if not tool and "oid" not in fields:
        return None
    oid = re.fullmatch(r"sha256:([0-9a-f]{64})", fields.get("oid", ""))
    try:
        size = int(fields["size"])
    except (KeyError, ValueError):
        size = None
    return (oid.group(1) if oid else ""), size


def lfs_store():
    """The folder git-lfs keeps file contents in: <git dir>/lfs/objects, or lfs.storage's objects folder."""
    common = os.path.abspath(git("rev-parse", "--git-common-dir").rstrip(b"\n"))
    storage = subprocess.run(["git", "config", "--get", "lfs.storage"], capture_output=True, env=ENV).stdout
    return os.path.join(common, storage.rstrip(b"\n") or b"lfs", b"objects")


LFS_CHECKED = {}            # oid: what lfs_file_issues found, for the Git LFS files already checked in this run
LFS_NAMES = {}              # oid: the names a Git LFS file was checked under, in the commits checked in this run
LFS_EMPTY = hashlib.sha256(b"").hexdigest()
LFS_MISMATCH = ("key", "stored in Git LFS, but its contents on this Mac don't match its pointer, so they can't be "
                       "checked")


def lfs_file_issues(oid):
    """(length, [(rule, text)]) for the Git LFS file with this oid, checked from this repo's LFS store. If it
    isn't there, or doesn't match its oid, the length is None and that's a problem too: git-lfs would upload
    what can't be checked. Each file is checked once per run, since a push can name one many times."""
    if oid in LFS_CHECKED:
        return LFS_CHECKED[oid]
    if oid == LFS_EMPTY:
        return 0, []                                # git-lfs keeps no file for empty contents
    path = os.path.join(lfs_store(), oid[:2].encode(), oid[2:4].encode(), oid.encode())
    try:
        f = open(path, "rb")
    except OSError:
        result = None, [("key", "stored in Git LFS, but its contents aren't on this Mac, so they can't be checked "
                                "for keys (get them with `git lfs fetch`, then try again)")]
    else:
        with f:
            length = os.fstat(f.fileno()).st_size
            if hashlib.file_digest(f, "sha256").hexdigest() != oid:
                result = None, [LFS_MISMATCH]
            elif not length:
                result = length, []
            else:
                with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
                    result = length, issues(data, path)
    LFS_CHECKED[oid] = result
    return result


def lfs_issues(content, paths):
    """[(rule, text)] for the file a Git LFS pointer names, checked from this repo's LFS store; paths are the
    names it has."""
    pointer = lfs_pointer(content)
    if not pointer:
        return []
    oid, size = pointer
    if not oid or size is None or size < 0:
        return [("key", "a Git LFS pointer whose oid or size isn't in a form this check can read, so its contents "
                        "can't be checked")]
    length, found = lfs_file_issues(oid)
    LFS_NAMES.setdefault(oid, set()).update(paths)
    return [LFS_MISMATCH] if length is not None and length != size else found


def problems_in(paths, content):
    """The problems in a file's contents, reported under each of its names."""
    found = issues(content) + lfs_issues(content, paths)
    return [f"{show(p)}: {text}" for p in paths for rule, text in found
            if rule == "key" or not RETIRED_NAME_OK.match(p)]


def name_problems(name, what):
    """The problems in a file's, folder's or ref's own name: keys, and the retired name, which no name may hold
    (only some files' contents may)."""
    problems = [f"{show(name)}: {what} looks like it holds {label}" for label, pattern in SECRETS
                if pattern.search(name)]
    if RETIRED_NAME.search(name):
        problems.append(f"{show(name)}: {what} uses the companion's retired name (the companion is Tassel)")
    return problems


def check_pairs(pairs):
    """The problems in these (path, blob) pairs; where the blob is None, only the name is checked.
    Each blob is read once, however many names it has, and one over the size limit isn't read at all."""
    problems, names = [], {}
    for path, blob in pairs:
        if blob is not None:
            names.setdefault(blob, {})[path] = None     # a dict keeps the names in order, once each
    for path in dict.fromkeys(path for path, _ in pairs):
        problems += name_problems(path, "its name")
        if path.rsplit(b"/", 1)[-1].lower() in GITLEAKS_FILES:     # a Mac's disk ignores case in names
            problems.append(f"{show(path)}: a gitleaks settings file, which could switch gitleaks' checks off "
                            "(this repo uses gitleaks' own rules)")
    blobs, readable = list(names), []
    for blob, info in zip(blobs, object_info(blobs)):
        if not info or info[1] != b"blob":
            sys.exit(f"precommit: {show(next(iter(names[blob])))} names git object {blob.decode()}, which is "
                     "missing or isn't a file")
        if info[2] > MAX_BYTES:
            problems += [f"{show(p)}: {info[2] // (1024 * 1024)} MB and not in Git LFS (the limit is 50 MB)"
                         for p in names[blob]]
        else:
            readable.append(blob)
    for blob, _, content in read_objects(readable):
        problems += problems_in(names[blob], content)
    return problems


def text_problems(text, what):
    """The problems in a commit's or tag's message: keys, and the retired name."""
    problems = [f"{what} looks like it holds {label}" for label, pattern in SECRETS if pattern.search(text)]
    if RETIRED_NAME.search(text):
        problems.append(f"{what} uses the companion's retired name (the companion is Tassel)")
    return problems


def message_problems(objects, what):
    """The problems in these commits' or tags' own text: keys anywhere in it, and the retired name in the
    message (the lines above it, such as an author's name, aren't the repo's words)."""
    problems = []
    for name, _, content in read_objects(objects):
        problems += [f"{what(name)}: its text looks like it holds {label}"
                     for label, pattern in SECRETS if pattern.search(content)]
        if RETIRED_NAME.search(content.partition(b"\n\n")[2]):
            problems.append(f"{what(name)}: its message uses the companion's retired name (the companion is Tassel)")
    return problems


def rewritten_history():
    """Why git would show this repo's history differently from what it sends, or []: git replace refs (a push
    sends the originals, but git-lfs, which finds the Git LFS files to upload, sees the replacements) or a
    grafts file. This repo uses neither."""
    problems = []
    base = os.environ.get("GIT_REPLACE_REF_BASE", "refs/replace/")
    if git("for-each-ref", "--count=1", base).strip():
        problems.append(f"this repo has git replace refs ({base}), which make git show some objects in place of "
                        "others, so its history couldn't be checked as it will be sent; remove them (git replace -d)")
    if os.path.exists(git("rev-parse", "--git-path", "info/grafts").rstrip(b"\n")):
        problems.append("this repo has a grafts file, which changes what git shows of its history, so it couldn't "
                        "be checked as it will be sent; remove it")
    return problems


def history_problems(tips, exclude):
    """(problems, commits) for the commits reachable from tips but not from exclude: every file version they
    add or change against each parent, so a merge's own changes count, the names of the folders they add or
    change (an empty folder holds no file to name it), and their messages."""
    rewritten = rewritten_history()
    if rewritten:
        return rewritten, []
    commits = new_commits(tips, exclude)
    if not commits:
        return [], []
    changes = git("diff-tree", "--stdin", "--no-commit-id", "-r", "-t", "-m", "--root", "--no-renames", "--no-abbrev",
                  "--ignore-submodules=none", "-z", "--diff-filter=ACMT", data=b"".join(c + b"\n" for c in commits))
    problems = check_pairs(raw_pairs(changes, trees=True)) + message_problems(commits,
                                                                              lambda c: f"commit {c[:12].decode()}")
    return problems, commits


def find_gitleaks():
    for candidate in (shutil.which("gitleaks"), "/opt/homebrew/bin/gitleaks",
                      os.path.expanduser("~/.local/bin/gitleaks")):
        if candidate and os.access(candidate, os.X_OK):
            return candidate
    return None


def run_gitleaks(staged=False, revs=()):
    """Scan the staged changes, or the commits these revision arguments name, with gitleaks and its own rules:
    settings files in the working folder, GITLEAKS_ settings and gitleaks:allow comments can't switch any
    off. gitleaks exits 0 even when git rejects what it asks for, so an error in its output fails too."""
    tool = find_gitleaks()
    if not tool:
        print("precommit: gitleaks isn't installed yet; the built-in key patterns ran instead", file=sys.stderr)
        return []
    present = [name for name in (".gitleaks.toml", ".gitleaksignore") if os.path.lexists(name)]
    if present:
        return [f"{name} is in the working folder, and gitleaks would take settings from it; remove it"
                for name in present]
    env = {k: v for k, v in ENV.items() if not k.startswith("GITLEAKS_")}
    target = ["--pre-commit", "--staged"] if staged else ["--log-opts=" + " ".join(map(os.fsdecode, revs))]
    with tempfile.TemporaryDirectory() as empty:
        out = subprocess.run([tool, "git", "--redact", "--no-banner", "--no-color", "--exit-code", "1",
                              "--ignore-gitleaks-allow", "--gitleaks-ignore-path", empty, *target, "."],
                             capture_output=True, text=True, errors="replace", env=env)
    text = (out.stdout + out.stderr).strip()
    if out.returncode == 1:
        return ["gitleaks found possible secrets:\n" + text]
    if out.returncode != 0 or re.search(r"^\S+ (?:ERR|FTL) ", text, re.M):
        return [f"gitleaks failed: {text[:800]}"]
    return []


def find_node():
    for candidate in (shutil.which("node"), os.path.expanduser("~/.local/share/fnm/aliases/default/bin/node"),
                      "/opt/homebrew/bin/node"):
        if candidate and os.access(candidate, os.X_OK):
            return candidate
    return None


def slice_check(files):
    """Run the slice contract check on these files ({path: bytes}) in a scratch copy of their folders."""
    node = find_node()
    if not node:
        return ["the slice contract check needs node, and it wasn't found (it's installed with fnm)"]
    if not os.path.isdir("node_modules"):
        return ["the slice contract check needs this repo's node_modules, which isn't here: run npm ci once, "
                "then try again"]
    with tempfile.TemporaryDirectory() as tmp:
        root = os.fsencode(tmp)
        for path, content in files.items():
            if path.startswith(b"/") or b".." in path.split(b"/"):
                return [f"{show(path)}: not a name a commit can hold"]
            dest = os.path.join(root, path)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(content)
        os.symlink(os.path.abspath("node_modules"), os.path.join(tmp, "node_modules"))
        out = subprocess.run([node, os.path.join(root, SLICE_TOOL), "check"], capture_output=True, text=True,
                             errors="replace")
    if out.returncode == 0:
        return []
    return ["the slice contract check failed (npm run slice:check runs it on the working tree):\n"
            + (out.stdout + out.stderr).strip()]


def run_slice_check(staged=False, tree=None):
    """When a commit touches the slice files, check them as it will hold them (staged), or as a commit holds
    them (tree). Renames count as a deletion plus an addition, so moving a file out of the slice folders is
    seen."""
    if staged:
        touched = git("diff", "--cached", "--name-only", "--no-renames", "--ignore-submodules=none", "-z").split(b"\0")
        if not any(n.startswith(SLICE_DIRS) for n in touched):
            return []
        pairs = index_pairs(*SLICE_DIRS)
    else:
        pairs = tree_pairs(tree, *SLICE_DIRS)
    if not pairs:
        return []
    if SLICE_TOOL not in (path for path, _ in pairs):
        return [f"the slice files are still here but their check, {SLICE_TOOL.decode()}, is not; restore it, or "
                "remove the slice files too"]
    blobs = list(dict.fromkeys(blob for _, blob in pairs))
    if any(info and info[2] > MAX_BYTES for info in object_info(blobs)):
        return ["a file in the slice folders is over 50 MB, so the slice contract check didn't run"]
    content = {blob: data for blob, _, data in read_objects(blobs)}
    return slice_check({path: content[blob] for path, blob in pairs})


def merge_heads():
    """The commits being merged when this commit finishes a merge (git lists them in MERGE_HEAD), else []."""
    try:
        with open(git("rev-parse", "--git-path", "MERGE_HEAD").rstrip(b"\n"), "rb") as f:
            heads = f.read().split()
    except FileNotFoundError:
        return []
    if not all(OBJECT_NAME.fullmatch(h) for h in heads):
        sys.exit("precommit: MERGE_HEAD isn't in the form git writes")
    return heads


def check_staged():
    """The problems in what the next commit will hold. --ignore-submodules=none, because git's
    diff.ignoreSubmodules setting would otherwise leave submodules, and so their names, out of the list."""
    problems = rewritten_history()
    problems += check_pairs(raw_pairs(git("diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-renames",
                                          "--ignore-submodules=none", "--diff-filter=ACMT")))
    problems += run_gitleaks(staged=True)
    heads = merge_heads()
    if heads:                                       # this commit finishes a merge: check what it brings in
        exclude = [info[0] for info in object_info([b"HEAD^{commit}"]) if info]
        history, commits = history_problems(heads, exclude)
        problems += history
        if commits:
            problems += run_gitleaks(revs=[*heads, b"--not", *exclude])
    return problems + run_slice_check(staged=True)


def check_all():
    return (rewritten_history() + check_pairs(tree_pairs(b"HEAD", names=True)) + run_gitleaks(revs=[b"HEAD"])
            + run_slice_check(tree=b"HEAD"))


def peel(name):
    """(object, type, the tags passed through) for an object name: a tag leads on to what it tags."""
    tags = []
    while True:
        info = object_info([name])[0]
        if not info:
            sys.exit(f"precommit: git object {name.decode()} is missing")
        if info[1] != b"tag":
            return info[0], info[1], tags
        tags.append(info[0])
        m = re.match(rb"object ([0-9a-f]{40}|[0-9a-f]{64})\n", list(read_objects([info[0]]))[0][2])
        if not m:
            sys.exit(f"precommit: tag {info[0].decode()} isn't in the form git writes")
        name = m.group(1)


def held_tags(objects):
    """The tags among these objects, and the tags those tag in turn: whatever holds a tag holds what it tags.
    Objects this repo doesn't have are left out."""
    tags, todo = set(), list(objects)
    while todo:
        info = object_info([todo.pop()])[0]
        if info and info[1] == b"tag" and info[0] not in tags:
            tags.add(info[0])
            m = re.match(rb"object ([0-9a-f]{40}|[0-9a-f]{64})\n", list(read_objects([info[0]]))[0][2])
            if m:
                todo.append(m.group(1))
    return tags


def lfs_names(tips, oids):
    """{oid: {name}}: every name these Git LFS files have in the commits reachable from tips, held or not."""
    changes = git("diff-tree", "--stdin", "--no-commit-id", "-r", "-m", "--root", "--no-renames", "--no-abbrev",
                  "--ignore-submodules=none", "-z", "--diff-filter=ACMT",
                  data=b"".join(c + b"\n" for c in new_commits(tips, [])))
    names, found = {}, {}
    for path, blob in raw_pairs(changes):
        if blob is not None:
            names.setdefault(blob, set()).add(path)
    small = [blob for blob, info in zip(names, object_info(list(names))) if info and info[2] < LFS_CUTOFF]
    for blob, _, content in read_objects(small):
        pointer = lfs_pointer(content)
        if pointer and pointer[0] in oids:
            found.setdefault(pointer[0], set()).update(names[blob])
    return found


def lfs_upload_problems(ref_lines, remote, url, tips):
    """The problems in the Git LFS files git-lfs would upload for this push, by its own account: `git lfs
    pre-push --dry-run`, given what the pre-push hook is given. git-lfs skips less than the rest of this
    check: a branch the push deletes doesn't count for it, so it can send files from commits the destination
    holds. A file the rest of the check read had its keys reported then. The retired name in a file is
    allowed only if every name the file has is allowed, and the rest of the check saw only the names in the
    commits it checked, while git-lfs gives one name, cut at any line break; so for a file git-lfs would
    send holding the name, every name it has in the history being pushed (tips) counts. Its lock checks are
    off: they ask the LFS server, and don't change the list."""
    tool = find_git_lfs()
    if not tool:
        return []                                   # the pre-push hook won't push without git-lfs
    settings = (ENV.get("GIT_CONFIG_PARAMETERS", "") + " 'lfs.locksverify'='false'").strip()
    out = subprocess.run([tool, "pre-push", "--dry-run", remote, url], input=ref_lines, capture_output=True,
                         env=dict(ENV, LC_ALL="C", GIT_CONFIG_PARAMETERS=settings))
    if out.returncode != 0:
        return [f"git-lfs couldn't list the files it would upload (`git lfs pre-push --dry-run` exited "
                f"{out.returncode}): {out.stderr.decode(errors='replace').strip()[:400]}"]
    problems, named = [], {}
    for line in out.stdout.split(b"\n"):
        if not line:
            continue
        m = LFS_UPLOAD.fullmatch(line)
        if not m:
            return [f"git-lfs's list of the files it would upload had a line this check couldn't read: {show(line)}"]
        oid, name = m.group(1).decode(), m.group(2)
        found, seen = lfs_file_issues(oid)[1], LFS_NAMES.get(oid)
        if seen is None:                            # not among the files the rest of the check read
            problems += [f"{show(name)}: {text}" for rule, text in found if rule == "key"]
        if any(rule == "name" for rule, _ in found) and all(RETIRED_NAME_OK.match(p) for p in seen or ()):
            named[oid] = name                       # the name is in it, and wasn't reported yet
    everywhere = lfs_names(tips, set(named)) if named else {}
    for oid, name in named.items():
        wrong = sorted(p for p in everywhere.get(oid, set()) | {name} if not RETIRED_NAME_OK.match(p))
        if wrong:
            problems += [f"{show(wrong[0])}: {text}" for rule, text in lfs_file_issues(oid)[1] if rule == "name"]
    return problems


def check_push(ref_lines, remote, url):
    """The problems in what a push sends. ref_lines is what git gives the pre-push hook on stdin, and remote
    and url its arguments. Only what the destination holds now, by git's account in those lines, is skipped."""
    updates, held = [], set()
    for line in ref_lines.split(b"\n"):
        if not line:
            continue
        m = REF_LINE.fullmatch(line)
        if not m:
            return [f"a line git gave the pre-push hook isn't in the form git uses: {show(line)}"]
        local_ref, local, remote_ref, remote_object = m.groups()
        if not ZERO_NAME.fullmatch(remote_object):
            held.add(remote_object)                 # the destination holds this now
        if not ZERO_NAME.fullmatch(local):          # a ref being deleted sends nothing
            updates.append((local_ref, local, remote_ref))
    problems, tips, known = [], [], held_tags(held)
    for local_ref, local, remote_ref in updates:
        for ref in dict.fromkeys((local_ref, remote_ref)):
            problems += name_problems(ref, "the ref's name")
        target, kind, tags = peel(local)
        problems += message_problems([t for t in tags if t not in known], lambda _, ref=local_ref: f"tag {show(ref)}")
        if kind == b"commit":
            tips.append(target)
        else:
            problems.append(f"{show(local_ref)}: points at a {kind.decode()}, not a commit; this repo pushes only "
                            "commits and tags of commits")
    exclude = [info[0] for info in object_info([h + b"^{commit}" for h in sorted(held)]) if info]
    history, commits = history_problems(tips, exclude)
    problems += history
    if commits:
        problems += run_gitleaks(revs=[*tips, b"--not", *exclude])
        for tip in dict.fromkeys(tips):
            if new_commits([tip], exclude, limit=1):
                problems += run_slice_check(tree=tip)
    return problems + lfs_upload_problems(ref_lines, remote, url, tips)


def slice_self_test():
    """Run the slice part on a scratch repo holding a copy of the slice files. Commits that keep them right
    pass, and so does one that leaves a broken contract unstaged; a broken sum, a deleted check, a generated
    file moved out of the slice folders and a hand-edited generated file are blocked, in the staged files
    and in HEAD."""
    files = {}
    for folder in SLICE_DIRS:
        for root, _, names in os.walk(folder):
            for name in names:
                path = os.path.join(root, name)
                with open(path, "rb") as f:
                    files[path] = f.read()
    if not files:
        return True
    if SLICE_TOOL not in files or SLICE_CONTRACT not in files or SLICE_OUTPUT not in files:
        return False
    broken = files[SLICE_CONTRACT].replace(b"home: 3", b"home: 4", 1)
    if broken == files[SLICE_CONTRACT]:
        return False
    here = os.getcwd()
    quiet = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false"]

    def write(path, content):
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "wb") as f:
            f.write(content)

    def reset():
        git("reset", "-q", "--hard")
        git("clean", "-qfd")

    with tempfile.TemporaryDirectory() as tmp:
        os.chdir(tmp)
        try:
            for path, content in files.items():
                write(path, content)
            write(".gitignore", b"node_modules\n")
            write("README.md", b"scratch\n")
            os.symlink(os.path.join(here, "node_modules"), "node_modules")
            git("init", "-q")
            git("add", "-A")
            git(*quiet, "commit", "-qm", "base")
            results = [not run_slice_check(tree=b"HEAD")]                   # HEAD as it is passes
            write("README.md", b"changed\n")
            git("add", "README.md")
            write(SLICE_CONTRACT, broken)
            results.append(not run_slice_check(staged=True))                # no slice file staged: skipped
            write(b"docs/slice/README.md", files.get(b"docs/slice/README.md", b"") + b"\n")
            git("add", "docs/slice/README.md")
            results.append(not run_slice_check(staged=True))                # reads the index, not the broken copy
            git("add", SLICE_CONTRACT)
            results.append(bool(run_slice_check(staged=True)))              # a broken sum, staged
            reset()
            git("rm", "-q", "--cached", SLICE_TOOL)
            results.append(bool(run_slice_check(staged=True)))              # the check deleted
            reset()
            git("mv", "docs/slice/generated/overview.md", "overview-old.md")
            results.append(bool(run_slice_check(staged=True)))              # a generated file moved away
            reset()
            write(SLICE_OUTPUT, files[SLICE_OUTPUT] + b"\nhand edit\n")
            git("add", SLICE_OUTPUT)
            results.append(bool(run_slice_check(staged=True)))              # a generated file edited by hand
            reset()
            write(SLICE_CONTRACT, broken)
            git("add", SLICE_CONTRACT)
            git(*quiet, "commit", "-qm", "broken")
            results.append(bool(run_slice_check(tree=b"HEAD")))             # a broken sum in HEAD
        finally:
            os.chdir(here)
    return all(results) and not slice_check(files)


FAKE_TOKEN = b"tsk_" + b"FAKEKEYFORTESTING0123456789abcdef"     # in parts, so this file holds no key
FAKE = b"key = " + FAKE_TOKEN + b"\n"
FAKE_AWS = b"AKIA" + b"ABCDEFGHIJKLMNOP"


def blend(*data, header=b"BLENDER17-01v0502", end=True):
    """A .blend file's bytes built by hand: this header, then a DATA block holding each of these, then an ENDB
    block. Block headers are laid out as Blender 5 writes them (17-byte header), or as older Blender did."""
    if header[7:8] in (b"_", b"-"):
        order = ("<" if header[8:9] == b"v" else ">") + ("4siIii" if header[7:8] == b"_" else "4siQii")
        block = lambda code, n: struct.pack(order, code, n, 1, 0, 1)
    else:
        block = lambda code, n: struct.pack("<4siQqq", code, 0, 1, n, 1)
    out = header + b"".join(block(b"DATA", len(d)) + d for d in data)
    return out + block(b"ENDB", 0) if end else out


def compressible_key():
    """A .blend holding a fake key that its packed forms don't hold, because repeats become references."""
    return blend((b"key = " + b"tsk_" + b"0123456789" * 4 + b"\n") * 3)


def zipped(files, method=zipfile.ZIP_DEFLATED):
    """A zip archive's bytes, holding these {name: bytes} files."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", method) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return out.getvalue()


def streamed(files):
    """A zip archive's bytes as zipfile writes them where it can't seek back: with a data descriptor after each
    member's data, and zeros in its local header."""
    class Unseekable(io.RawIOBase):
        def __init__(self):
            self.data = bytearray()

        def writable(self):
            return True

        def write(self, b):
            self.data += b
            return len(b)

        def tell(self):
            raise OSError("can't tell")

    out = Unseekable()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return bytes(out.data)


def deflated(data):
    packer = zlib.compressobj(9, zlib.DEFLATED, -15)
    return packer.compress(data) + packer.flush()


def raw_zip(members, flags=0, unlisted=()):
    """A zip archive's bytes built by hand from (name, method, packed data, CRC, size) members, so its index can
    say what the data doesn't. Members named in unlisted are left out of the index."""
    out, index, count = b"", b"", 0
    for name, method, packed, crc, size in members:
        fields = struct.pack("<HHHHHLLLHH", 20, flags, method, 0, 0, crc, len(packed), size, len(name), 0)
        if name not in unlisted:
            index += b"PK\x01\x02" + struct.pack("<H", 20) + fields + struct.pack("<HHHLL", 0, 0, 0, 0, len(out)) + name
            count += 1
        out += b"PK\x03\x04" + fields + name + packed
    return out + index + struct.pack("<4s4H2LH", b"PK\x05\x06", 0, 0, count, count, len(index), len(out), 0)


def unit_self_test():
    """Checks of single files' contents and names. Returns the names of the cases that failed."""
    global PIECE, LOOKAHEAD, MAX_UNPACKED
    failed = []

    def expect(name, ok):
        if not ok:
            failed.append(name)

    def says(problems, words):
        return any(words in p for p in problems)

    def raw_key(data):
        return any(pattern.search(data) for _, pattern in SECRETS)

    def unpacked_key(name, packed):
        expect(name, not raw_key(packed) and says(problems_in([b"art/scene.blend"], packed), "a Tripo key once unpacked"))

    def unchecked(name, packed, words="couldn't all be checked for keys"):
        expect(name, says(problems_in([b"art/scene.blend"], packed), words))

    expect("a key in a text file", says(problems_in([b"planted.txt"], FAKE), "line 1 looks like a Tripo key"))
    keyed = compressible_key()
    unpacked_key("a key in zstd data that doesn't show as stored", zstd.compress(keyed))
    unpacked_key("a key in gzip data", gzip.compress(keyed))
    seek_table = (0x184D2A5E).to_bytes(4, "little") + (8).to_bytes(4, "little") + b"seektabl"
    scene = blend(b"clean " * 50, keyed[17 + 32:-32])           # a second block, holding what keyed's holds
    cut = scene.index(b"key = ")
    unpacked_key("a key in the second of Blender's zstd frames",
                 zstd.compress(scene[:cut]) + zstd.compress(scene[cut:]) + seek_table)
    unpacked_key("a key in zstd data that starts with a skippable frame",
                 (0x184D2A50).to_bytes(4, "little") + (0).to_bytes(4, "little") + zstd.compress(keyed))
    unpacked_key("a key in zstd data inside gzip", gzip.compress(zstd.compress(keyed)))
    unpacked_key("a key in gzip data inside zstd", zstd.compress(gzip.compress(keyed)))
    unpacked_key("a key in a zip archive", zipped({"doc/notes.xml": keyed}))
    unpacked_key("a key in zstd data stored in a zip", zipped({"scene.blend": zstd.compress(keyed)}, zipfile.ZIP_STORED))
    unpacked_key("a key in a zip inside gzip", gzip.compress(zipped({"notes.xml": keyed}, zipfile.ZIP_STORED)))
    deep = keyed
    for _ in range(MAX_LAYERS + 1):
        deep = gzip.compress(deep)
    unchecked("packing deeper than the limit", deep, "layers deep")
    unchecked("damaged zstd data", ZSTD_MAGIC + b"\0" * 20)
    unchecked("zstd data cut short", zstd.compress(keyed)[:-4])
    unchecked("a damaged zip", b"PK\x03\x04" + b"\0" * 40)
    notes = b"clean notes\n"

    def member(name, data):
        return name, zipfile.ZIP_DEFLATED, deflated(data), zlib.crc32(data), len(data)

    def zip_says(name, archive, words):
        expect(name, not raw_key(archive) and says(problems_in([b"art/pack.zip"], archive), words))
    zip_says("a zip member its index leaves out, at the start", raw_zip(
        [member(b"scene.blend", keyed), member(b"notes.txt", notes)], unlisted=[b"scene.blend"]), "doesn't account for")
    zip_says("a zip member its index leaves out, before the index", raw_zip(
        [member(b"notes.txt", notes), member(b"scene.blend", keyed)], unlisted=[b"scene.blend"]), "doesn't account for")
    zip_says("a zip member whose index gives only part of its data", raw_zip(
        [(b"scene.blend", zipfile.ZIP_DEFLATED, deflated(notes * 20 + keyed), zlib.crc32(notes * 20), len(notes) * 20)]),
        "doesn't match the size and CRC")
    zip_says("a zip member holding a second packed stream", raw_zip(
        [(b"scene.blend", zipfile.ZIP_DEFLATED, deflated(notes) + deflated(keyed), zlib.crc32(notes), len(notes))]),
        "more data after")
    shifted = bytearray(raw_zip([member(b"notes.txt", notes)]))
    struct.pack_into("<L", shifted, 18, len(deflated(notes)) - 1)     # the packed size in the local header
    zip_says("a zip member whose local header doesn't match the index", bytes(shifted), "local header")
    zip_says("an encrypted zip member", raw_zip([member(b"notes.txt", notes)], flags=1), "encrypted")
    zip_says("a zip member packed in another way",
             raw_zip([(b"notes.txt", 12, b"BZh9" + notes, zlib.crc32(notes), len(notes))]), "method 12")
    comment = zstd.compress(keyed)
    zip_says("a zip comment", raw_zip([member(b"notes.txt", notes)])[:-2] + struct.pack("<H", len(comment)) + comment,
             "a comment")
    described = streamed({"notes.txt": notes, "more.txt": notes * 3})
    expect("a clean zip written with data descriptors",
           struct.unpack("<H", described[6:8])[0] & 8 and not problems_in([b"art/pack.zip"], described))
    expect("a clean zip built by hand", not problems_in([b"art/pack.zip"], raw_zip(
        [member(b"notes.txt", notes), (b"raw.txt", zipfile.ZIP_STORED, notes, zlib.crc32(notes), len(notes))])))
    saved = MAX_UNPACKED
    MAX_UNPACKED = 100
    try:
        unchecked("more unpacked data than the limit", gzip.compress(b"x" * 1000), "GB once unpacked")
    finally:
        MAX_UNPACKED = saved
    expect("a clean zstd file", not problems_in([b"art/scene.blend"], zstd.compress(blend(b"clean " * 50))))
    # Blender keeps a packed library as one block's data: the library file's own bytes, compressed if it was
    # saved so. keyed is a .blend holding a key; zstd.compress(keyed), such a library saved compressed.
    library = zstd.compress(keyed)
    unpacked_key("a key in a compressed library packed in a .blend", blend(b"mesh " * 9, library, b"more"))
    unpacked_key("a key in a compressed library packed in a compressed .blend", zstd.compress(blend(b"mesh", library)))
    unpacked_key("a key in a compressed library packed in an older .blend", blend(b"mesh", library, header=b"BLENDER-v405"))
    unpacked_key("a key in a compressed library packed in a big-endian .blend with 4-byte pointers",
                 blend(b"mesh", library, header=b"BLENDER_V279"))
    unpacked_key("a key in a library packed in a library packed in a .blend", blend(b"mesh", blend(b"inner", library)))
    unpacked_key("a key in a zip packed in a .blend", blend(b"mesh", zipped({"notes.xml": keyed})))
    expect("a clean .blend with a compressed library packed in it",
           not problems_in([b"art/scene.blend"], blend(b"mesh", zstd.compress(blend(b"clean " * 9)))))
    expect("an older .blend that ends with a short ENDB block", not problems_in(
        [b"art/scene.blend"], blend(b"mesh", header=b"BLENDER-v249", end=False) + b"ENDB" + b"\0" * 4))
    unchecked("a .blend whose blocks run past its end", blend(b"mesh", library)[:-40], "run past its end")
    unchecked("a .blend with data after its last block", blend(b"mesh") + library, "data after its last block")
    unchecked("a .blend in a form this check doesn't know", blend(b"mesh", library, header=b"BLENDER17-02v0600"),
              "a form this check doesn't know")
    unchecked("a .blend cut short", blend(b"mesh")[:-4], "cut short")
    saved, saved_lookahead, PIECE = PIECE, LOOKAHEAD, 7
    try:
        def found(data):
            labels = []
            stream_keys(io.BytesIO(data), labels, Budget())
            return labels
        # cut: where a search starts with "AKIA" and the byte before it is out of sight
        cut = -(-(2 * OVERLAP + 1) // PIECE) * PIECE - OVERLAP
        after = b" " + b"z" * (OVERLAP + PIECE)
        expect("a key split between pieces", found(b"ab " + FAKE_AWS + b" end") == ["an AWS key"])
        expect("no key made up where a search starts", not found(b"y" * (cut - 1) + b"x" + FAKE_AWS + after))
        expect("a key far into the data", found(b"y" * (cut - 1) + b" " + FAKE_AWS + after) == ["an AWS key"])
        # the AWS-shaped text ends exactly where a piece ends
        ends = b"y" * (PIECE * 700 - len(FAKE_AWS) - 1) + b" " + FAKE_AWS
        expect("no key made up where a piece ends", not found(ends + b"x" + b" " * 40))
        expect("a key that ends where a piece ends", found(ends + b" " + b"z" * 40) == ["an AWS key"])
        expect("a key that starts where a piece starts",
               found(b" " * (PIECE * 3) + FAKE_AWS + b" end") == ["an AWS key"])
        expect("a key in a zip member unpacked in small pieces",
               says(problems_in([b"art/pack.zip"], zipped({"notes.xml": keyed * 3})), "once unpacked"))
        # with too little lookahead to finish the key, the next search must still see where it starts
        LOOKAHEAD = 1
        expect("a key split between pieces, past the lookahead", found(b"ab " + FAKE_AWS + b" end") == ["an AWS key"])
    finally:
        PIECE, LOOKAHEAD = saved, saved_lookahead
    ret = b"Hello " + RETIRED.encode() + b"\n"
    for path in (b"game/dialogue.json", b"game/dialogue", b"game/notes.rst", b"docs/decisions.md\n"):
        expect(f"the retired name in {show(path)}", says(problems_in([path], ret), "retired name"))
    expect("the retired name where it's allowed", not problems_in([b"docs/decisions.md", b"docs/brief/x.md"], ret))
    expect("the retired name before an underscore, in a text file",
           says(problems_in([b"game/cast.json"], b'{"speaker": "' + RETIRED.encode() + b'_npc"}\n'), "retired name"))
    expect("words that hold the retired name's letters", not problems_in(
        [b"game/notes.md"], RETIRED.encode() + b"eline_v2, " + RETIRED.upper().encode() + b"ELINE_STAGE and "
        + RETIRED.lower().encode() + b"_install\n"))
    expect("binary files aren't read for the name", not problems_in([b"art/x.png"], b"\x89PNG\r\n\x1a\n\0 " + ret))
    expect("a clean file", not problems_in([b"ok.md"], b"Tassel waves\n"))
    named = name_problems(b"keys/" + FAKE_TOKEN + b"/a.txt", "its name")
    expect("a key in a file's name, left out of the report",
           says(named, "its name looks like it holds a Tripo key") and not says(named, "FAKEKEY"))
    expect("the retired name in a file's name", says(name_problems(b"game/" + RETIRED.encode() + b".png", "its name"),
                                                    "retired name"))
    expect("the retired name in the name of a file whose contents may hold it",
           says(name_problems(b"docs/brief/" + RETIRED.encode() + b".md", "its name"), "retired name"))
    for name in (b"art/" + RETIRED.encode() + b"_idle.glb", b"audio/" + RETIRED.upper().encode() + b"_greeting.wav",
                 b"refs/heads/" + RETIRED.encode() + b"_voice", b"art/hero_" + RETIRED.encode() + b"/a.png"):
        expect(f"the retired name next to an underscore in {show(name)}",
               says(name_problems(name, "its name"), "retired name"))
    expect("a gitleaks settings file's name in capitals", all(says(check_pairs([(name, None)]), "a gitleaks settings")
                                                              for name in (b".GITLEAKS.TOML", b"sub/.Gitleaksignore")))
    oid = "ab" * 32
    pointer = LFS_VERSION + f"oid sha256:{oid}\nsize 12\n".encode()
    expect("an LFS pointer", lfs_pointer(pointer) == (oid, 12))
    expect("an old-style LFS pointer",
           lfs_pointer(pointer.replace(b"git-lfs.github.com", b"hawser.github.com")) == (oid, 12))
    expect("an LFS pointer after a Unicode space", lfs_pointer(" ".encode() + pointer) == (oid, 12))
    expect("an LFS pointer with CRLF line ends", lfs_pointer(pointer.replace(b"\n", b"\r\n")) == (oid, 12))
    expect("a pointer-like file without git-lfs's words isn't one",
           lfs_pointer(pointer.replace(b"https://git-lfs.github.com/spec/v1", b"ordinary-text-format-v1")) is None)
    expect("a file of git-lfs's size limit isn't a pointer", lfs_pointer(pointer.ljust(LFS_CUTOFF, b" ")) is None)
    if find_git_lfs():
        expect("a pointer git-lfs refuses isn't one", lfs_pointer(pointer.replace(oid.encode(), oid.upper().encode()))
               is None)
    with tempfile.TemporaryDirectory() as tmp:
        message = os.path.join(tmp, "COMMIT_EDITMSG")

        def message_says(text, words=None):
            with open(message, "wb") as f:
                f.write(text)
            problems = message_file_problems(message)
            return says(problems, words) if words else not problems
        expect("a key in a commit message", message_says(b"Add notes\n\n" + FAKE, "looks like it holds a Tripo key"))
        expect("the retired name in a commit message", message_says(b"Add " + RETIRED.encode() + b"\n", "retired name"))
        expect("a key below a scissors line in a commit message",
               message_says(b"Remove a key\n# " + b"-" * 24 + b" >8 " + b"-" * 24 + b"\n-" + FAKE,
                            "looks like it holds a Tripo key"))
        here = os.getcwd()
        os.chdir(tmp)
        try:
            expect("the slice check where node_modules is missing",
                   says(slice_check({SLICE_TOOL: b""}), "run npm ci once"))
        finally:
            os.chdir(here)
    return failed


BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
# Run by Blender in the background, without add-ons: for a library with a key (as the Tripo add-on saves it)
# and one without, save it compressed, link its cube into a new file, pack the library with Pack Linked
# Libraries (which needs the path to it relative), and save that as is and compressed.
BLENDER_SCRIPT = """
import bpy, sys
out, token = sys.argv[-2], sys.argv[-1]
for name, value in (("keyed", token), ("clean", "none")):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_cube_add()
    bpy.context.scene["api_key"] = value
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/{name}-library.blend", compress=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(f"{out}/{name}-library.blend", link=True) as (_, linked):
        linked.objects = ["Cube"]
    bpy.context.scene.collection.objects.link(linked.objects[0])
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/{name}.blend")
    bpy.ops.file.make_paths_relative()
    bpy.ops.file.pack_libraries()
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/{name}.blend", compress=False)
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/{name}-compressed.blend", compress=True)
"""


def blender_self_test():
    """Checks of .blend files Blender itself makes, where a compressed library is packed. Returns the names of
    the cases that failed; without Blender, none run."""
    if not os.access(BLENDER, os.X_OK):
        print("precommit: Blender isn't installed, so the checks of files Blender makes didn't run", file=sys.stderr)
        return []
    with tempfile.TemporaryDirectory() as tmp:
        made = subprocess.run([BLENDER, "-b", "--factory-startup", "--python-expr", BLENDER_SCRIPT, "--", tmp,
                               FAKE_TOKEN.decode()], capture_output=True)
        failed = [] if made.returncode == 0 else ["Blender: making the files"]
        for name in ("keyed.blend", "keyed-compressed.blend", "clean.blend", "clean-compressed.blend"):
            try:
                with open(os.path.join(tmp, name), "rb") as f:
                    data = f.read()
            except OSError:
                failed.append(f"Blender: {name} wasn't made")
                continue
            found = problems_in([b"art/scene.blend"], data)
            keyed = name.startswith("keyed")
            hidden = not any(pattern.search(data) for _, pattern in SECRETS)
            if keyed != any("a Tripo key once unpacked" in p for p in found) or (keyed and not hidden) or (
                    not keyed and found):
                failed.append(f"Blender: a {'key in a' if keyed else 'clean'} compressed library packed in {name}")
    return failed


def repo_self_test():
    """Checks on a scratch repo, most through this file's own entry point as the hooks run it. Returns the
    names of the cases that failed."""
    global MAX_BYTES
    failed = []
    here = os.getcwd()
    zeros = b"0" * 40
    main_ref = b"refs/heads/main"
    quiet = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"]

    def expect(name, ok):
        if not ok:
            failed.append(name)

    def run(*args, stdin=b"", env=None):
        out = subprocess.run([sys.executable, "-I", SCRIPT, *args], input=stdin, capture_output=True, env=env or ENV)
        return out.returncode, out.stderr.decode(errors="replace")

    def blocked(result, words):
        code, err = result
        return code == 1 and words in err and "Traceback" not in err

    def passes(result):
        return result[0] == 0

    def push(*lines):
        """Check a push to dest, an empty bare repo that git-lfs takes for a destination. Nothing is pushed."""
        return run("--push", dest, dest, stdin=b"".join(line + b"\n" for line in lines))

    def update(ref, new, old):
        return b"%s %s %s %s" % (ref, new, ref, old)

    def rev(name):
        return git("rev-parse", name).strip()

    def write(path, content):
        with open(path, "wb") as f:
            f.write(content)

    def commit(path, content, message):
        write(path, content)
        git("add", "-A")
        git(*quiet, "commit", "-qm", message)
        return rev("HEAD")

    LFS_CHECKED.clear()
    LFS_NAMES.clear()
    with tempfile.TemporaryDirectory() as tmp:
        os.chdir(tmp)
        try:
            git("init", "-q", "-b", "main")
            base = commit("README.md", b"scratch\n", "base")
            index = os.path.join(tmp, ".git", "self-test-index")
            dest = os.path.join(tmp, ".git", "self-test-dest.git")
            git("init", "-q", "--bare", dest)

            def make(parent, files, message=b"test", merged=None):
                """A commit made with git's plumbing, so names a disk can't hold work too: files maps a
                path to bytes (a file), a str (a link to that path) or None (delete it). With merged, it's
                a merge of parent and merged whose tree is parent's with these changes. A tuple (mode,
                object) puts that object there with that mode, such as ("160000", commit) for a submodule."""
                env = dict(ENV, GIT_INDEX_FILE=index)
                git("read-tree", parent, env=env)
                for path, content in files.items():
                    if content is None:
                        git("update-index", "--force-remove", "--", path, env=env)
                        continue
                    if isinstance(content, tuple):
                        git("update-index", "--add", "--cacheinfo", b"%s,%s,%s" % (content[0].encode(), content[1], path),
                            env=env)
                        continue
                    link = isinstance(content, str)
                    blob = git("hash-object", "-w", "--stdin", data=content.encode() if link else content).strip()
                    git("update-index", "--add", "--cacheinfo",
                        b"%s,%s,%s" % (b"120000" if link else b"100644", blob, path), env=env)
                parents = ["-p", parent] + (["-p", merged] if merged else [])
                return git("commit-tree", git("write-tree", env=env).strip(), *parents, "-m", message).strip()

            planted = make(base, {b"planted.txt": FAKE})
            tip = make(planted, {b"planted.txt": None})
            expect("HEAD alone passes", not check_pairs(tree_pairs(tip)))
            expect("push: a new branch whose history holds a deleted key",
                   blocked(push(update(main_ref, tip, zeros)), "planted.txt"))
            expect("push: an existing branch", blocked(push(update(main_ref, tip, base)), "planted.txt"))
            expect("push: nothing new", passes(push(update(main_ref, tip, tip))))
            git("update-ref", "refs/remotes/other/main", tip)
            expect("push: another remote's copy holds the history",
                   blocked(push(update(b"refs/heads/feature", tip, zeros)), "planted.txt"))
            git("update-ref", "refs/remotes/origin/main", tip)
            expect("push: this repo's copy of the destination's branches doesn't count",
                   blocked(push(update(b"refs/heads/feature", tip, zeros)), "planted.txt"))
            git("update-ref", "-d", "refs/remotes/origin/main")
            expect("push: what the destination holds, by another line, is skipped",
                   passes(push(update(b"refs/heads/feature", tip, zeros), b"(delete) " + zeros + b" refs/heads/old " + tip)))
            for name in (b"refs/heads/a\xc2\xa0b", b"refs/heads/a\xe2\x80\xa8b"):
                expect(f"push: a branch named {show(name)}", blocked(push(update(name, tip, zeros)), "planted.txt"))
            expect("push: a line not in git's form", blocked(push(main_ref + b" " + tip), "isn't in the form"))
            clean = make(tip, {b"notes.md": b"Tassel waves\n"})
            expect("push: only a clean commit", passes(push(update(main_ref, clean, tip))))
            deletion = b"(delete) " + zeros + b" refs/heads/old " + tip
            expect("push: a branch deletion", passes(push(deletion)))
            git(*quiet, "checkout", "-q", "--detach", planted)
            expect("push: a deletion while HEAD holds a key", passes(push(deletion)))
            expect("push: another branch while HEAD holds a key",
                   passes(push(update(b"refs/heads/other", clean, tip))))
            git(*quiet, "checkout", "-q", "main")
            message = make(clean, {}, b"notes\n\n" + FAKE)
            expect("push: a key in a commit's message", blocked(push(update(main_ref, message, clean)), "its text"))
            retired = make(clean, {}, b"Add " + RETIRED.encode() + b"\n")
            expect("push: the retired name in a commit's message",
                   blocked(push(update(main_ref, retired, clean)), "its message uses"))
            evil = make(clean, {b"evil.txt": FAKE}, b"a merge", merged=make(clean, {b"branch.txt": b"b\n"}))
            expect("push: a key a merge added itself",
                   blocked(push(update(main_ref, make(evil, {b"evil.txt": None}), clean)), "evil.txt"))
            linked = make(make(make(clean, {b"link.txt": "README.md"}), {b"link.txt": FAKE}), {b"link.txt": None})
            expect("push: a link that became a file holding a key",
                   blocked(push(update(main_ref, linked, clean)), "link.txt"))
            for name in (b"zzzz\npart.txt", b"bad\xffname.txt"):
                gone = make(make(clean, {name: FAKE}), {name: None})
                expect(f"push: a key in {show(name)}", blocked(push(update(main_ref, gone, clean)), show(name)))
            in_name = make(make(clean, {b"keys/" + FAKE_TOKEN + b".txt": b"x\n"}), {b"keys/" + FAKE_TOKEN + b".txt": None})
            code, err = push(update(main_ref, in_name, clean))
            expect("push: a key in a file's name", code == 1 and "its name looks like it holds" in err
                   and "FAKEKEY" not in err)
            sub = make(clean, {b"vendor/" + FAKE_TOKEN: ("160000", b"1234567890" * 4)})
            expect("push: a key in a submodule's name", blocked(push(update(main_ref, sub, clean)), "its name looks like"))
            empty = git("hash-object", "-t", "tree", "-w", "--stdin", data=b"").strip()
            hollow_tree = git("mktree", "-z", data=git("ls-tree", "-z", clean)
                              + b"040000 tree %s\tkeys-%s\0" % (empty, FAKE_TOKEN)).strip()
            hollow = git("commit-tree", hollow_tree, "-p", clean, "-m", "an empty folder").strip()
            expect("push: a key in an empty folder's name",
                   blocked(push(update(main_ref, hollow, clean)), "its name looks like"))
            code, err = push(update(b"refs/heads/" + FAKE_TOKEN, clean, zeros))
            expect("push: a key in a branch's name", code == 1 and "the ref's name looks like it holds" in err
                   and "FAKEKEY" not in err)
            expect("push: the retired name in a branch's name",
                   blocked(push(update(b"refs/heads/" + RETIRED.encode() + b"-voice", clean, tip)), "retired name"))
            ret = b"Hello " + RETIRED.encode() + b"\n"
            both = {b"docs/brief/x.md": ret, b"game/x.md": ret}
            gone = make(make(clean, both), dict.fromkeys(both))
            code, err = push(update(main_ref, gone, clean))
            expect("push: one file where the retired name is allowed and where it isn't",
                   code == 1 and "game/x.md" in err and "docs/brief/x.md" not in err)
            key_blob = git("hash-object", "-w", "--stdin", data=FAKE).strip()
            moded = make(planted, {b"planted.txt": ("100755", key_blob)})
            expect("push: only a mode change to a file the destination holds",
                   passes(push(update(main_ref, moded, planted))))
            git("tag", "blobtag", key_blob)
            expect("push: a tag of a file", blocked(push(update(b"refs/tags/blobtag", key_blob, zeros)), "not a commit"))
            git(*quiet, "tag", "-a", "-m", FAKE, "keytag", base)     # base: a commit whose history is clean
            code, err = push(update(b"refs/tags/keytag", rev("keytag"), zeros))
            expect("push: a key in a tag's message", code == 1 and "tag refs/tags/keytag: its text looks like" in err
                   and "planted.txt" not in err)
            expect("push: a tag the destination holds, under a new name",
                   passes(push(b"(delete) " + zeros + b" refs/tags/keytag " + rev("keytag"),
                               update(b"refs/tags/renamed", rev("keytag"), zeros))))
            git(*quiet, "-c", "advice.nestedTag=false", "tag", "-a", "-m", "outer", "outertag", "keytag")
            code, err = push(update(b"refs/tags/outertag", rev("outertag"), zeros))
            expect("push: a key in the message of a tag inside a tag",
                   code == 1 and "tag refs/tags/outertag: its text looks like" in err)
            expect("push: a tag inside a tag the destination holds, under a new name",
                   passes(push(b"(delete) " + zeros + b" refs/tags/outertag " + rev("outertag"),
                               update(b"refs/tags/renamed2", rev("outertag"), zeros))))
            git(*quiet, "tag", "-a", "-m", "release", "cleantag", base)
            expect("push: a clean tag", passes(push(update(b"refs/tags/cleantag", rev("cleantag"), zeros))))

            def pointer_for(body, stored=None):
                """The Git LFS pointer for body, with body (or stored, or nothing if stored is False) in the
                LFS store."""
                oid = hashlib.sha256(body).hexdigest()
                if stored is not False:
                    folder = os.path.join(".git", "lfs", "objects", oid[:2], oid[2:4])
                    os.makedirs(folder, exist_ok=True)
                    write(os.path.join(folder, oid), body if stored is None else stored)
                return LFS_VERSION + f"oid sha256:{oid}\nsize {len(body)}\n".encode()

            def lfs(body, stored=None):
                pointer = pointer_for(body, stored)
                return check_pairs([(b"art/model.blend", git("hash-object", "-w", "--stdin", data=pointer).strip())])
            expect("lfs: a key inside", any("Git LFS contents looks like a Tripo key" in p for p in lfs(blend(FAKE))))
            expect("lfs: clean", not lfs(blend(b"clean")))
            expect("lfs: contents missing", any("aren't on this Mac" in p for p in lfs(blend(b"gone"), False)))
            expect("lfs: contents that don't match", any("don't match" in p
                                                         for p in lfs(blend(b"real"), blend(b"fake"))))
            expect("lfs: a key inside compressed contents", any("once unpacked" in p
                                                                for p in lfs(zstd.compress(compressible_key()))))
            expect("lfs: empty contents, which git-lfs keeps no file for", not lfs(b"", False))
            keyed_body = blend(FAKE)
            lfs(keyed_body)
            nbsp = ("\u00a0".encode() + LFS_VERSION
                    + f"oid sha256:{hashlib.sha256(keyed_body).hexdigest()}\nsize {len(keyed_body)}\n".encode())
            expect("lfs: a pointer after a Unicode space", any("Git LFS contents looks like a Tripo key" in p for p in
                   check_pairs([(b"art/odd.blend", git("hash-object", "-w", "--stdin", data=nbsp).strip())])))
            mention = git("hash-object", "-w", "--stdin", data=b"Large files use git-lfs here.\n").strip()
            expect("lfs: a file that mentions git-lfs isn't a pointer", not check_pairs([(b"notes.md", mention)]))
            if find_git_lfs():
                # git-lfs doesn't count a deleted branch as held, so it would upload these files' contents
                held_lfs = make(clean, {b"art/held.blend": pointer_for(blend(b"held " + FAKE))})
                expect("push: Git LFS contents git-lfs would send from a commit the destination holds",
                       blocked(push(b"(delete) " + zeros + b" refs/heads/old " + held_lfs,
                                    update(b"refs/heads/new", held_lfs, zeros)), "art/held.blend: line 1 of its Git LFS"))
                fine_lfs = make(clean, {b"art/fine.blend": pointer_for(blend(b"fine"))})
                expect("push: clean Git LFS contents git-lfs would send",
                       passes(push(b"(delete) " + zeros + b" refs/heads/old " + fine_lfs,
                                   update(b"refs/heads/new", fine_lfs, zeros))))
                # The same Git LFS text, holding the retired name, where it's allowed (in the new commit) and
                # where it isn't (in the held one): git-lfs would send it, so where it isn't counts.
                words = pointer_for(b"Hello " + RETIRED.encode() + b"\n")
                held_words = make(clean, {b"game/dialogue.json": words})
                both_words = make(held_words, {b"docs/brief/dialogue.md": words})
                expect("push: Git LFS text git-lfs would send, with the retired name where it isn't allowed",
                       blocked(push(b"(delete) " + zeros + b" refs/heads/old " + held_words,
                                    update(b"refs/heads/new", both_words, zeros)),
                               "game/dialogue.json: line 1 of its Git LFS contents uses the companion's retired name"))
                allowed_words = make(clean, {b"docs/brief/words.md": pointer_for(b"Words: " + RETIRED.encode() + b"\n")})
                expect("push: Git LFS text with the retired name only where it's allowed",
                       passes(push(update(main_ref, allowed_words, clean))))
                expect("push: git-lfs can't list what it would upload",
                       blocked(run("--push", "/nowhere/gone.git", "/nowhere/gone.git", stdin=update(main_ref, clean, tip)),
                               "git-lfs couldn't list"))
                stand_in = os.path.join(tmp, ".git", "stand-in")
                os.mkdir(stand_in)
                write(os.path.join(stand_in, "git-lfs"), b"#!/bin/sh\necho 'Uploading LFS objects: 100% (1/1)'\n")
                os.chmod(os.path.join(stand_in, "git-lfs"), 0o755)
                expect("push: a line from git-lfs this check can't read",
                       blocked(run("--push", dest, dest, stdin=update(main_ref, clean, tip),
                                   env=dict(ENV, PATH=stand_in + os.pathsep + ENV.get("PATH", ""))), "couldn't read"))
            saved, MAX_BYTES = MAX_BYTES, 200
            try:
                big = git("hash-object", "-w", "--stdin", data=LFS_VERSION + b"oid sha256:" + b"0" * 64 + b"\n"
                          + b"x" * 300).strip()
                expect("size: a big file that starts like an LFS pointer",
                       any("not in Git LFS" in p for p in check_pairs([(b"art/big.bin", big)])))
            finally:
                MAX_BYTES = saved
            settings = git("hash-object", "-w", "--stdin", data=b"[allowlist]\n").strip()
            expect("a gitleaks settings file", all(check_pairs([(name, settings)]) for name in
                                                   (b".gitleaks.toml", b"sub/.gitleaksignore")))
            capitals = make(make(clean, {b".GITLEAKS.TOML": b"[allowlist]\n"}), {b".GITLEAKS.TOML": None})
            expect("push: a gitleaks settings file in capitals, added and then deleted",
                   blocked(push(update(main_ref, capitals, clean)), ".GITLEAKS.TOML: a gitleaks settings file"))
            if find_gitleaks():
                write(".gitleaksignore", b"\n")
                expect("gitleaks settings in the working folder",
                       any(".gitleaksignore" in p for p in run_gitleaks(staged=True)))
                os.remove(".gitleaksignore")
            for name in (b"zzzz\npart.txt", b"bad\xffname.txt"):
                git("update-index", "--add", "--cacheinfo", b"100644,%s,%s" % (key_blob, name))
                expect(f"staged: a key in {show(name)}", blocked(run(), show(name)))
                git("reset", "-q")
            git("update-index", "--add", "--cacheinfo", b"160000,%s,vendor/%s" % (b"1234567890" * 4, FAKE_TOKEN))
            hidden = dict(ENV, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="diff.ignoreSubmodules", GIT_CONFIG_VALUE_0="all")
            expect("staged: a key in a submodule's name, with git set to leave submodules out of diffs",
                   blocked(run(env=hidden), "its name looks like"))
            git("reset", "-q")
            clean_blob = git("hash-object", "-w", "--stdin", data=b"clean\n").strip()
            git("replace", key_blob, clean_blob)
            git("update-index", "--add", "--cacheinfo", b"100644,%s,replaced.txt" % key_blob)
            expect("staged: a file git replace would show as another", blocked(run(), "replaced.txt"))
            git("reset", "-q")
            git("update-index", "--add", "--cacheinfo", b"100644,%s,fine.txt" % clean_blob)
            expect("staged: a clean file while the repo has git replace refs", blocked(run(), "replace refs"))
            git("reset", "-q")
            replaced = make(clean, {b"replaced.txt": FAKE})
            expect("push: while the repo has git replace refs", blocked(push(update(main_ref, replaced, clean)),
                                                                        "replace refs"))
            git("replace", "-d", key_blob)
            # the grafts file makes the key's removal follow clean directly, hiding the commit that added it
            removed = make(replaced, {b"replaced.txt": None})
            grafts = git("rev-parse", "--git-path", "info/grafts").rstrip(b"\n")
            os.makedirs(os.path.dirname(grafts), exist_ok=True)
            write(grafts, removed + b" " + clean + b"\n")
            expect("push: while the repo has a grafts file",
                   blocked(push(update(main_ref, removed, clean)), "a grafts file"))
            expect("staged: nothing, while the repo has a grafts file", blocked(run(), "a grafts file"))
            os.remove(grafts)
            git("update-index", "--add", "--cacheinfo", b"100644,%s,ghost.txt" % (b"1234567890" * 4))
            expect("staged: a file whose contents are missing", blocked(run(), "missing"))
            git("reset", "-q")
            os.symlink("README.md", "link.txt")
            git("add", "link.txt")
            git(*quiet, "commit", "-qm", "a link")
            git("update-index", "--cacheinfo", b"100644,%s,link.txt" % key_blob)
            expect("staged: a link that becomes a file holding a key", blocked(run(), "link.txt"))
            git("reset", "-q")
            commit("main.txt", b"main\n", "main moves on")
            git(*quiet, "checkout", "-q", "-b", "side", base)
            commit("planted.txt", FAKE, "add a key")
            os.remove("planted.txt")
            commit("other.txt", b"other\n", "delete it")
            git(*quiet, "checkout", "-q", "-b", "side2", base)
            commit("clean.txt", b"fine\n", "clean")
            git(*quiet, "checkout", "-q", "main")
            git(*quiet, "merge", "-q", "--no-commit", "--no-ff", "side")
            expect("merge: history that added and deleted a key", blocked(run(), "planted.txt"))
            git("merge", "--abort")
            git(*quiet, "merge", "-q", "--no-commit", "--no-ff", "side2")
            expect("merge: clean history", passes(run()))
            git("merge", "--abort")
            hooks = os.path.join(tmp, ".git", "self-test-hooks")
            os.mkdir(hooks)
            shutil.copy(os.path.join(here, MERGE_HOOK), hooks)
            merged = subprocess.run(["git", "-c", f"core.hooksPath={hooks}", "-c", "commit.gpgsign=false", "merge",
                                     "-q", "--no-edit", "side2"], capture_output=True, env=ENV)
            expect("merge: the pre-merge-commit hook stops git's own merge commit",
                   merged.returncode != 0 and merge_heads() == [rev("side2")])
            if merge_heads():
                git("merge", "--abort")
            # The commit-msg hook, as git runs it: it calls this file from the repo's top folder.
            shutil.copy(os.path.join(here, MESSAGE_HOOK), hooks)
            os.makedirs(os.path.join("tools", "checks"))
            shutil.copy(SCRIPT, os.path.join("tools", "checks", "precommit.py"))
            before = rev("HEAD")

            def commit_with_hook(message):
                return subprocess.run(["git", "-c", f"core.hooksPath={hooks}", "-c", "commit.gpgsign=false", "commit",
                                       "-q", "--allow-empty", "-m", message], capture_output=True, env=ENV)
            refused = commit_with_hook(FAKE)
            expect("commit-msg: a key in a new commit's message", refused.returncode != 0 and rev("HEAD") == before
                   and b"the commit message looks like it holds a Tripo key" in refused.stderr)
            # git keeps what follows a scissors line in a message given with -m
            refused = commit_with_hook(b"Clean title\n# " + b"-" * 24 + b" >8 " + b"-" * 24 + b"\n" + FAKE)
            expect("commit-msg: a key below a scissors line", refused.returncode != 0 and rev("HEAD") == before
                   and b"the commit message looks like it holds a Tripo key" in refused.stderr)
            expect("commit-msg: a clean message", commit_with_hook(b"Tassel waves").returncode == 0
                   and rev("HEAD") != before)
        finally:
            os.chdir(here)
    return failed


def self_test():
    """Run every check on planted mistakes, away from this repo's own settings, and name any that missed."""
    global ENV
    saved = ENV
    ENV = dict(ENV, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
               GIT_AUTHOR_NAME="self-test", GIT_AUTHOR_EMAIL="self-test@localhost",
               GIT_COMMITTER_NAME="self-test", GIT_COMMITTER_EMAIL="self-test@localhost")
    try:
        failed = (unit_self_test() + blender_self_test() + repo_self_test()
                  + ([] if slice_self_test() else ["the slice contract check"]))
    finally:
        ENV = saved
    print("precommit self-test:", "passed" if not failed else "FAILED: " + "; ".join(failed))
    return 1 if failed else 0


def message_file_problems(path):
    """The problems in a commit message that the commit-msg hook is given, all of it: git keeps the text below
    a scissors line unless the commit is made with -v or --cleanup=scissors, and the hook can't tell which. So
    a key or the retired name in the diff `git commit -v` shows there blocks too: commit without -v then."""
    with open(path, "rb") as f:
        return text_problems(f.read(), "the commit message")


def main():
    option = sys.argv[1] if len(sys.argv) > 1 else None
    message = os.path.abspath(sys.argv[2]) if option == "--message" and len(sys.argv) > 2 else None
    os.chdir(git("rev-parse", "--show-toplevel").rstrip(b"\n"))
    if option == "--test":
        return self_test()
    if option == "--message" and message:
        problems = message_file_problems(message)
    elif option == "--push":
        if len(sys.argv) != 4:
            sys.exit("precommit: --push needs the remote's name and address, as git gives them to the pre-push hook")
        problems = check_push(sys.stdin.buffer.read(), sys.argv[2], sys.argv[3])
    elif option == "--all":
        problems = check_all()
    elif option is None:
        problems = check_staged()
    else:
        sys.exit(f"precommit: unknown option {option} (the top of this file lists them)")
    problems = list(dict.fromkeys(problems))        # a file found twice is reported once
    if problems:
        print("Blocked by tools/checks/precommit.py:", file=sys.stderr)
        for p in problems:
            print(" - " + p, file=sys.stderr)
        print("Remove the secret (and replace the key if it was real: docs/runbooks/key-leak.md), "
              "or fix the file, then try again.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
