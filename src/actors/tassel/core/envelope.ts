// A share from 0 to 1 over game time, eased by smoothstep between its keys: how much of the swish is on, how much
// of the wiggle's body is on. A new burst starts from the share at that moment, so nothing jumps. No engine import.
import { smoothstep } from './vec.ts';

const EPS = 1e-9;

export class Envelope {
    private keys: Array<{ t: number; v: number }> = [{ t: 0, v: 0 }];

    /**
     * The share at t. A key's moment belongs to the stretch that ends there (so a burst with no way in is on at its
     * first moment, and a hold is on through its last), with a nanosecond's give for game times summed frame by frame.
     */
    at(t: number): number {
        const k = this.keys;
        const first = k[0]!;
        if (t < first.t - EPS) return first.v;
        for (let i = 0; i + 1 < k.length; i++) {
            const a = k[i]!, b = k[i + 1]!;
            if (t <= b.t + EPS) {
                if (b.t - a.t <= 0) return b.v;
                return a.v + (b.v - a.v) * smoothstep(0, 1, (t - a.t) / (b.t - a.t));
            }
        }
        return k[k.length - 1]!.v;
    }

    /** From the share at now, to 1 over inS, held holdS, back to 0 over outS (seconds). */
    burst(now: number, inS: number, holdS: number, outS: number): void {
        const v0 = this.at(now);
        const a = Math.max(0, inS), h = Math.max(0, holdS), o = Math.max(0, outS);
        this.keys = [{ t: now, v: v0 }, { t: now + a, v: 1 }, { t: now + a + h, v: 1 }, { t: now + a + h + o, v: 0 }];
    }

    /** When the share is back at 0 for good. */
    end(): number {
        return this.keys[this.keys.length - 1]!.t;
    }
}
