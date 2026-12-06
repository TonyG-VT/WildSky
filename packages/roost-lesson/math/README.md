# The roost lesson's math check

`make-set.ts` makes `set.json` (format `math-feedback/1`) from the lesson's own code: it plays all 368 routes
home through the real lesson to find every count a child meets, plays each likely mistake's taps in the real
lesson to get its wrong number and the code the lesson records, and reads the told counts from the lesson's own
rules. Nothing is retyped. The words in the set are stand-ins so the check can read each count; the story room
writes the game's lines.

- `node --disable-warning=ExperimentalWarning packages/roost-lesson/math/make-set.ts` writes `set.json`;
  `--check` fails when `set.json` no longer matches the lesson (the gate runs it).
- `node ~/.claude/skills/math-feedback/scripts/mathcheck.mjs check packages/roost-lesson/math/set.json --notes`:
  the blind solve, the keys, the mistake labels and every hint line.
- `cold-answers.json`: a fresh Claude agent's answers (Opus 5.5, in the foreground, told to open no files, 0
  tool uses, 2026-12-06), given only `mathcheck.mjs cold-prompt`'s text, word for word. `mathcheck.mjs
  cold-compare set.json cold-answers.json` compares them with the keys and the check.
