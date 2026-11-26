#!/usr/bin/env node
/**
 * selftest: proves natural-speech.mjs, slop-check.mjs and readaloud.mjs on the fixtures in test/,
 * offline (no network, no paid service; `say` and `afconvert` are this Mac's own). Run it after any
 * change to the scripts or to the lists shipped beside them:
 *
 *   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node selftest.mjs [--keep]
 *
 * It checks:
 *   1. the shipped lists: every natural-speech.json phrase is also in slop.json, and slop.json carries
 *      no game's settings (empty allow, childSpeakers and loudSpeakers);
 *   2. every case in test/expected.json: the tool's exit code and every finding, exactly;
 *   3. readaloud.mjs: its text for test/fixtures/readaloud.lines.json equals test/readaloud-expected.txt,
 *      a slot with no value is reported, bad usage exits 2, and --say makes one .m4a per level, each
 *      longer than a second, with the default 700 ms gaps adding about 2.1 s over --gap 0 (checked
 *      with afinfo; skipped, and said so, where `say` is missing).
 * It prints "selftest passed (N checks)" and exits 0, or lists each failure and exits 1.
 * Scratch files go to a new folder in the system's temporary folder, removed at the end (--keep keeps it).
 *
 * Written for the natural-lines skill on 2026-11-26.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const keep = process.argv.includes("--keep");
const work = mkdtempSync(join(tmpdir(), "natural-lines-selftest-"));
const failures = [];
let checks = 0;
const check = (ok, what) => {
  checks++;
  if (!ok) failures.push(what);
};
const run = (script, args) => spawnSync(process.execPath, [join(here, script), ...args], { cwd: here, encoding: "utf8" });

// ---- 1. The shipped lists ----
const ns = JSON.parse(readFileSync(join(here, "natural-speech.json"), "utf8"));
const slop = JSON.parse(readFileSync(join(here, "slop.json"), "utf8"));
for (const key of ["phrases", "openers", "marks"]) {
  for (const [kind, list] of Object.entries(ns[key])) {
    for (const item of list) check((slop[key]?.[kind] ?? []).includes(item), `slop.json ${key} "${kind}" is missing "${item}" from natural-speech.json`);
  }
}
check(ns.exclaim.minLines === slop.exclaim.minLines && ns.exclaim.maxShare === slop.exclaim.maxShare, "natural-speech.json and slop.json disagree on exclaim");
check(JSON.stringify(slop.allow) === "{}", "the shipped slop.json has allow entries: keep a game's in the game's own copy");
check(Array.isArray(slop.checks.childSpeakers) && slop.checks.childSpeakers.length === 0, "the shipped slop.json names child speakers: keep them in the game's own copy");
check(Array.isArray(slop.checks.loudSpeakers) && slop.checks.loudSpeakers.length === 0, "the shipped slop.json names loud speakers: keep them in the game's own copy");

// The rules of a made-up game, for the cases that need one.
const gameRules = join(work, "game-slop.json");
const game = structuredClone(slop);
game.checks.childSpeakers = ["kid"];
game.checks.loudSpeakers = ["giant"];
game.checks.beatIdParts = 2;
game.allow = {
  "warn.07": "The made-up game's plan gives this line word for word: the giant asks and boasts in one breath.",
  "s.05": "A test of allowing a screen text's warning by id.",
};
writeFileSync(gameRules, JSON.stringify(game, null, 2));

// ---- 2. The cases ----
const expected = JSON.parse(readFileSync(join(here, "test", "expected.json"), "utf8"));
const canonical = {
  "natural-speech": (f) => [f.id, f.level, f.kind, f.phrase].join(" | "),
  "slop-check": (f) => [f.severity, f.id ?? "-", f.level ?? "-", f.rule, f.detail ?? ""].join(" | ").replace(/ \| $/, ""),
};
for (const c of expected.cases) {
  const args = c.args.map((a) => (a === "{gameRules}" ? gameRules : a));
  const r = run(`${c.tool}.mjs`, c.exit === 2 ? args : ["--json", ...args]);
  check(r.status === c.exit, `${c.name}: exit ${r.status}, expected ${c.exit}${r.stderr ? ` (${r.stderr.trim().split("\n")[0]})` : ""}`);
  if (c.exit === 2) {
    check(r.stderr.trim() !== "", `${c.name}: exit 2 without saying why`);
    continue;
  }
  let report;
  try {
    report = JSON.parse(r.stdout);
  } catch {
    check(false, `${c.name}: --json output is not JSON`);
    continue;
  }
  if (c.findings !== undefined) {
    const got = report.findings.map(canonical[c.tool]).sort();
    const want = [...c.findings].sort();
    const missing = want.filter((x) => !got.includes(x));
    const extra = got.filter((x) => !want.includes(x));
    check(missing.length === 0 && extra.length === 0 && got.length === want.length, `${c.name}: findings differ${missing.length ? `\n      missing: ${missing.join("\n               ")}` : ""}${extra.length ? `\n      extra:   ${extra.join("\n               ")}` : ""}`);
  }
  if (c.warnings !== undefined) check(report.warnings.length === c.warnings, `${c.name}: ${report.warnings.length} warnings, expected ${c.warnings}`);
  if (c.allowed !== undefined) check(report.allowed === c.allowed, `${c.name}: ${report.allowed} allowed, expected ${c.allowed}`);
  if (c.summary !== undefined) {
    const got = { files: report.files.length, lines: report.lines, findings: report.findings.length, warnings: report.warnings.length, skipped: report.skipped.length };
    check(JSON.stringify(got) === JSON.stringify(c.summary), `${c.name}: summary ${JSON.stringify(got)}, expected ${JSON.stringify(c.summary)}`);
  }
}

// ---- 3. readaloud.mjs ----
const fixture = "test/fixtures/readaloud.lines.json";
const textOut = join(work, "readaloud-text");
let r = run("readaloud.mjs", ["--out", textOut, "--values", "test/fixtures/values.json", fixture]);
check(r.status === 0, `readaloud text: exit ${r.status} (${r.stderr.trim()})`);
const wantText = readFileSync(join(here, "test", "readaloud-expected.txt"), "utf8");
const gotText = existsSync(join(textOut, "readaloud.txt")) ? readFileSync(join(textOut, "readaloud.txt"), "utf8") : "";
check(gotText === wantText, `readaloud text differs from test/readaloud-expected.txt:\n${gotText}`);
r = run("readaloud.mjs", ["--out", join(work, "readaloud-novalues"), fixture]);
check(r.status === 0 && r.stdout.includes("slots left as written (no example value): {name}"), "readaloud without --values should name the unfilled slot {name}");
check(run("readaloud.mjs", [fixture]).status === 2, "readaloud without --out should exit 2");
check(run("readaloud.mjs", ["--out", join(work, "x"), "test/fixtures/screen.json"]).status === 2, "readaloud with no spoken lines should exit 2");
let sayNote = "";
if (existsSync("/usr/bin/say") && existsSync("/usr/bin/afconvert") && existsSync("/usr/bin/afinfo")) {
  const sayOut = join(work, "readaloud-say");
  r = run("readaloud.mjs", ["--out", sayOut, "--say", "--values", "test/fixtures/values.json", fixture]);
  check(r.status === 0 && r.stdout.includes("2 recordings"), `readaloud --say: exit ${r.status} (${(r.stderr || r.stdout).trim()})`);
  const seconds = (file) => (existsSync(file) ? Number(/estimated duration: ([\d.]+)/.exec(execFileSync("/usr/bin/afinfo", [file], { encoding: "utf8" }))?.[1] ?? 0) : 0);
  for (const level of ["short", "long"]) {
    const s = seconds(join(sayOut, `readaloud-${level}.m4a`));
    check(s > 1, `readaloud --say: the ${level} recording lasts ${s} s (missing, or under a second)`);
  }
  // The silence between lines: the long level has 3 lines, so the default 700 ms gap adds about 2.1 s over --gap 0.
  const noGap = join(work, "readaloud-nogap");
  r = run("readaloud.mjs", ["--out", noGap, "--say", "--gap", "0", "--values", "test/fixtures/values.json", fixture]);
  const added = seconds(join(sayOut, "readaloud-long.m4a")) - seconds(join(noGap, "readaloud-long.m4a"));
  check(r.status === 0 && added > 1.5 && added < 3, `readaloud --say: 3 gaps of 700 ms added ${added.toFixed(2)} s, expected about 2.1`);
} else {
  sayNote = " (readaloud --say not tried: no say, afconvert or afinfo here)";
}

if (!keep) rmSync(work, { recursive: true, force: true });
if (failures.length > 0) {
  console.log(`selftest FAILED: ${failures.length} of ${checks} checks\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(`selftest passed (${checks} checks)${sayNote}${keep ? `; scratch kept in ${work}` : ""}`);
}
