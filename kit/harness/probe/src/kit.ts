// Kit data, route files, the bot file and G14's file (DESIGN.md §3), fetched from the build's own origin
// under /m1-kit/.

import type { Action, BotFile, G14File, GoldenJob, KitData, RouteFile, V3 } from './types.ts';
import { failRun, hex, isObj } from './util.ts';

export const KIT_BASE = '/m1-kit/';

export interface LoadedKit {
  kit: KitData;
  sha256: string | null;
}

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(path, { cache: 'no-store', credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.arrayBuffer();
}

async function sha256(buf: ArrayBuffer): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;
    return hex(await subtle.digest('SHA-256', buf));
  } catch {
    return null;
  }
}

async function fetchJson(path: string, missing: string): Promise<unknown> {
  let buf: ArrayBuffer;
  try {
    buf = await fetchBytes(path);
  } catch (err) {
    failRun(missing, String(err));
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    failRun(`${missing.replace(/-missing$/, '')}-not-json`, path);
  }
}

export async function fetchKit(): Promise<LoadedKit> {
  let buf: ArrayBuffer;
  try {
    buf = await fetchBytes(`${KIT_BASE}kit-data.json`);
  } catch (err) {
    failRun('kit-data-missing', String(err));
  }
  let kit: unknown;
  try {
    kit = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    failRun('kit-data-not-json');
  }
  if (!isObj(kit) || kit.format !== 'm1-kit-data/1') failRun('kit-data-format', isObj(kit) ? kit.format : null);
  const k = kit as unknown as KitData;
  if (!isObj(k.n) || !isObj(k.window) || !isObj(k.ids) || !isObj(k.inputs) || !isObj(k.anchors)) failRun('kit-data-shape');
  return { kit: k, sha256: await sha256(buf) };
}

export async function fetchRoute(id: string): Promise<RouteFile> {
  const data = await fetchJson(`${KIT_BASE}routes/${encodeURIComponent(id)}.json`, 'route-file-missing');
  if (!isObj(data) || data.format !== 'm1-route/1' || !Array.isArray(data.parts) || !data.parts.length) failRun('route-file-format', id);
  return data as unknown as RouteFile;
}

export async function fetchBot(): Promise<BotFile> {
  const data = await fetchJson(`${KIT_BASE}bot.json`, 'bot-file-missing');
  if (!isObj(data) || data.format !== 'm1-bot/1' || !isObj(data.paths)) failRun('bot-file-format');
  return data as unknown as BotFile;
}

export async function fetchG14(): Promise<G14File> {
  const data = await fetchJson(`${KIT_BASE}routes/g14.json`, 'g14-file-missing');
  if (!isObj(data) || data.format !== 'm1-g14/1' || !Array.isArray(data.solids) || !Array.isArray(data.spots)) failRun('g14-file-format');
  return data as unknown as G14File;
}

export async function fetchGoldenJob(run: string | null): Promise<GoldenJob> {
  const q = run ? `?run=${encodeURIComponent(run)}` : '';
  const data = await fetchJson(`${KIT_BASE}golden-job${q}`, 'golden-job-missing');
  if (!isObj(data) || data.format !== 'm1-golden-job/1' || !Array.isArray(data.cases)) failRun('golden-job-format');
  return data as unknown as GoldenJob;
}

/** A number from kit data by its name in DESIGN.md §3. A missing one stops the run, naming it. */
export function need(kit: KitData, name: string): number {
  const v = kit.n?.[name];
  if (typeof v !== 'number' || !Number.isFinite(v)) failRun('kit-number-missing', name);
  return v;
}

/** An anchor's position, by 'roost' or 'anchor.roost'. A missing one stops the run, naming it. */
export function anchor(kit: KitData, id: string): V3 {
  const a = kit.anchors?.[id] ?? kit.anchors?.[`anchor.${id}`];
  if (!a || !Array.isArray(a.p) || a.p.length < 3) failRun('kit-anchor-missing', id);
  return [a.p[0], a.p[1], a.p[2]];
}

export function anchorYaw(kit: KitData, id: string): number {
  const a = kit.anchors?.[id] ?? kit.anchors?.[`anchor.${id}`];
  return a && typeof a.yaw === 'number' ? a.yaw : 0;
}

export function hasAnchor(kit: KitData, id: string): boolean {
  const a = kit.anchors?.[id] ?? kit.anchors?.[`anchor.${id}`];
  return !!a && Array.isArray(a.p) && a.p.length >= 3;
}

/** The first key code kit data gives for an action. */
export function keyFor(kit: KitData, action: Action): string | null {
  const list = kit.inputs?.keys?.[action];
  if (!Array.isArray(list)) return null;
  const code = list.find((c) => typeof c === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(c));
  return code ?? null;
}

/** The standard-mapping button kit data gives for an action. */
export function buttonFor(kit: KitData, action: Action): number | null {
  const b = kit.inputs?.pad?.[action];
  return typeof b === 'number' && Number.isInteger(b) && b >= 0 && b < 17 ? b : null;
}

/** Whether kit data says any key (or any button) does this action (inputs.any). */
export function anyFor(kit: KitData, device: 'keys' | 'pad', action: Action): boolean {
  const list = kit.inputs?.any?.[device];
  return Array.isArray(list) && list.includes(action);
}

/** Group ids as sequence ids write them ('grass') and as kit data writes them ('long-grass'). */
export function groupId(g: string): 'roof' | 'barrel' | 'long-grass' {
  if (g === 'grass' || g === 'long-grass') return 'long-grass';
  if (g === 'roof' || g === 'barrel') return g;
  failRun('bad-group', g);
}

/** The group a Gearling is in, from kit data. */
export function groupOf(kit: KitData, gearling: string): 'home' | 'roof' | 'barrel' | 'long-grass' | null {
  for (const g of ['home', 'roof', 'barrel', 'long-grass'] as const) if (kit.ids.groups?.[g]?.includes(gearling)) return g;
  return null;
}

/** The caption texts of kit-data lines: collapsed text → line and variant (from 1). */
export function captionTable(kit: KitData): Map<string, { line: string; variant: number }> {
  const out = new Map<string, { line: string; variant: number }>();
  for (const [line, def] of Object.entries(kit.lines ?? {})) {
    (def?.variants ?? []).forEach((v, i) => {
      if (typeof v?.caption === 'string' && v.caption.trim()) out.set(collapse(v.caption), { line, variant: i + 1 });
    });
  }
  return out;
}

export function collapse(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}
