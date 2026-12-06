/** Plain-text reports for the terminal: the plan (what a build would do) and a check summary. */
import type { ClipCheck } from './check.ts';
import type { ListenResult } from './listen.ts';
import { describeDifference } from './listen.ts';
import type { BuildPlan, LineAction } from './plan.ts';

const ACTION_LABEL: Record<LineAction, string> = {
  synthesize: 'send',
  share: 'share',
  reprocess: 're-process',
  'up-to-date': 'up to date',
  'not-selected': 'not selected',
};

function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ');
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

function table(rows: readonly (readonly string[])[], rightAligned: ReadonlySet<number> = new Set()): string {
  const widths: number[] = [];
  for (const row of rows) row.forEach((cell, i) => (widths[i] = Math.max(widths[i] ?? 0, cell.length)));
  return rows
    .map((row) =>
      row
        .map((cell, i) => {
          const width = widths[i] ?? 0;
          if (i === row.length - 1) return cell;
          return rightAligned.has(i) ? cell.padStart(width) : cell.padEnd(width);
        })
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

export function formatPlan(plan: BuildPlan, options: { dryRun: boolean; source: string; outDir: string }): string {
  const rows: string[][] = [['ACTION', 'ID', 'SPEAKER', 'VOICE', 'MODEL', 'CHARS', 'TEXT']];
  for (const item of plan.items) {
    rows.push([
      ACTION_LABEL[item.action],
      item.line.id,
      item.line.speaker,
      item.line.voiceId,
      item.line.model,
      String(Array.from(item.line.text).length),
      shorten(item.line.text, 60),
    ]);
  }
  const head = options.dryRun ? 'Dry run: nothing is sent to ElevenLabs and no file is written.' : 'Build plan:';
  const verb = options.dryRun ? 'Would send' : 'Sending';
  const s = plan.requests === 1 ? '' : 's';
  const lines = [
    head,
    `Lines from ${options.source}`,
    `Output folder ${options.outDir}`,
    '',
    table(rows, new Set([5])),
    '',
    `${verb} ${plan.requests} request${s} to ElevenLabs: ${plan.characters} characters. ` +
      '(Credits per character depend on the model and plan; on 24 Nov 2026 eleven_v4 cost this account about 0.5 a character.)',
    `${plan.upToDate} up to date, ${plan.reprocess} re-processed from saved audio (no API call), ` +
      `${plan.share} sharing another line's request, ${plan.notSelected} not selected.`,
  ];
  return lines.join('\n');
}

export function planJson(plan: BuildPlan): Record<string, unknown> {
  return {
    requests: plan.requests,
    characters: plan.characters,
    upToDate: plan.upToDate,
    reprocess: plan.reprocess,
    share: plan.share,
    notSelected: plan.notSelected,
    lines: plan.items.map((item) => ({
      id: item.line.id,
      action: item.action,
      reason: item.reason,
      speaker: item.line.speaker,
      voiceId: item.line.voiceId,
      model: item.line.model,
      characters: Array.from(item.line.text).length,
      charactersSent: item.characters,
      sharesWith: item.sharesWith,
      hash: item.hash,
      text: item.line.text,
    })),
  };
}

function num(value: number | null, unit = ''): string {
  return value === null ? '-' : `${value.toFixed(2)}${unit}`;
}

export function formatChecks(checks: readonly ClipCheck[]): string {
  const rows: string[][] = [['', 'ID', 'SECONDS', 'WORDS', 'SPEECH', 'LUFS', 'TRUE PEAK', 'NOTES']];
  for (const c of checks) {
    const mark = c.errors.length > 0 ? 'ERROR' : c.warnings.length > 0 ? 'warn' : 'ok';
    rows.push([
      mark,
      c.id,
      num(c.durationSeconds),
      `${num(c.firstWordStart)}-${num(c.lastWordEnd)}`,
      `${num(c.speechStart)}-${num(c.speechEnd)}`,
      num(c.integrated),
      num(c.truePeak),
      [...c.errors, ...c.warnings].join('; '),
    ]);
  }
  const errors = checks.filter((c) => c.errors.length > 0).length;
  const warned = checks.filter((c) => c.errors.length === 0 && c.warnings.length > 0).length;
  return `${table(rows)}\n\n${checks.length} clips: ${checks.length - errors - warned} ok, ${warned} with warnings, ${errors} with errors.`;
}

export interface ListenRow {
  readonly id: string;
  readonly result: ListenResult | null;
}

export function formatListen(rows: readonly ListenRow[]): string {
  const table_: string[][] = [['', 'ID', 'NUMBERS IN TEXT', 'NUMBERS HEARD', 'OTHER DIFFERENCES']];
  for (const row of rows) {
    const r = row.result;
    if (r === null) {
      table_.push(['ERROR', row.id, '-', '-', 'no transcript']);
      continue;
    }
    const mark = !r.numbersMatch ? 'ERROR' : r.wordsMatch ? 'ok' : 'check';
    table_.push([mark, row.id, r.expectedNumbers.join(' ') || '-', r.heardNumbers.join(' ') || '-', r.differences.map(describeDifference).join('; ')]);
  }
  const errors = rows.filter((r) => r.result === null || !r.result.numbersMatch).length;
  const check = rows.filter((r) => r.result !== null && r.result.numbersMatch && !r.result.wordsMatch).length;
  return `${table(table_)}\n\n${rows.length} clips: ${rows.length - errors - check} match, ${check} with word differences to judge, ${errors} with wrong or missing numbers.`;
}
