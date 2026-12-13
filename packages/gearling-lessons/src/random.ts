export type Seed = string | number;
export type RandomSource = () => number;

function hashSeed(seed: Seed): number {
    const text = String(seed);
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

export function createSeededRandom(seed: Seed): RandomSource {
    let state = hashSeed(seed);
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

export function seededList<T>(items: readonly T[], seed: Seed): T[] {
    const result = [...items];
    const random = createSeededRandom(seed);
    for (let index = result.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        const value = result[index]!;
        result[index] = result[other]!;
        result[other] = value;
    }
    return result;
}
