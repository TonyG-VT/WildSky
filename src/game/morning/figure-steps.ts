// Legs for a figure a scene moves. A frozen pose while the body travels is a slide.
// At rest both swings are zero, so both feet are down.

const SWING = 34;

export interface FigureStep {
    moving: boolean;
    swing: number;
    distance: number;
}

/** Which feet are on the ground. A stopped figure has both down. */
export function feetDown(moving: boolean, swing: number): [boolean, boolean] {
    if (!moving) return [true, true];
    return [swing <= 0, swing >= 0];
}

/** How many feet just landed. A cut or a stop plants nothing, so a teleport stays quiet. */
export function newLandings(before: [boolean, boolean], after: [boolean, boolean], moving: boolean, cut: boolean): number {
    if (!moving || cut) return 0;
    return after.reduce((n, down, i) => n + (down && !before[i] ? 1 : 0), 0);
}

export function figureGait(stride = 0.62) {
    const phase = new WeakMap<object, number>();
    const last = new WeakMap<object, { x: number; z: number }>();
    return function step(
        who: object,
        position: { x: number; z: number },
        hips: { setLocalEulerAngles(x: number, y: number, z: number): void }[],
    ): FigureStep {
        const prev = last.get(who);
        const distance = prev ? Math.hypot(position.x - prev.x, position.z - prev.z) : 0;
        last.set(who, { x: position.x, z: position.z });
        const cut = distance >= 2;
        const moving = distance > 0.004 && !cut;
        let ang = phase.get(who) ?? 0;
        if (moving) ang += (distance / stride) * Math.PI;
        else if (!cut) ang = 0;
        phase.set(who, ang);
        let swing = moving ? Math.sin(ang) * SWING : 0;
        if (moving && Math.abs(swing) < 1) swing = 8;
        if (cut) swing = 8;
        hips.forEach((hip, i) => hip.setLocalEulerAngles((i % 2 ? -swing : swing) || 0, 0, 0));
        return { moving: moving || cut, swing, distance };
    };
}
