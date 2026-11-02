// Command-line flags for the m1 commands, on Node's own parseArgs. Wrong usage throws UsageError, which
// bin/m1.mjs turns into exit code 2 (DESIGN.md §12).
import { parseArgs } from 'node:util';

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

// options: { name: { type: 'string' | 'boolean', multiple?, short? } }
export function parseFlags(argv, options, { positionals = false } = {}) {
  try {
    return parseArgs({ args: argv, options, allowPositionals: positionals, strict: true });
  } catch (err) {
    throw new UsageError(err.message);
  }
}

export function requireFlag(values, name) {
  const v = values[name];
  if (v === undefined || v === '') throw new UsageError(`--${name} is required`);
  return v;
}

export function intFlag(values, name, fallback) {
  const v = values[name];
  if (v === undefined) {
    if (fallback === undefined) throw new UsageError(`--${name} is required`);
    return fallback;
  }
  if (!/^\d+$/.test(v)) throw new UsageError(`--${name} must be a whole number, not ${JSON.stringify(v)}`);
  return Number(v);
}
