/**
 * What a line's MathCore item gives it, from items.json: the fields every item has,
 * the fields only some items have, which fields hold the answer, and the mode's
 * operation, answer form and situations, all narrowed by the line's spec when it has one.
 */
import type { Condition, ItemRef, ItemTable, ModeFields, ModeParam, ModePart } from "./types.ts";

export type PartStatus = "always" | "sometimes" | "never";

type ParamValue = { readonly kind: "range"; readonly min: number; readonly max: number } | { readonly kind: "values"; readonly values: readonly string[] } | { readonly kind: "unknown" };

export interface ItemInfo {
  /** "TEMPLATE/mode". */
  readonly key: string;
  readonly mode: ModeFields | undefined;
  /** Fields every item this line can get has. */
  readonly always: ReadonlySet<string>;
  /** Fields only some of its items have, with when they have them. */
  readonly sometimes: ReadonlyMap<string, string>;
  /** Every field any item of the mode can have (for messages). */
  readonly all: readonly string[];
  /** Answer sets of the parts that can apply: each one the fields that hold the answer for some items. */
  readonly answers: readonly (readonly string[])[];
  readonly ops: ReadonlySet<string>;
  readonly answerForms: ReadonlySet<string>;
  readonly situations: ReadonlySet<string>;
  /** The mode has situations at all (whatever the spec allows). */
  readonly hasSituations: boolean;
  /** Fields that are not item numbers but may be named (items.json extraFields). */
  readonly extra: ReadonlySet<string>;
}

function isRange(c: Condition): c is readonly [number, number] {
  return c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number";
}

function valueOf(name: string, param: ModeParam | undefined, spec: Readonly<Record<string, unknown>> | undefined): ParamValue {
  const given = spec?.[name];
  const plural = param?.plural === undefined ? undefined : spec?.[param.plural];
  const fromRaw = (raw: unknown): ParamValue | undefined => {
    if (typeof raw === "number" && Number.isFinite(raw)) return { kind: "range", min: raw, max: raw };
    if (Array.isArray(raw) && raw.length === 2 && typeof raw[0] === "number" && typeof raw[1] === "number") return { kind: "range", min: raw[0], max: raw[1] };
    if (typeof raw === "string") return { kind: "values", values: [raw] };
    if (Array.isArray(raw) && raw.length > 0 && raw.every((v) => typeof v === "string")) return { kind: "values", values: raw as string[] };
    return undefined;
  };
  return fromRaw(given) ?? fromRaw(plural) ?? fromRaw(param?.default) ?? (param?.values !== undefined ? { kind: "values", values: param.values } : { kind: "unknown" });
}

function conditionStatus(condition: Condition, value: ParamValue): PartStatus {
  if (value.kind === "unknown") return "sometimes";
  if (isRange(condition)) {
    if (value.kind !== "range") return "sometimes";
    const [lo, hi] = condition;
    if (value.min >= lo && value.max <= hi) return "always";
    if (value.max < lo || value.min > hi) return "never";
    return "sometimes";
  }
  if (value.kind !== "values") return "sometimes";
  const allowed = new Set(condition as readonly string[]);
  if (value.values.every((v) => allowed.has(v))) return "always";
  if (!value.values.some((v) => allowed.has(v))) return "never";
  return "sometimes";
}

/** Whether a part applies to every item, some items or no item of a spec. */
export function partStatus(part: ModePart, mode: ModeFields, spec: Readonly<Record<string, unknown>> | undefined): PartStatus {
  let status: PartStatus = "always";
  for (const [name, condition] of Object.entries(part.when ?? {})) {
    const s = conditionStatus(condition, valueOf(name, mode.params?.[name], spec));
    if (s === "never") return "never";
    if (s === "sometimes") status = "sometimes";
  }
  return status;
}

/** A condition in words, such as "start 5-10" or "kind add-to". */
export function describeWhen(when: ModePart["when"]): string {
  return Object.entries(when ?? {})
    .map(([name, c]) => (isRange(c) ? `${name} ${c[0] === c[1] ? c[0] : `${c[0]}-${c[1]}`}` : `${name} ${(c as readonly string[]).join(" or ")}`))
    .join(", ");
}

/** What the spec allows for each parameter a part's condition names, in words ("start 1-9 (MathCore's default)"). */
export function describeSpec(mode: ModeFields, spec: Readonly<Record<string, unknown>> | undefined, names: Iterable<string>): string {
  const out: string[] = [];
  for (const name of names) {
    const param = mode.params?.[name];
    const given = spec?.[name] !== undefined || (param?.plural !== undefined && spec?.[param.plural] !== undefined);
    const v = valueOf(name, param, spec);
    const said = v.kind === "range" ? `${name} ${v.min === v.max ? v.min : `${v.min}-${v.max}`}` : v.kind === "values" ? `${name} ${v.values.join(" or ")}` : `any ${name}`;
    out.push(given ? said : `${said} (no ${name} in the spec)`);
  }
  return out.join(", ");
}

export function itemInfo(table: ItemTable, item: ItemRef): ItemInfo {
  const key = `${item.template}/${item.mode}`;
  const mode = table.modes[key];
  const extra = new Set(Object.keys(table.extraFields ?? {}));
  if (mode === undefined) {
    return { key, mode, always: new Set(), sometimes: new Map(), all: [], answers: [], ops: new Set(), answerForms: new Set(), situations: new Set(), hasSituations: false, extra };
  }
  const always = new Set<string>();
  const sometimes = new Map<string, string>();
  const all: string[] = [];
  const answers: string[][] = [];
  const ops = new Set<string>();
  const answerForms = new Set<string>();
  const situations = new Set<string>();
  for (const part of mode.parts) {
    for (const f of part.fields) if (!all.includes(f)) all.push(f);
    const status = partStatus(part, mode, item.spec);
    if (status === "never") continue;
    for (const f of part.fields) {
      if (status === "always") {
        always.add(f);
        sometimes.delete(f);
      } else if (!always.has(f)) sometimes.set(f, sometimes.has(f) ? `${sometimes.get(f) as string}; or ${describeWhen(part.when)}` : describeWhen(part.when));
    }
    if (part.answer !== undefined) answers.push([...part.answer]);
    if (part.op !== undefined) ops.add(part.op);
    if (part.answerForm !== undefined) answerForms.add(part.answerForm);
    if (part.situation !== undefined) situations.add(part.situation);
  }
  return {
    key,
    mode,
    always,
    sometimes,
    all,
    answers,
    ops,
    answerForms,
    situations,
    hasSituations: mode.parts.some((p) => p.situation !== undefined),
    extra,
  };
}

/**
 * The fields a story must never show: every answer set that can apply, or, when the line
 * names its unknown, the answer sets that contain it (so 'total' also bans 'result').
 */
export function answerFields(info: ItemInfo, unknown: string | undefined): Set<string> {
  const sets = unknown === undefined ? info.answers : info.answers.filter((s) => s.includes(unknown));
  const chosen = sets.length === 0 ? info.answers : sets;
  return new Set(chosen.flat());
}

/** The parameters a mode's conditions name (for messages about a missing spec). */
export function conditionParams(mode: ModeFields, field: string): string[] {
  const out: string[] = [];
  for (const part of mode.parts) {
    if (!part.fields.includes(field)) continue;
    for (const name of Object.keys(part.when ?? {})) if (!out.includes(name)) out.push(name);
  }
  return out;
}
