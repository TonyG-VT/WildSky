// The hook's shapes as the kit writes them (test_hook.shapes; kit-data hook.state and hook.events), parsed
// and checked against what a build gives (DESIGN.md §10.1, the builder check's hook check; gap 62). The
// notation: number, boolean and string are JSON's own; 'x' is that exact string; A | B is either; T[] is an
// array of T; { key: T; ... } an object with those keys; [A, B] a tuple; V3 is [number, number, number];
// object is any object; unknown is anything; null is null. Pure code, tested in Node.

export type Shape =
  | { k: 'prim'; t: 'number' | 'boolean' | 'string' | 'object' | 'unknown' | 'null' }
  | { k: 'lit'; v: string | number | boolean }
  | { k: 'union'; of: Shape[] }
  | { k: 'array'; of: Shape }
  | { k: 'tuple'; of: Shape[] }
  | { k: 'obj'; fields: { key: string; t: Shape }[] };

const V3: Shape = { k: 'tuple', of: [{ k: 'prim', t: 'number' }, { k: 'prim', t: 'number' }, { k: 'prim', t: 'number' }] };

export class ShapeError extends Error {}

/** Parses one shape string. Throws ShapeError naming where it stopped. */
export function parseShape(src: string): Shape {
  let i = 0;
  const ws = (): void => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const peek = (): string => {
    ws();
    return src[i] ?? '';
  };
  const eat = (c: string): void => {
    ws();
    if (src[i] !== c) throw new ShapeError(`expected '${c}' at ${i} in ${src}`);
    i++;
  };
  const word = (): string => {
    ws();
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (!m) throw new ShapeError(`expected a name at ${i} in ${src}`);
    i += m[0].length;
    return m[0];
  };
  function union(): Shape {
    const parts = [postfix()];
    while (peek() === '|') {
      i++;
      parts.push(postfix());
    }
    return parts.length === 1 ? parts[0] : { k: 'union', of: parts };
  }
  function postfix(): Shape {
    let t = primary();
    for (;;) {
      ws();
      if (src[i] === '[' && src[i + 1] === ']') {
        i += 2;
        t = { k: 'array', of: t };
      } else if (src[i] === '[' && /^\[\s*\]/.test(src.slice(i))) {
        i = i + (/^\[\s*\]/.exec(src.slice(i)) as RegExpExecArray)[0].length;
        t = { k: 'array', of: t };
      } else return t;
    }
  }
  function primary(): Shape {
    const c = peek();
    if (c === '(') {
      i++;
      const t = union();
      eat(')');
      return t;
    }
    if (c === '{') {
      i++;
      const fields: { key: string; t: Shape }[] = [];
      while (peek() !== '}') {
        const key = word();
        eat(':');
        fields.push({ key, t: union() });
        const sep = peek();
        if (sep === ';' || sep === ',') i++;
        else if (sep !== '}') throw new ShapeError(`expected ';' or '}' at ${i} in ${src}`);
      }
      eat('}');
      return { k: 'obj', fields };
    }
    if (c === '[') {
      i++;
      const of: Shape[] = [];
      while (peek() !== ']') {
        of.push(union());
        if (peek() === ',') i++;
        else if (peek() !== ']') throw new ShapeError(`expected ',' or ']' at ${i} in ${src}`);
      }
      eat(']');
      return { k: 'tuple', of };
    }
    if (c === "'" || c === '"') {
      i++;
      const end = src.indexOf(c, i);
      if (end < 0) throw new ShapeError(`unclosed quote at ${i} in ${src}`);
      const v = src.slice(i, end);
      i = end + 1;
      return { k: 'lit', v };
    }
    if (/[-0-9]/.test(c)) {
      const m = /^-?[0-9]+(\.[0-9]+)?/.exec(src.slice(i));
      if (!m) throw new ShapeError(`bad number at ${i} in ${src}`);
      i += m[0].length;
      return { k: 'lit', v: Number(m[0]) };
    }
    const w = word();
    if (w === 'V3') return V3;
    if (w === 'true' || w === 'false') return { k: 'lit', v: w === 'true' };
    if (w === 'number' || w === 'boolean' || w === 'string' || w === 'object' || w === 'unknown' || w === 'null') return { k: 'prim', t: w };
    throw new ShapeError(`unknown type ${w} in ${src}`);
  }
  const t = union();
  ws();
  if (i < src.length) throw new ShapeError(`trailing text at ${i} in ${src}`);
  return t;
}

export interface ShapeReport {
  missing: string[];
  wrong_type: { path: string; expected: string; got: string }[];
}

const MAX_ITEMS = 64;
const MAX_REPORTED = 200;

function typeName(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

export function describe(t: Shape): string {
  switch (t.k) {
    case 'prim':
      return t.t;
    case 'lit':
      return JSON.stringify(t.v);
    case 'union':
      return t.of.map(describe).join(' | ');
    case 'array':
      return `${describe(t.of)}[]`;
    case 'tuple':
      return `[${t.of.map(describe).join(', ')}]`;
    case 'obj':
      return `{ ${t.fields.map((f) => `${f.key}: ${describe(f.t)}`).join('; ')} }`;
  }
}

/** Whether v fits t, with no report (for unions). */
export function fits(v: unknown, t: Shape): boolean {
  const out: ShapeReport = { missing: [], wrong_type: [] };
  checkShape(v, t, '', out);
  return !out.missing.length && !out.wrong_type.length;
}

/** Checks v against t, adding what is missing and what has the wrong type under path. */
export function checkShape(v: unknown, t: Shape, path: string, out: ShapeReport): void {
  if (out.wrong_type.length + out.missing.length >= MAX_REPORTED) return;
  switch (t.k) {
    case 'prim': {
      const ok =
        t.t === 'unknown' ||
        (t.t === 'null' ? v === null : t.t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t.t === 'object' ? typeName(v) === 'object' : typeof v === t.t);
      if (!ok) out.wrong_type.push({ path, expected: t.t, got: typeName(v) });
      return;
    }
    case 'lit':
      if (v !== t.v) out.wrong_type.push({ path, expected: JSON.stringify(t.v), got: typeof v === 'string' || typeof v === 'number' ? JSON.stringify(v).slice(0, 64) : typeName(v) });
      return;
    case 'union':
      if (!t.of.some((u) => fits(v, u))) out.wrong_type.push({ path, expected: describe(t).slice(0, 200), got: typeof v === 'string' || typeof v === 'number' ? JSON.stringify(v).slice(0, 64) : typeName(v) });
      return;
    case 'array':
      if (!Array.isArray(v)) {
        out.wrong_type.push({ path, expected: 'array', got: typeName(v) });
        return;
      }
      v.slice(0, MAX_ITEMS).forEach((item, i) => checkShape(item, t.of, `${path}[${i}]`, out));
      return;
    case 'tuple':
      if (!Array.isArray(v) || v.length !== t.of.length) {
        out.wrong_type.push({ path, expected: describe(t), got: Array.isArray(v) ? `an array of ${v.length}` : typeName(v) });
        return;
      }
      t.of.forEach((tt, i) => checkShape(v[i], tt, `${path}[${i}]`, out));
      return;
    case 'obj':
      if (typeName(v) !== 'object') {
        out.wrong_type.push({ path, expected: 'object', got: typeName(v) });
        return;
      }
      for (const f of t.fields) {
        if (!Object.prototype.hasOwnProperty.call(v, f.key)) out.missing.push(`${path}.${f.key}`);
        else checkShape((v as Record<string, unknown>)[f.key], f.t, `${path}.${f.key}`, out);
      }
      return;
  }
}

/**
 * The builder check's hook check (§10.1): every state field the kit names, with the keys and JSON types of
 * its shape; a field the kit doesn't name is left unchecked (gap 62). Events: each entry has the event
 * format { type, frame, time_ms, ...fields } and its type's fields.
 */
export function checkState(state: unknown, shapes: Record<string, string>): ShapeReport & { unparsed: string[] } {
  const out: ShapeReport = { missing: [], wrong_type: [] };
  const unparsed: string[] = [];
  if (typeName(state) !== 'object') {
    out.wrong_type.push({ path: 'state()', expected: 'object', got: typeName(state) });
    return { ...out, unparsed };
  }
  for (const [field, src] of Object.entries(shapes)) {
    let t: Shape;
    try {
      t = parseShape(src);
    } catch {
      unparsed.push(field);
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(state, field)) out.missing.push(`state().${field}`);
    else checkShape((state as Record<string, unknown>)[field], t, `state().${field}`, out);
  }
  return { ...out, unparsed };
}

export function checkEvents(events: unknown[], shapes: Record<string, string | null>): ShapeReport & { unknown_types: string[] } {
  const out: ShapeReport = { missing: [], wrong_type: [] };
  const unknown = new Set<string>();
  const parsed = new Map<string, Shape | null>();
  events.slice(0, 500).forEach((e, i) => {
    const path = `events[${i}]`;
    if (typeName(e) !== 'object') {
      out.wrong_type.push({ path, expected: 'object', got: typeName(e) });
      return;
    }
    const ev = e as Record<string, unknown>;
    if (typeof ev.type !== 'string') out.wrong_type.push({ path: `${path}.type`, expected: 'string', got: typeName(ev.type) });
    if (typeof ev.frame !== 'number') out.wrong_type.push({ path: `${path}.frame`, expected: 'number', got: typeName(ev.frame) });
    if (typeof ev.time_ms !== 'number') out.wrong_type.push({ path: `${path}.time_ms`, expected: 'number', got: typeName(ev.time_ms) });
    if (typeof ev.type !== 'string') return;
    if (!Object.prototype.hasOwnProperty.call(shapes, ev.type)) {
      unknown.add(ev.type.slice(0, 64));
      return;
    }
    if (!parsed.has(ev.type)) {
      const src = shapes[ev.type];
      try {
        parsed.set(ev.type, src ? parseShape(src) : null);
      } catch {
        parsed.set(ev.type, null);
      }
    }
    const t = parsed.get(ev.type);
    if (t) checkShape(ev, t, path, out);
  });
  return { ...out, unknown_types: [...unknown] };
}
