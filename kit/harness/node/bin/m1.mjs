#!/usr/bin/env node
// m1: the M1 build-off harness's command line (kit/harness/DESIGN.md §12).
//
//   node kit/harness/node/bin/m1.mjs <command> [flags]
//
// Each unit's cli.mjs exports commands: { name: { usage, run(argv) → exit code } }. A unit that hasn't
// been built yet is simply absent: its commands say so. Exit codes: 0 done; 1 error; 2 wrong usage;
// 3 needs the lead.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MODULES = [
  ['../kitdata/cli.mjs', 'server'],
  ['../server/cli.mjs', 'server'],
  ['../driver/cli.mjs', 'driver-and-measure'],
  ['../report/cli.mjs', 'report-and-gates'],
];

// The other units' commands (§12), so a command from a unit not built yet gets a plain answer.
const PLANNED = {
  run: 'driver-and-measure', rotate: 'driver-and-measure', safari: 'driver-and-measure', 'gpu-method': 'driver-and-measure',
  analyze: 'report-and-gates', 'golden-job': 'report-and-gates', report: 'report-and-gates', letters: 'report-and-gates',
  verdict: 'report-and-gates', answer: 'report-and-gates',
};

async function loadCommands() {
  const commands = {};
  const absent = [];
  for (const [rel, unit] of MODULES) {
    const url = new URL(rel, import.meta.url);
    if (!existsSync(fileURLToPath(url))) {
      absent.push(unit);
      continue;
    }
    const mod = await import(url.href);
    for (const [name, c] of Object.entries(mod.commands ?? {})) {
      if (commands[name]) throw new Error(`two units define the command ${name}`);
      commands[name] = { ...c, unit };
    }
  }
  return { commands, absent: [...new Set(absent)] };
}

function usage(commands) {
  const lines = ['usage: m1 <command> [flags]', ''];
  for (const [name, c] of Object.entries(commands)) lines.push(`  m1 ${c.usage ?? name}`);
  const missing = Object.entries(PLANNED).filter(([n]) => !commands[n]).map(([n]) => n);
  if (missing.length) lines.push('', `not built yet: ${missing.join(', ')}`);
  return lines.join('\n') + '\n';
}

async function main(argv) {
  const { commands } = await loadCommands();
  const [name, ...rest] = argv;
  if (!name || name === 'help' || name === '--help' || name === '-h') {
    process.stdout.write(usage(commands));
    return name ? 0 : 2;
  }
  const c = commands[name];
  if (!c) {
    if (PLANNED[name]) process.stderr.write(`m1 ${name}: the ${PLANNED[name]} unit hasn't made this command yet\n`);
    else process.stderr.write(`m1: no command ${JSON.stringify(name)}\n${usage(commands)}`);
    return 2;
  }
  try {
    return await c.run(rest);
  } catch (err) {
    if (err && err.name === 'UsageError') {
      process.stderr.write(`m1 ${name}: ${err.message}\nusage: m1 ${c.usage}\n`);
      return 2;
    }
    process.stderr.write(`m1 ${name}: ${err && err.message ? err.message : err}\n`);
    if (process.env.M1_DEBUG) process.stderr.write(`${err && err.stack}\n`);
    return 1;
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(typeof code === 'number' ? code : 0),
  (err) => {
    process.stderr.write(`m1: ${err && err.stack ? err.stack : err}\n`);
    process.exit(1);
  },
);
