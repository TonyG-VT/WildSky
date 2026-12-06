/**
 * The `voice` command: build, bank and check. See README.md, or run `voice help`.
 */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Args, ArgSpec } from './args.ts';
import { UsageError, numberValue, parseArgs, wholeValue } from './args.ts';
import type { BankConfig } from './bank.ts';
import { BANK_DEFAULTS, bankManifest, parseBankConfig } from './bank.ts';
import { runBuild } from './build.ts';
import { checkClips } from './check.ts';
import { createElevenLabsClient, takeApiKey } from './eleven.ts';
import { findFfmpeg } from './ffmpeg.ts';
import { RESULTS_FILE, layoutFor, readJsonMaybe, writeJsonAtomic } from './files.ts';
import type { LoudnessTarget } from './loudness.ts';
import { DEFAULT_TARGET, targetProblems } from './loudness.ts';
import type { ParsedManifest, VoiceSettings } from './manifest.ts';
import { ManifestError, isPlainObject, parseManifest } from './manifest.ts';
import { compareTranscript, readTranscripts } from './listen.ts';
import type { ListenRow } from './report.ts';
import { formatChecks, formatListen, formatPlan, planJson } from './report.ts';

export interface Io {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

const defaultIo: Io = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

export const HELP = `voice: builds voice clips with ElevenLabs text-to-speech with timestamps.
Each clip is a 48 kHz mono WAV with its loudness evened, plus word timings as JSON.

Commands
  voice build MANIFEST.json --out DIR [build options]
  voice bank --out DIR (--config BANK.json | --voice-id ID --model MODEL [bank options]) [build options]
  voice check DIR [--no-speech] [--no-loudness] [--json]
  voice listen-diff DIR TRANSCRIPTS.json [--json]

Build options (build and bank)
  --dry-run            print what would be built and how many characters it would send;
                       calls nothing and writes nothing
  --json               with --dry-run, print the plan as JSON
  --only ID,ID         build only these lines
  --force              call ElevenLabs again even when the same request is saved (spends credits)
  --max-chars N        refuse to start if the build would send more than N characters
  --concurrency N      requests and ffmpeg jobs at once (default 4)
  --cache DIR          where ElevenLabs' audio is kept as sent (default DIR/.raw)
  --target-i LUFS      loudness target (default ${DEFAULT_TARGET.integrated})
  --target-tp DBTP     true-peak limit (default ${DEFAULT_TARGET.truePeak})
  --target-lra LU      loudness range, used only by loudnorm's dynamic mode (default ${DEFAULT_TARGET.range})
  --ffmpeg PATH        ffmpeg to use (default: the one on the PATH, else /opt/homebrew/bin/ffmpeg)

Bank options (one clip per number, the number spelled out)
  --config FILE        a bank config with one or more reads (see README.md), or these flags for one read:
  --voice-id ID  --model ID  --settings JSON  --seed N  --speaker NAME (default ${BANK_DEFAULTS.speaker})
  --read NAME (default ${BANK_DEFAULTS.read})  --template TEXT (default "${BANK_DEFAULTS.template}")
  --from N (default ${BANK_DEFAULTS.from})  --to N (default ${BANK_DEFAULTS.to})
  --and                say "one hundred and one" (default: "one hundred one")
  --emit-manifest FILE write the bank as a manifest to FILE and stop

listen-diff compares blind transcripts of the clips (made elsewhere, such as by Gemini) with each
line's text: numbers must match exactly, other word differences are listed to judge.

Commands that call ElevenLabs must run through bin/voice-with-key.sh, which loads the key the
way the elevenlabs skill's el() function does. Dry runs, checks and tests need no key.`;

const BUILD_SPEC: ArgSpec = {
  values: ['out', 'only', 'concurrency', 'max-chars', 'cache', 'target-i', 'target-tp', 'target-lra', 'ffmpeg'],
  flags: ['dry-run', 'force', 'json'],
};
const BANK_ONLY_VALUES = ['config', 'voice-id', 'model', 'settings', 'seed', 'speaker', 'read', 'template', 'from', 'to', 'emit-manifest'];
const BANK_SPEC: ArgSpec = { values: [...BUILD_SPEC.values, ...BANK_ONLY_VALUES], flags: [...BUILD_SPEC.flags, 'and'] };
const CHECK_SPEC: ArgSpec = { values: ['ffmpeg', 'target-i', 'target-tp', 'target-lra'], flags: ['no-speech', 'no-loudness', 'json'] };

async function readJsonFile(path: string, what: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new UsageError(`can't read the ${what} ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new UsageError(`the ${what} ${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function targetFrom(args: Args): LoudnessTarget {
  const target: LoudnessTarget = {
    integrated: numberValue(args, 'target-i') ?? DEFAULT_TARGET.integrated,
    truePeak: numberValue(args, 'target-tp') ?? DEFAULT_TARGET.truePeak,
    range: numberValue(args, 'target-lra') ?? DEFAULT_TARGET.range,
  };
  const problems = targetProblems(target);
  if (problems.length > 0) throw new UsageError(problems.join('; '));
  return target;
}

function onlyFrom(args: Args, parsed: ParsedManifest): Set<string> | null {
  const text = args.values.get('only');
  if (text === undefined) return null;
  const ids = new Set(text.split(',').map((id) => id.trim()).filter((id) => id !== ''));
  const known = new Set(parsed.lines.map((line) => line.id));
  const unknown = [...ids].filter((id) => !known.has(id));
  if (unknown.length > 0) throw new UsageError(`--only names lines that aren't in the manifest: ${unknown.join(', ')}`);
  if (ids.size === 0) throw new UsageError('--only needs at least one line id');
  return ids;
}

async function buildLines(parsed: ParsedManifest, args: Args, source: string, io: Io): Promise<number> {
  for (const warning of parsed.warnings) io.err(`warning: ${warning}`);
  const outDir = args.values.get('out');
  if (outDir === undefined || outDir === '') throw new UsageError('--out DIR is required');
  const layout = layoutFor(outDir, args.values.get('cache'));
  const dryRun = args.flags.has('dry-run');
  const json = args.flags.has('json');
  if (json && !dryRun) throw new UsageError('--json goes with --dry-run');
  const outcome = await runBuild(parsed.lines, {
    layout,
    target: targetFrom(args),
    ffmpeg: dryRun ? null : findFfmpeg(args.values.get('ffmpeg')),
    dryRun,
    force: args.flags.has('force'),
    only: onlyFrom(args, parsed),
    concurrency: wholeValue(args, 'concurrency', 1) ?? 4,
    maxCharacters: wholeValue(args, 'max-chars', 0) ?? null,
    client: () => createElevenLabsClient({ apiKey: takeApiKey(), log: io.err }),
    log: io.out,
    source,
    onPlan: (plan) => {
      if (json) io.out(JSON.stringify(planJson(plan), null, 2));
      else io.out(`${formatPlan(plan, { dryRun, source, outDir: layout.outDir })}\n`);
    },
  });
  if (outcome.results === null) return 0;
  const t = outcome.results.totals;
  const credits = t.creditsReported === null ? 'none reported' : String(t.creditsReported);
  const audio = t.audioCredits === null ? 'none reported' : String(t.audioCredits);
  io.out('');
  io.out(
    `Done: ${t.built} built, ${t.reprocessed} re-processed, ${t.upToDate} up to date, ${t.failed} failed. ` +
      `Sent ${t.requestsSent} requests, ${t.charactersSent} characters; credits reported: ${credits}. ` +
      `Credits reported for all the saved audio these clips use, over every run: ${audio}.`,
  );
  io.out(`Results: ${resolve(layout.outDir, RESULTS_FILE)}`);
  return outcome.failed > 0 ? 1 : 0;
}

async function buildCommand(argv: readonly string[], io: Io): Promise<number> {
  const args = parseArgs(argv, BUILD_SPEC);
  if (args.positionals.length !== 1) throw new UsageError('build takes one manifest file');
  const path = resolve(args.positionals[0] ?? '');
  const parsed = parseManifest(await readJsonFile(path, 'manifest'));
  return buildLines(parsed, args, path, io);
}

function settingsFrom(args: Args): VoiceSettings | undefined {
  const text = args.values.get('settings');
  if (text === undefined) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UsageError('--settings must be JSON, such as \'{"stability":0.5}\'');
  }
  if (!isPlainObject(value)) throw new UsageError('--settings must be a JSON object');
  return value as VoiceSettings;
}

function bankFromFlags(args: Args): BankConfig {
  const voiceId = args.values.get('voice-id');
  const model = args.values.get('model');
  if (voiceId === undefined || model === undefined) throw new UsageError('bank needs --config FILE, or --voice-id and --model');
  const config: { -readonly [K in keyof BankConfig]: BankConfig[K] } = {
    speaker: args.values.get('speaker') ?? BANK_DEFAULTS.speaker,
    voiceId,
    model,
    from: wholeValue(args, 'from', 0) ?? BANK_DEFAULTS.from,
    to: wholeValue(args, 'to', 0) ?? BANK_DEFAULTS.to,
    reads: [{ id: args.values.get('read') ?? BANK_DEFAULTS.read, template: args.values.get('template') ?? BANK_DEFAULTS.template }],
  };
  const settings = settingsFrom(args);
  if (settings !== undefined) config.settings = settings;
  const seed = wholeValue(args, 'seed', 0);
  if (seed !== undefined) config.seed = seed;
  if (args.flags.has('and')) config.and = true;
  return config;
}

async function bankCommand(argv: readonly string[], io: Io): Promise<number> {
  const args = parseArgs(argv, BANK_SPEC);
  if (args.positionals.length > 0) throw new UsageError(`bank takes no file arguments (got ${args.positionals.join(' ')})`);
  let config: BankConfig;
  const configPath = args.values.get('config');
  if (configPath !== undefined) {
    const clash = BANK_ONLY_VALUES.filter((name) => name !== 'config' && name !== 'emit-manifest' && args.values.has(name));
    if (clash.length > 0 || args.flags.has('and')) throw new UsageError('with --config, put the bank settings in the config file, not in flags');
    try {
      config = parseBankConfig(await readJsonFile(resolve(configPath), 'bank config'));
    } catch (error) {
      if (error instanceof UsageError) throw error;
      throw new UsageError(error instanceof Error ? error.message : String(error));
    }
  } else {
    config = bankFromFlags(args);
  }
  let manifest: Record<string, unknown>;
  try {
    manifest = bankManifest(config);
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const reads = config.reads.map((r) => r.id).join(', ');
  const source = `number bank ${config.from}-${config.to}, reads: ${reads}${configPath === undefined ? '' : ` (${resolve(configPath)})`}`;
  const emit = args.values.get('emit-manifest');
  if (emit !== undefined) {
    const lines = manifest.lines as unknown[];
    parseManifest(manifest);
    await writeJsonAtomic(resolve(emit), manifest);
    io.out(`Wrote the ${source} as a manifest of ${lines.length} lines to ${resolve(emit)}`);
    return 0;
  }
  return buildLines(parseManifest(manifest), args, source, io);
}

async function checkCommand(argv: readonly string[], io: Io): Promise<number> {
  const args = parseArgs(argv, CHECK_SPEC);
  if (args.positionals.length !== 1) throw new UsageError('check takes one output folder');
  const dir = resolve(args.positionals[0] ?? '');
  const speech = !args.flags.has('no-speech');
  const loudness = !args.flags.has('no-loudness');
  const checks = await checkClips(dir, {
    ffmpeg: speech || loudness ? findFfmpeg(args.values.get('ffmpeg')) : null,
    target: targetFrom(args),
    speech,
    loudness,
  });
  io.out(args.flags.has('json') ? JSON.stringify(checks, null, 2) : formatChecks(checks));
  return checks.some((c) => c.errors.length > 0) ? 1 : 0;
}

async function listenCommand(argv: readonly string[], io: Io): Promise<number> {
  const args = parseArgs(argv, { values: [], flags: ['json'] });
  if (args.positionals.length !== 2) throw new UsageError('listen-diff takes an output folder and a transcripts file');
  const dir = resolve(args.positionals[0] ?? '');
  let transcripts: Map<string, string>;
  try {
    transcripts = readTranscripts(await readJsonFile(resolve(args.positionals[1] ?? ''), 'transcripts file'));
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const results = await readJsonMaybe(join(dir, RESULTS_FILE));
  if (!isPlainObject(results) || !Array.isArray(results.clips)) throw new UsageError(`no readable ${RESULTS_FILE} in ${dir}`);
  const rows: ListenRow[] = [];
  const listed = new Set<string>();
  for (const clip of results.clips as unknown[]) {
    if (!isPlainObject(clip) || typeof clip.id !== 'string' || typeof clip.text !== 'string' || typeof clip.wav !== 'string') continue;
    listed.add(clip.id);
    const transcript = transcripts.get(clip.id);
    rows.push({ id: clip.id, result: transcript === undefined ? null : compareTranscript(clip.id, clip.text, transcript) });
  }
  for (const id of transcripts.keys()) if (!listed.has(id)) io.err(`warning: transcript for "${id}", which has no clip in ${dir}`);
  io.out(args.flags.has('json') ? JSON.stringify(rows, null, 2) : formatListen(rows));
  return rows.some((r) => r.result === null || !r.result.numbersMatch) ? 1 : 0;
}

/** Runs the command line; returns the exit code (0 fine, 1 a clip or check failed, 2 bad input). */
export async function main(argv: readonly string[], io: Io = defaultIo): Promise<number> {
  const [command, ...rest] = argv;
  try {
    switch (command) {
      case 'build':
        return await buildCommand(rest, io);
      case 'bank':
        return await bankCommand(rest, io);
      case 'check':
        return await checkCommand(rest, io);
      case 'listen-diff':
        return await listenCommand(rest, io);
      case undefined:
      case 'help':
      case '--help':
      case '-h':
        io.out(HELP);
        return 0;
      default:
        throw new UsageError(`unknown command "${command}"`);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(`voice: ${error.message}\nRun "voice help" for the options.`);
      return 2;
    }
    if (error instanceof ManifestError) {
      io.err(error.message);
      return 2;
    }
    io.err(`voice: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
