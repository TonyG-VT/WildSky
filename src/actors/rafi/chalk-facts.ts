// What a chalk clip in Rafi's file says about the chalk, read from the clip's extras. No engine code here, so
// Node can test it.
//
// Rafi's chalk clips move Rafi only. The game draws the stick and the marks, from each clip's extras
// (art/3d/characters/README.md, "Rafi's chalk board"): when the hand holds the stick, when the chalk is on the
// slate, and where the stick stands in the board's tray the rest of the time.
//
// The extras give places in Blender's axes (forward, his left, up), in metres from Rafi's origin. The game's
// axes are glTF's (+Y up; Rafi faces +X, his left is -Z), so a place (f, l, u) is (f, u, -l) here.

/** A place in metres, glTF axes. */
export type Place = readonly [number, number, number];

export interface ChalkClipFacts {
    /** The clip's length in seconds. */
    readonly seconds: number;
    /** The hand takes hold of the stick this many seconds in. Left out: it holds it from the clip's start. */
    readonly showS?: number;
    /** The hand lets go of it (it is back in the tray) this many seconds in. Left out: held to the end. */
    readonly hideS?: number;
    /** The chalk meets the slate at these moments, one for each stroke. */
    readonly touchS: readonly number[];
    /** ... and leaves it at these: stroke i is drawn from touchS[i] to liftS[i]. */
    readonly liftS: readonly number[];
    /** The middle of the stick as it stands in the tray, in Rafi's own frame. */
    readonly trayM?: Place;
}

type Extras = Readonly<Record<string, unknown>>;

function num(v: unknown, what: string): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`chalk clip extras: ${what} is not a number`);
    return v;
}

function nums(v: unknown, what: string): number[] {
    if (v === undefined) return [];
    const list = Array.isArray(v) ? v : [v];
    return list.map((x, i) => num(x, `${what}[${i}]`));
}

/** A place written in Blender's axes (forward, left, up), turned into the game's (glTF's). */
export function fromBlenderAxes(p: readonly number[]): Place {
    if (p.length < 3) throw new Error('a place needs three numbers');
    const [f, l, u] = p as [number, number, number];
    return [f, u, -l === 0 ? 0 : -l];
}

/**
 * Read a chalk clip's extras. Throws on a clip whose extras are not a chalk clip's, so a renamed or stripped
 * field is found at load, not as a stick that never shows.
 */
export function chalkFacts(extras: Extras): ChalkClipFacts {
    const seconds = num(extras['chalk_seconds'], 'chalk_seconds');
    const touchS = nums(extras['chalk_touch_s'], 'chalk_touch_s');
    const liftS = nums(extras['chalk_lift_s'], 'chalk_lift_s');
    if (touchS.length !== liftS.length) throw new Error('chalk clip extras: chalk_touch_s and chalk_lift_s differ in length');
    for (let i = 0; i < touchS.length; i++) {
        if (!(touchS[i]! < liftS[i]!)) throw new Error(`chalk clip extras: stroke ${i} lifts before it touches`);
    }
    const showS = extras['chalk_show_s'] === undefined ? undefined : num(extras['chalk_show_s'], 'chalk_show_s');
    const hideS = extras['chalk_hide_s'] === undefined ? undefined : num(extras['chalk_hide_s'], 'chalk_hide_s');
    if (showS !== undefined && hideS !== undefined && !(showS < hideS)) throw new Error('chalk clip extras: the stick hides before it shows');
    const tray = extras['chalk_tray_m'];
    const trayM = tray === undefined ? undefined : fromBlenderAxes(nums(tray, 'chalk_tray_m'));
    return {
        seconds, touchS, liftS,
        ...(showS === undefined ? {} : { showS }),
        ...(hideS === undefined ? {} : { hideS }),
        ...(trayM === undefined ? {} : { trayM })
    };
}

/** Is the stick in Rafi's hand `t` seconds into the clip? (Otherwise it stands in the tray.) */
export function heldAt(facts: ChalkClipFacts, t: number): boolean {
    if (facts.showS !== undefined && t < facts.showS) return false;
    if (facts.hideS !== undefined && t >= facts.hideS) return false;
    return true;
}

/** Which stroke the chalk is drawing `t` seconds in, and how far through it (0 to 1); null when it is off the slate. */
export function strokeAt(facts: ChalkClipFacts, t: number): { stroke: number; share: number } | null {
    for (let i = 0; i < facts.touchS.length; i++) {
        const a = facts.touchS[i]!, b = facts.liftS[i]!;
        if (t >= a && t <= b) return { stroke: i, share: (t - a) / (b - a) };
    }
    return null;
}
