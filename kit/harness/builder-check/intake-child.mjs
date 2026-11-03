#!/usr/bin/env node
// The builder check's copy of a build, as a child process the watcher can stop at the check's time limit
// (kit/harness/DESIGN.md §10.1 step 2): the server's intake (§6.4), with safeio.py's copy and both caps off,
// then Brotli and the manifest. It runs only the harness's own code; the build's files are only copied.
//
//   node intake-child.mjs ROOT REL DEST
//
// One JSON line on stdout: { ok: true, files, disk_bytes, served_bytes, refused } on exit 0;
// { ok: false, refused: why, detail } on exit 3 (the copy refused the build folder); { ok: false, error } on 1.
import { intake, IntakeRefused } from '../node/server/intake.mjs';
import { cut, cutDeep } from '../node/lib/util.mjs';

const [root, rel, dest] = process.argv.slice(2);
const out = (obj, code) => {
  process.stdout.write(JSON.stringify(cutDeep(obj)) + '\n', () => process.exit(code));
};
if (!root || !rel || !dest) {
  out({ ok: false, error: 'usage: intake-child.mjs ROOT REL DEST' }, 1);
} else {
  intake({ root, rel, dest }).then(
    (m) => out({ ok: true, files: m.files.length, disk_bytes: m.disk_bytes, served_bytes: m.served_bytes, refused: m.refused }, 0),
    (err) => {
      if (err instanceof IntakeRefused) out({ ok: false, refused: cut(String(err.reason)), detail: err.detail ?? null }, 3);
      else out({ ok: false, error: cut(String(err && err.message ? err.message : err)) }, 1);
    },
  );
}
