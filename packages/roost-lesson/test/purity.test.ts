// The rules stay plain code the engine can't reach (P§11; the game-mechanics skill, step 2): no engine, no
// clock, no randomness but the seeded line order, nothing from the browser or Node, only relative imports.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = readdirSync(SRC).filter((f) => f.endsWith('.ts'));

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

test('the lesson source reads no clock, no randomness, nothing of the browser or Node, and imports only its own files', () => {
  const banned = [/Math\.random/, /\bDate\b/, /\bperformance\b/, /setTimeout|setInterval|requestAnimationFrame/, /\bwindow\b/, /\bdocument\b/, /localStorage|indexedDB/, /\bglobalThis\b/, /\bprocess\b/, /\brequire\(/, /\bfetch\(/, /\beval\(/, /\bnew Function\b/, /\bimport\(/];
  let imports = 0;
  for (const f of FILES) {
    const code = stripComments(readFileSync(join(SRC, f), 'utf8'));
    for (const re of banned) assert.ok(!re.test(code), `${f} uses ${re}`);
    for (const m of code.matchAll(/from\s+'([^']+)'/g)) {
      imports++;
      assert.ok((m[1] as string).startsWith('./') && (m[1] as string).endsWith('.ts'), `${f} imports ${m[1]}`);
    }
  }
  // the scan saw the imports it checks, so a broken pattern can't pass by finding nothing
  assert.ok(imports >= FILES.length, `only ${imports} imports seen in ${FILES.length} files`);
});

test("the lesson's answers, snapshots, saves and record survive a JSON round trip unchanged", async () => {
  const { createRoostLesson } = await import('../src/index.ts');
  const L = createRoostLesson({ t: 0 });
  L.reachRoost();
  L.advance(5000);
  for (const x of [L.snapshot(), L.save(), L.record()]) assert.deepEqual(JSON.parse(JSON.stringify(x)), x);
});
