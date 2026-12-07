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
//   ?tier=high|low    the quality tier to use (the tier lane reads it)
//   ?first=<id>       where a new player starts, in place of the game's own first place (the shell's own checks
//                     keep its stand-in view, shell-view, now that the game has a place of its own)
//
// There is no switch for the graphics path: the game draws only with WebGPU (the direction, section 8).

export type TierId = 'high' | 'low';

export interface Params {
    readonly fresh: boolean;
    readonly memorySave: boolean;
    readonly bot: boolean;
    readonly seed: number;
    readonly speed: number;
    readonly still: boolean;
    readonly place: string | null;
    readonly tier: TierId;
    readonly first: string | null;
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
    const tier = q.get('tier');
    const first = q.get('first');
    const fresh = q.get('fresh') === '1';
    return {
        fresh,
        memorySave: fresh || q.get('save') === 'memory',
        bot: q.get('bot') === '1',
        seed: Number.isSafeInteger(seed) ? seed : 1,
        speed: Number.isFinite(speed) && speed > 0 && speed <= 64 ? speed : 1,
        still: q.get('still') === '1',
        place: place !== null && PLACE_ID.test(place) ? place : null,
        tier: tier === 'low' ? 'low' : 'high',
        first: first !== null && PLACE_ID.test(first) ? first : null
    };
}
