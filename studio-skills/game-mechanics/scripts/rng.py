"""
The Python twin of rng.mjs: the same seeded stream, number for number, for tools written in Python
(a Blender script that must place things exactly where the game's seeded draw puts them, an asset
or content generator). FNV-1a + Murmur3 finaliser -> SplitMix32 -> sfc32; 7 and "7" are one seed;
fork(label) is the stream of "<seed>/<label>".

Use:  from rng import create_rng; r = create_rng("child-1/day-2"); r.int(10)
CLI:  /opt/homebrew/bin/python3 -I rng.py SEED [COUNT]   prints the first COUNT (default 5) u32 values

Written 2026-11-26 from Riverheart's src/math/rng.ts (whose test says an independent Python version
matched its pinned values; that version isn't in the repo). scripts/selftest.mjs runs this file and
checks it against the same pinned values and against rng.mjs.
"""
import sys

M32 = 0xFFFFFFFF


def _imul(a, b):
    return (a * b) & M32


def seed_text(seed):
    if isinstance(seed, bool):
        raise TypeError("a seed must be a whole number or text")
    if isinstance(seed, int):
        if abs(seed) > 2 ** 53 - 1:
            raise TypeError("a seed must be a safe whole number or text")
        return str(seed)
    if isinstance(seed, str):
        return seed
    raise TypeError("a seed must be a whole number or text")


def hash32(text):
    h = 0x811C9DC5
    data = text.encode("utf-16-le")
    for i in range(0, len(data), 2):  # UTF-16 code units, as JavaScript's charCodeAt
        h ^= data[i] | (data[i + 1] << 8)
        h = _imul(h, 0x01000193)
    h ^= h >> 16
    h = _imul(h, 0x85EBCA6B)
    h ^= h >> 13
    h = _imul(h, 0xC2B2AE35)
    h ^= h >> 16
    return h & M32


def _splitmix32(seed):
    a = seed & M32
    def nxt():
        nonlocal a
        a = (a + 0x9E3779B9) & M32
        t = a ^ (a >> 16)
        t = _imul(t, 0x21F0AAAD)
        t ^= t >> 15
        t = _imul(t, 0x735A2D97)
        t ^= t >> 15
        return t & M32
    return nxt


class Rng:
    def __init__(self, seed):
        self.seed = seed_text(seed)
        mix = _splitmix32(hash32(self.seed))
        self._s = [mix(), mix(), mix(), mix()]
        for _ in range(12):
            self.u32()

    def u32(self):
        a, b, c, d = self._s
        t = (a + b + d) & M32
        d = (d + 1) & M32
        a = b ^ (b >> 9)
        b = (c + (c << 3)) & M32
        c = ((c << 21) | (c >> 11)) & M32
        c = (c + t) & M32
        self._s = [a, b, c, d]
        return t

    def int(self, n):
        if not isinstance(n, int) or n < 1 or n > 2 ** 32:
            raise ValueError("int(n) needs a whole number from 1 to 2^32")
        limit = (2 ** 32 // n) * n
        x = self.u32()
        while x >= limit:
            x = self.u32()
        return x % n

    def pick(self, items):
        if not items:
            raise ValueError("pick() needs at least one item")
        return items[self.int(len(items))]

    def shuffle(self, items):
        out = list(items)
        for i in range(len(out) - 1, 0, -1):
            j = self.int(i + 1)
            out[i], out[j] = out[j], out[i]
        return out

    def fork(self, label):
        return Rng(f"{self.seed}/{label}")


def create_rng(seed):
    return Rng(seed)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("usage: rng.py SEED [COUNT]", file=sys.stderr)
        sys.exit(2)
    r = create_rng(sys.argv[1])
    for _ in range(int(sys.argv[2]) if len(sys.argv) > 2 else 5):
        print(r.u32())
