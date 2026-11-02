// Kit data, route files and the bot file (DESIGN.md §3), fetched from the build's own origin under /m1-kit/.

import type { Action, BotFile, KitData, RouteFile, V3 } from './types.ts';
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
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${KIT_BASE}routes/${encodeURIComponent(id)}.json`)));
  } catch (err) {
    failRun('route-file-missing', `${id}: ${String(err)}`);
  }
  if (!isObj(data) || data.format !== 'm1-route/1' || !Array.isArray(data.parts)) failRun('route-file-format', id);
  return data as unknown as RouteFile;
}

export async function fetchBot(): Promise<BotFile> {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${KIT_BASE}bot.json`)));
  } catch (err) {
    failRun('bot-file-missing', String(err));
  }
  if (!isObj(data) || data.format !== 'm1-bot/1' || !isObj(data.paths)) failRun('bot-file-format');
  return data as unknown as BotFile;
}

/** A number from kit data by its name in DESIGN.md §3. A missing one stops the run, naming it. */
export function need(kit: KitData, name: string): number {
  const v = kit.n?.[name];
  if (typeof v !== 'number' || !Number.isFinite(v)) failRun('kit-number-missing', name);
  return v;
}

export function anchor(kit: KitData, id: string): V3 {
  const a = kit.anchors?.[id];
  if (!a || !Array.isArray(a.p) || a.p.length < 3) failRun('kit-anchor-missing', id);
  return [a.p[0], a.p[1], a.p[2]];
}

export function hasAnchor(kit: KitData, id: string): boolean {
  const a = kit.anchors?.[id];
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

/** Group ids as sequence ids write them ('grass') and as kit data writes them ('long-grass'). */
export function groupId(g: string): 'roof' | 'barrel' | 'long-grass' {
  if (g === 'grass' || g === 'long-grass') return 'long-grass';
  if (g === 'roof' || g === 'barrel') return g;
  failRun('bad-group', g);
}
