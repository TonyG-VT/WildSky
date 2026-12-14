// These paths run in the island's authored metre frame. The rack backs onto Mara's scaffold.
export const stops = {
    rack: [-92.3, -43.3],
    rail: [-89.65, -42.8],
    pier: [-86.8, -41.0],
    mound: [-89.75, -71.4],
    flume: [-78.1, -57.4],
    brake: [-92.2, -46.3],
    scale: [-64, 5.45],
    weights: [-60.1, 9.1],
} as const;
export type Stop = keyof typeof stops;
export type Leg = { x: number; z: number; lift?: number; jump?: boolean; deck?: number };
const point = (x: number, z: number, extra: Partial<Leg> = {}): Leg => ({ x, z, ...extra });
const at = (id: Stop): Leg => point(...(stops[id] as [number, number]), id === 'brake' ? { deck: 15 } : {});
const backPath = [point(-95.6, -44.7), point(-96, -51.2), point(-91, -56)];
// Never cut through the mill tower, the wheel or the well. Routes reverse over the same footing.
function fromRack(to: Stop, calm: boolean): Leg[] {
    switch (to) {
        case 'rail':
            return [at(to)];
        case 'pier':
            return [point(-90, -41.8), at(to)];
        case 'mound':
            // Follow the v25 island guide's trail.spring-mound, on the fieldstone treads.
            return [
                ...backPath,
                point(-85, -56.5),
                point(-87.27, -59.33),
                point(-89.6, -62.4),
                point(-90.56, -65.96),
                point(-90.59, -67.87),
                point(-90.3, -69.76),
                point(-89.64, -71.7),
                point(-88.9, -73.2),
                at(to),
            ];
        case 'flume':
            return calm
                ? [point(-89, -40.8), point(-81, -40.6), point(-76.5, -44), point(-75.7, -52), at(to)]
                : [
                      ...backPath,
                      point(-85, -60.9),
                      point(-82.6, -61.85),
                      point(-82.6, -61.85, { deck: 18.45 }),
                      point(-82.35, -61.35, { deck: 18.45 }),
                      point(-78.9, -61.35, { jump: true, deck: 18.45 }),
                      point(-78.75, -61.85, { deck: 18.45 }),
                      point(-78.75, -61.85),
                      point(-77, -60.8),
                      at(to),
                  ];
        case 'brake':
            return [point(-94.9, -43.9), point(-94.9, -46.75), point(-94.9, -46.75, { deck: 15 }), at(to)];
        default:
            return [at(to)];
    }
}
export function route(from: Stop, to: Stop, calm: boolean): Leg[] {
    if (from === to) return [];
    if (to === 'scale' || to === 'weights') return [at(to)];
    if (from === 'rack') return fromRack(to, calm);
    const back = [at('rack'), ...fromRack(from, calm)];
    const reversed = back
        .slice(0, -1)
        .map((p, i) => ({ ...p, jump: back[i + 1]?.jump }))
        .reverse();
    return to === 'rack' ? reversed : [...reversed, ...fromRack(to, calm)];
}

// Small stacks stay near the stall. The far stack sits on the south lip of the square well.
export const weightPlaces = [
    [-65.6, 6.6],
    [-62.2, 7.2],
    [-65.4, 9.5],
    [-61.4, 11],
    [-56, 17.63],
    [-63.2, 5.9],
    [-60.1, 9.1],
    [-58.9, 13.3],
] as const;
