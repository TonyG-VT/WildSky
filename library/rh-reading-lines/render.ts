/**
 * Turning a line into what each level shows and says, with an item's numbers filled in:
 * the captions to read, the text the voice says (a picture level plays its voiceFrom
 * level's recording), the picture strip with numbers, and the presenter's lens.
 */
import { SLOT, captionsOf, fillSlots, runValues } from "./text.ts";
import type { LevelId, LevelTable, Line, PictureElement, PictureFrame, TextLevel } from "./types.ts";

type Values = Readonly<Record<string, number>>;

function textEntry(line: Line, level: LevelId): TextLevel | undefined {
  const own = line.levels?.[level];
  if (own !== undefined && "text" in own) return own;
  return line.everyLevel;
}

/** The line's own captions for a text level (its entry, or its everyLevel text), unfilled. */
export function levelText(line: Line, level: LevelId): string[] | undefined {
  const entry = textEntry(line, level);
  return entry === undefined ? undefined : captionsOf(entry.text);
}

/** A text level's captions with numbers filled from `values` (default: the item's example). */
export function renderLevel(line: Line, level: LevelId, values: Values = line.item?.example ?? {}): string[] | undefined {
  return levelText(line, level)?.map((caption) => fillSlots(caption, values));
}

/** The text whose recording plays at a level: a picture level plays its voiceFrom level. */
export function voiceText(line: Line, level: LevelId, table: LevelTable, values?: Values): string[] | undefined {
  const rule = table.levels.find((l) => l.id === level);
  const from = rule?.kind === "picture" ? rule.voiceFrom : level;
  return from === undefined ? undefined : renderLevel(line, from, values);
}

export type ShownElement =
  | { readonly numeral: number | string }
  | { readonly group: string; readonly count: number | string; readonly label?: number | string; readonly state?: string }
  | { readonly icon: string; readonly state?: string }
  | { readonly symbol: string }
  | { readonly countRun: readonly (number | string)[]; readonly icon?: string };

export interface ShownFrame {
  readonly show: readonly ShownElement[];
  readonly with?: number;
}

function fill(slot: string, values: Values): number | string {
  const m = SLOT.exec(slot);
  const v = m?.[1] === undefined ? undefined : values[m[1]];
  return v ?? slot;
}

function shownElement(element: PictureElement, values: Values): ShownElement {
  if ("countRun" in element) {
    const from = element.countRun.from === undefined ? 1 : fill(element.countRun.from, values);
    const to = fill(element.countRun.to, values);
    const run = typeof from === "number" && typeof to === "number" ? runValues(from, to) : [from, to];
    return element.icon === undefined ? { countRun: run } : { countRun: run, icon: element.icon };
  }
  if ("group" in element) {
    return {
      group: element.group,
      count: fill(element.count, values),
      ...(element.label === undefined ? {} : { label: fill(element.label, values) }),
      ...(element.state === undefined ? {} : { state: element.state }),
    };
  }
  if ("numeral" in element) return { numeral: fill(element.numeral, values) };
  if ("icon" in element) return element.state === undefined ? { icon: element.icon } : { icon: element.icon, state: element.state };
  return { symbol: element.symbol };
}

/** A picture level's strip with numbers filled in (default: the item's example). */
export function renderStrip(line: Line, level: LevelId, values: Values = line.item?.example ?? {}): ShownFrame[] | undefined {
  const entry = line.levels?.[level];
  if (entry === undefined || !("strip" in entry)) return undefined;
  return entry.strip.map((frame: PictureFrame) => ({
    show: frame.show.map((e) => shownElement(e, values)),
    ...(frame.with === undefined ? {} : { with: frame.with }),
  }));
}

export interface LensRow {
  readonly level: LevelId;
  readonly name: string;
  /** What is on screen to read (none at a picture level). */
  readonly captions?: readonly string[];
  /** What the voice says. */
  readonly voice?: readonly string[];
  /** What a picture level shows. */
  readonly strip?: readonly ShownFrame[];
}

/** The line at every played level side by side, as the presenter's reading lens shows it. */
export function lens(line: Line, table: LevelTable, values: Values = line.item?.example ?? {}): LensRow[] {
  return table.levels
    .filter((l) => l.active)
    .map((l) => {
      const voice = voiceText(line, l.id, table, values);
      if (l.kind === "picture") {
        const strip = renderStrip(line, l.id, values);
        return { level: l.id, name: l.name, ...(voice === undefined ? {} : { voice }), ...(strip === undefined ? {} : { strip }) };
      }
      const captions = renderLevel(line, l.id, values);
      return { level: l.id, name: l.name, ...(captions === undefined ? {} : { captions }), ...(voice === undefined ? {} : { voice }) };
    });
}
