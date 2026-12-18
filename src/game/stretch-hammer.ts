// Orin's clock, line 3.07. The hammer rests raised, then falls as "Listen"
// ends and stops short of the bell before "There!". The Hammer beat before
// that line does the same swing once, on its own clock.

export const HAMMER_REST = 110;
export const HAMMER_MID = 90;
export const HAMMER_STOP = 70;
/** Seconds from the start of the fall to the stop. 0.76 s is halfway, 0.84 s is the click. */
export const HAMMER_FALL = 0.16;
/** "Listen." ends here. The fall starts as that word finishes. */
export const LISTEN_END = 0.68;

const BELL = [-83.8, 23.9, 8.75] as const;
const PIVOT = [-82.97, 23.11, 8.66] as const;
/** Big bell: the rim is this far under the bell's middle. The head stops 12 cm under that rim. */
const RIM = 0.35;
const SHORT = 0.12;

export function hammerDegrees(elapsed: number): number {
    const u = Math.max(0, Math.min(1, elapsed / HAMMER_FALL));
    return HAMMER_REST + (HAMMER_STOP - HAMMER_REST) * u;
}

export function hammerPose(id: string, beat: string, seconds: number, age: number): { degrees: number; click: boolean } {
    if (id === '3.07') {
        const elapsed = seconds - LISTEN_END;
        return { degrees: hammerDegrees(elapsed), click: elapsed + 1e-6 >= HAMMER_FALL };
    }
    if (beat === 'Hammer') {
        return { degrees: hammerDegrees(age), click: age + 1e-6 >= HAMMER_FALL };
    }
    return { degrees: HAMMER_REST, click: false };
}

/** World offset from the pivot to the hammer head at `degrees` (110 raised, 70 stopped). */
export function hammerHead(degrees: number): [number, number, number] {
    const stop = headAtStop();
    const raised = lift(stop, (HAMMER_STOP - degrees) * Math.PI / 180);
    return raised;
}

function headAtStop(): [number, number, number] {
    const dx = BELL[0] - PIVOT[0];
    const dz = BELL[2] - PIVOT[2];
    const flat = Math.hypot(dx, dz) || 1;
    const rimY = BELL[1] - RIM;
    const y = rimY - SHORT - PIVOT[1];
    // Sit on the line toward the bell, short of the rim in height.
    const reach = Math.hypot(flat, Math.max(y, 0.05));
    const scale = reach / flat;
    return [dx * scale, y, dz * scale];
}

/** Swing the stop pose back up, about the horizontal axis across the bell line. */
function lift(offset: [number, number, number], radians: number): [number, number, number] {
    const [x, y, z] = offset;
    const flat = Math.hypot(x, z) || 1;
    const acrossX = z / flat;
    const acrossZ = -x / flat;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    // Rodrigues: rotate `offset` around the horizontal across-axis by `radians`
    // so a positive angle lifts the head (more Y, less reach).
    const axis: [number, number, number] = [acrossX, 0, acrossZ];
    const cross: [number, number, number] = [
        axis[1] * z - axis[2] * y,
        axis[2] * x - axis[0] * z,
        axis[0] * y - axis[1] * x,
    ];
    const dot = axis[0] * x + axis[2] * z;
    return [
        x * cos + cross[0] * sin + axis[0] * dot * (1 - cos),
        y * cos + cross[1] * sin + axis[1] * dot * (1 - cos),
        z * cos + cross[2] * sin + axis[2] * dot * (1 - cos),
    ];
}

export const HAMMER_PIVOT: readonly [number, number, number] = PIVOT;
export const BELL_AT: readonly [number, number, number] = BELL;
