// Plain JSON values: what a save may hold. Engine-free and page-free.

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

/** True for a value JSON keeps exactly: no undefined, functions, NaN, Infinity, class instances or cycles. */
export function isJson(value: unknown, seen: Set<object> = new Set()): value is Json {
    if (value === null) return true;
    switch (typeof value) {
        case 'boolean':
        case 'string':
            return true;
        case 'number':
            return Number.isFinite(value);
        case 'object': {
            if (seen.has(value)) return false;
            seen.add(value);
            const ok = Array.isArray(value)
                ? value.every((v) => isJson(v, seen))
                : Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null
                    ? Object.values(value).every((v) => isJson(v, seen))
                    : false;
            seen.delete(value);
            return ok;
        }
        default:
            return false;
    }
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
