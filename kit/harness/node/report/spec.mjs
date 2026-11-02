// Reads kit/m1-roost.yaml at run time for what report-and-gates needs straight from the spec: the gates list
// (ids and their check wording) and the report's field list. The numbers come from kit data (§3), which
// `m1 kit-data` makes from the same file; loadSpec checks that both come from the same version of it.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { sha256Text } from './util.mjs';

export const DEFAULT_SPEC = fileURLToPath(new URL('../../../m1-roost.yaml', import.meta.url));

function checkText(check) {
  if (Array.isArray(check)) return check.map((c) => String(c)).join('\n');
  return check == null ? '' : String(check);
}

/**
 * @param {string} [path] kit/m1-roost.yaml
 * @returns {{ path: string, sha256: string, version: string, gates: { id: string, number: number|null, check: string, raw: object }[],
 *             reportFields: { field: string, what: string }[], noGates: string[], problems: string[] }}
 */
export function loadSpec(path = DEFAULT_SPEC) {
  const text = readFileSync(path, 'utf8');
  const doc = YAML.parse(text);
  const problems = [];
  const list = doc?.gates?.list;
  if (!Array.isArray(list)) problems.push('gates.list is missing or not a list');
  const gates = (Array.isArray(list) ? list : []).map((g, i) => {
    const id = typeof g?.id === 'string' ? g.id : null;
    if (!id) problems.push(`gates.list[${i}] has no id`);
    const m = id && /^G(\d+)(?:-|$)/.exec(id);
    return { id, number: m ? Number(m[1]) : null, check: checkText(g?.check), raw: g };
  });
  const fields = doc?.report?.fields;
  if (!Array.isArray(fields)) problems.push('report.fields is missing or not a list');
  const reportFields = (Array.isArray(fields) ? fields : []).map((f, i) => {
    if (typeof f?.field !== 'string') problems.push(`report.fields[${i}] has no field name`);
    return { field: f?.field, what: typeof f?.what === 'string' ? f.what : '' };
  });
  // Top-level keys under gates that start with no_ say a gate number is deliberately absent (no_g7).
  const noGates = Object.keys(doc?.gates ?? {}).filter((k) => /^no_g\d+$/.test(k));
  return { path, sha256: sha256Text(text), version: String(doc?.version ?? ''), gates, reportFields, noGates, problems, doc };
}

/** Problems that make kit data and the spec disagree. Each is a sentence for the lead. */
export function kitAgainstSpec(kit, spec) {
  const out = [];
  if (!kit) return ['no kit data'];
  if (kit.hook_version && spec.version && kit.hook_version !== spec.version) {
    out.push(`kit data was made from m1-roost.yaml ${kit.hook_version}, but the spec here is ${spec.version}: run m1 kit-data again`);
  }
  const src = (kit.sources ?? []).find((s) => typeof s?.path === 'string' && s.path.endsWith('m1-roost.yaml'));
  if (src && src.sha256 && src.sha256 !== spec.sha256) {
    out.push(`kit data was made from an m1-roost.yaml with sha256 ${src.sha256.slice(0, 16)}…, but the spec here is ${spec.sha256.slice(0, 16)}…: run m1 kit-data again`);
  }
  const kitGates = kit.ids?.gates;
  if (Array.isArray(kitGates)) {
    const a = spec.gates.map((g) => g.id).join(',');
    if (kitGates.join(',') !== a) out.push(`kit data lists the gates ${kitGates.join(', ')}; the spec lists ${a}`);
  }
  const kitFields = kit.ids?.report_fields;
  if (Array.isArray(kitFields)) {
    const a = spec.reportFields.map((f) => f.field).join(',');
    if (kitFields.join(',') !== a) out.push(`kit data lists the report fields ${kitFields.join(', ')}; the spec lists ${a}`);
  }
  return out;
}
