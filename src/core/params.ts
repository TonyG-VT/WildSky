// The page's test switches, read from its address in one place, so a check job finds them all
// (the build-checks skill, step 2; Riverheart's src/core/params.ts). Engine-free and page-free: it
// is handed the address's query string.
//
//   ?fresh=1          start a test player in memory, without opening the device’s save
//   ?save=memory      keep the save in memory only, off the device's storage
//   ?bot=1            a bot's run: silent, and its events are labelled "simulated"
//   ?seed=N           the seed for anything random a check wants to replay (whole number, default 1)
//   ?speed=N          the game clock's speed, above 0 and up to 64 (bots play sped up)
//   ?still=1          the game clock moves only when a check steps it (pictures of one moment)
//   ?place=<id>       start at this place, past the title (the id must be one the game has)
//   ?part=<id>        jump straight to this story-run part, past the title
//   ?visits=1         test the standalone lesson chooser and its own saved places
//   ?standins=1       test copy: add stand-in screens for unbuilt parts and run all parts in order
//   ?lines=proposed   hear the first stretch's proposed takes in place
//   ?tier=high|low    the quality tier to use (the tier lane reads it)
//   ?graphics=webgl2  inspect Haven with static turf. Normal runs still require WebGPU.

export type TierId = 'high' | 'low';

export interface Params {
    readonly fresh: boolean;
    readonly memorySave: boolean;
    readonly bot: boolean;
    readonly seed: number;
    readonly speed: number;
    readonly still: boolean;
    readonly place: string | null;
    readonly part: string | null;
    readonly visits: boolean;
    readonly standins: boolean;
    readonly proposedLines?: true;
    readonly tier: TierId;
    readonly graphics: 'webgpu' | 'webgl2';
}

/** Place ids are short names: letters, digits, dots and dashes. Anything else in ?place= is ignored. */
const PLACE_ID = /^[a-z][a-z0-9.-]{0,63}$/;

/** The query string's values by name (the first of each), without the page's URLSearchParams. */
export function queryOf(search: string): { get(name: string): string | null } {
    const values = new Map<string, string>();
    for (const part of search.replace(/^\?/, '').split('&')) {
        if (part === '') continue;
        const eq = part.indexOf('=');
        const decode = (text: string): string => {
            try { return decodeURIComponent(text.replace(/\+/g, ' ')); } catch { return text; }
        };
        const name = decode(eq < 0 ? part : part.slice(0, eq));
        if (!values.has(name)) values.set(name, decode(eq < 0 ? '' : part.slice(eq + 1)));
    }
    return { get: (name) => values.get(name) ?? null };
}

export function readParams(search: string): Params {
    const q = queryOf(search);
    const speed = Number(q.get('speed') ?? '1');
    const seed = Number(q.get('seed') ?? '1');
    const place = q.get('place');
    const part = q.get('part');
    const tier = q.get('tier');
    const fresh = q.get('fresh') === '1';
    return {
        fresh,
        memorySave: fresh || q.get('save') === 'memory',
        bot: q.get('bot') === '1',
        seed: Number.isSafeInteger(seed) ? seed : 1,
        speed: Number.isFinite(speed) && speed > 0 && speed <= 64 ? speed : 1,
        still: q.get('still') === '1',
        place: place !== null && PLACE_ID.test(place) ? place : null,
        part: part !== null && PLACE_ID.test(part) ? part : null,
        visits: q.get('visits') === '1',
        standins: q.get('standins') === '1',
        ...(q.get('lines') === 'proposed' ? { proposedLines: true } : {}),
        graphics: q.get('graphics') === 'webgl2' ? 'webgl2' : 'webgpu',
        tier: tier === 'low' ? 'low' : 'high'
    };
}
