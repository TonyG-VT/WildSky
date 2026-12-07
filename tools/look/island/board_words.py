#!/usr/bin/env python3
"""Pull the words out of the rendered boards' web pages (OUT/work/pages/*.html) into one Markdown file, one part per
board, so the slop detector can read them:  python3 tools/look/island/board_words.py OUT_DIR"""
import glob
import html
import os
import re
import sys

out_dir = sys.argv[1]
parts = []
for f in sorted(glob.glob(os.path.join(out_dir, "work", "pages", "*.html"))):
    s = open(f).read()
    s = re.sub(r"<style.*?</style>", "", s, flags=re.S)
    s = re.sub(r"<img[^>]*>", "", s)
    s = re.sub(r"<(br|small|/small|/div|/li|li|/p|/b)[^>]*>", "\n", s)  # /b: the pass sheet's ask heading is a block
    s = re.sub(r"<[^>]+>", "", s)
    lines = [l.strip() for l in html.unescape(s).splitlines() if l.strip()]
    parts.append("## " + os.path.basename(f) + "\n\n" + "\n\n".join(lines) + "\n")
dst = os.path.join(out_dir, "work", "board-words.md")
open(dst, "w").write("\n".join(parts))
print(len(parts), "pages ->", dst)
