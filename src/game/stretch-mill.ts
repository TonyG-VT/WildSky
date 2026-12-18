// The ferry's mill line. The blades already sway a little in town. On Kick,
// and while Gale says the mill wobbles (1.37), the same swing is big enough
// to see from the ship. `kick` is seconds since the jerk started, or -1.

export function millSwing(time: number, kick: number, strong: boolean): number {
    const jolt = kick < 0 ? 0 : 13 * Math.sin(kick * 5.8) * Math.exp(-kick * 0.56);
    const amp = strong ? 8 : 1.6;
    const freq = strong ? 4.2 : 2.3;
    return Math.sin(time * freq) * amp + jolt;
}
