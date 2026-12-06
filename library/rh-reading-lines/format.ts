/** Plain-text report: findings per line and level, then a table per level and the readability per scene. */
import { findingsOf } from "./check.ts";
import type { Finding, Report } from "./types.ts";

export interface FormatOptions {
  /** Include info notes (declared words, unused fields, readability not run). */
  readonly notes?: boolean;
}

const pad = (text: string, width: number): string => (text.length >= width ? `${text} ` : text.padEnd(width));

function where(f: Finding): string {
  const parts: string[] = [];
  if (f.frame !== undefined) parts.push(`frame ${f.frame}`);
  if (f.caption !== undefined) parts.push(`caption ${f.caption}`);
  if (f.sentence !== undefined) parts.push(`sentence ${f.sentence}`);
  return parts.length === 0 ? "" : `${parts.join(", ")}: `;
}

function row(f: Finding): string {
  return `  ${pad(f.level ?? "line", 12)}${pad(f.severity, 8)}${pad(f.rule, 26)}${where(f)}${f.message}`;
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export function formatReport(report: Report, options: FormatOptions = {}): string {
  const show = (f: Finding): boolean => options.notes === true || f.severity !== "info";
  const out: string[] = [];
  for (const line of report.lines) {
    const findings = findingsOf(line).filter(show);
    if (findings.length === 0) continue;
    out.push(`${line.file === undefined ? "" : `${line.file}  `}${line.id}${line.sample ? " (sample)" : ""}`);
    for (const f of findings) out.push(row(f));
  }
  const other = report.other.filter(show);
  if (other.length > 0) {
    out.push("files, scenes and levels");
    for (const f of other) out.push(`${row(f)}${f.file === undefined ? "" : `  (${f.file})`}`);
  }
  if (out.length > 0) out.push("");
  out.push(`${pad("level", 14)}${pad("played", 8)}${pad("lines", 7)}${pad("errors", 8)}${pad("warnings", 10)}notes`);
  for (const l of report.levels) {
    out.push(`${pad(l.name, 14)}${pad(l.played ? "yes" : "no", 8)}${pad(String(l.lines), 7)}${pad(String(l.errors), 8)}${pad(String(l.warnings), 10)}${l.infos}`);
  }
  for (const s of report.scenes) {
    const what = s.formula === "spache" ? `${s.count} unfamiliar` : `${s.count} syllables`;
    out.push(`${s.formula === "spache" ? "Spache" : "Flesch-Kincaid"}  ${s.scene} at ${s.level}: ${s.grade} (${s.min}-${s.max}), ${plural(s.words, "word")}, ${plural(s.sentences, "sentence")}, ${what}`);
  }
  out.push(
    `check-lines: ${plural(report.lines.length, "line")}, ${plural(report.errors, "error")}, ${plural(report.warnings, "warning")}, ${plural(report.infos, "note")}${report.ok ? "" : " (fails)"}`,
  );
  return out.join("\n");
}
