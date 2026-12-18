// Read-only facts for the studio's player. Nothing here changes the walk.

export interface FootReading {
    down: boolean;
    slideM: number;
}

export interface MoverReading {
    id: string;
    clip: string;
    rate: number;
    footDown: 'left' | 'right' | 'both' | 'none';
    feet: FootReading[];
}

export interface MovementReading {
    standsOn: { name: string; height: number } | null;
    blocked: string | null;
    purposefulAir: boolean;
    rescue: string | null;
    boy: MoverReading | null;
    movers: MoverReading[];
}

const empty = (): MovementReading => ({
    standsOn: null, blocked: null, purposefulAir: false, rescue: null, boy: null, movers: [],
});

let current = empty();

function copyMover(mover: MoverReading): MoverReading {
    return { ...mover, feet: mover.feet.map(foot => ({ ...foot })) };
}

/** A snapshot. Changing it does not change the walk. */
export function movementState(): MovementReading {
    return {
        ...current,
        standsOn: current.standsOn ? { ...current.standsOn } : null,
        boy: current.boy ? copyMover(current.boy) : null,
        movers: current.movers.map(copyMover),
    };
}

export function noteBoy(boy: MoverReading, place: Pick<MovementReading, 'standsOn' | 'blocked' | 'purposefulAir' | 'rescue'>): void {
    current = { ...current, ...place, boy };
}

export function noteMovers(movers: MoverReading[]): void {
    current = { ...current, movers };
}

export function footDown(feet: { down: boolean }[]): MoverReading['footDown'] {
    const left = !!feet[0]?.down, right = !!feet[1]?.down;
    return left && right ? 'both' : left ? 'left' : right ? 'right' : 'none';
}
