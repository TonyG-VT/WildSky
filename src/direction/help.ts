import type { Way } from './way-on.ts';
import type { GameClock } from '../../library/rh-game-clock/index.ts';

// docs/slice/contract.yaml, tassel. The contract test checks the values and order.
export const timings = {
    first_cue_after_s: 8, unprompted_line_gap_s: 30,
    stuck_no_progress_s: { below_independent: 20, independent_and_above: 40 },
    stuck_mismatches: 2, help_request_gap_s: 4, declined_offer_quiet_s: 90, camera_help_max_s: 8
};
export const ladder = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'] as const;
export interface Activity {
    jumping?: boolean;
    gliding?: boolean;
    climbing?: boolean;
    carrying?: boolean;
    placing?: boolean;
    counting?: boolean;
    exploring?: boolean;
    cameraIdle?: boolean;
    targetVisible?: boolean;
    speechReady?: boolean;
}
export interface Cue {
    cause: 'idle' | 'request' | 'stuck' | 'mismatches';
    level: typeof ladder[number];
    line: string | null;
    way?: Way;
}

// The stage supplies facts on the same tick as movement, before considering
// a reminder. An offer is a separate, silent event. It never takes a rung.
export function helpSystem(clock: GameClock, lines: string[], send: (cue: Cue) => void, stop: () => void,
    live?: { busy: () => boolean; canBeckon?: () => boolean }) {
    let active = false, independent = false, offered = false, accepted = false;
    let waitingForView = false;
    let level = 0, misses = 0, changed = 0, due = Infinity;
    let quietUntil = 0, nextLine = 0, nextTap = 0, cameraUntil = 0;
    let call: { line: string; count: number } | undefined;
    let activity: Activity = {};
    let destination: Way | null = null, guiding: Way | null = null;
    let stageAimed = false;
    let allowLine = (_line: string, _asked: boolean) => true;
    function nextLineId(asked: boolean): string | null {
        // In particular, the keyboard and stick reminders are alternatives.
        const permitted = lines.filter(id => allowLine(id, asked));
        // An explicit request can use the one permitted direction again
        // even when an earlier idle prompt has spent that step.
        return permitted[level] ?? (live && asked && permitted.length === 1 ? permitted[0] : null);
    }
    function blocked(asked = false) {
        const a = activity;
        return clock.paused || !active || clock.now < quietUntil || a.jumping || a.gliding ||
            a.climbing || a.carrying || a.placing || a.counting || (!asked && a.exploring);
    }
    function act() {
        active = offered = waitingForView = false;
        call = undefined;
        due = Infinity;
        destination = guiding = null;
        allowLine = () => true;
        stop();
    }
    function progress() {
        if (!active || clock.paused) return;
        changed = clock.now;
        misses = 0;
        offered = accepted = waitingForView = false;
        due = changed + timings.first_cue_after_s * 1000;
        stop();
    }
    function ask(atLeastIndependent = false, repeat?: string) {
        active = true;
        call = repeat ? { line:repeat, count:0 } : undefined;
        independent = atLeastIndependent;
        level = 0;
        progress();
    }
    function cue(asked: boolean) {
        // A call across the deck can be heard on the move, even with the
        // camera turned away. It doesn't spend the six ordinary help steps.
        if (call) {
            if (due === Infinity || !allowLine(call.line, asked)) return false;
            call.count++;
            nextLine = clock.now + timings.unprompted_line_gap_s * 1000;
            due = Infinity; // Only the end of this take can rearm it.
            guiding = destination;
            send({ cause: asked ? 'request' : 'idle', level:'world', line:call.line,
                ...(guiding && { way:guiding }) });
            return true;
        }
        if (level >= ladder.length) return false;
        let line = nextLineId(asked);
        if (!line && !destination) return false;
        if (!asked && line && clock.now < nextLine) return false;
        // Keep the rung and the voice budget until the stage can show the line.
        // A flight can start immediately even if the shot for speech
        // isn't ready. Never spend a step on a silent, invisible answer.
        if (!live && destination && line && activity.speechReady === false) line = null;
        if (!live && line && activity.speechReady === false) {
            waitingForView = asked;
            return asked;
        }
        waitingForView = false;
        if (!asked && line) nextLine = clock.now + timings.unprompted_line_gap_s * 1000;
        due = clock.now + timings.unprompted_line_gap_s * 1000;
        guiding = destination;
        send({ cause: asked ? 'request' : 'idle', level: ladder[level++], line,
            ...(guiding && { way: guiding }) });
        return true;
    }
    function offer() {
        const threshold = timings.stuck_no_progress_s[independent ? 'independent_and_above' : 'below_independent'];
        const mismatched = misses >= timings.stuck_mismatches;
        if (!destination && (stageAimed || !lines.length)) return;
        if (offered || accepted || blocked() || (!mismatched && clock.now - changed < threshold * 1000)) return;
        offered = true;
        // Two missed attempts can ask for attention before the first idle cue.
        if (destination) guiding = destination;
        // Only the instant the stuck offer fires can borrow the view. The
        // offer itself can outlast the shot or wait for a manual look back.
        cameraUntil = !mismatched && activity.cameraIdle && activity.targetVisible === false
            ? clock.now + timings.camera_help_max_s * 1000 : 0;
        send({ cause: mismatched ? 'mismatches' : 'stuck', level: 'attention', line: null,
            ...(destination && { way:destination }) });
    }
    function reset() {
        act();
        nextLine = nextTap = quietUntil = 0;
        activity = {};
    }
    function available() {
        if (waitingForView || blocked(true) || clock.now < nextTap || level >= ladder.length ||
            live?.busy() || (call && due === Infinity)) return false;
        return !!nextLineId(true) || !!destination && (!live || !!live.canBeckon?.());
    }
    const off = clock.on('rewound', reset);
    return {
        ask, act, progress, reset,
        finished() {
            if (!call || due !== Infinity) return;
            // Director, 18 Dec. First repeat 20 s after the actual end.
            // Later starts are at least 30 s apart, including after Skip.
            due = call.count === 1 ? clock.now + 20000 : nextLine;
        },
        // The stage reads guidance on its own game tick. A line ending
        // does not recall Tassel. Changing beat or declining help does.
        aim(way: Way | null, reminder: Way | null, lineAllowed: typeof allowLine) {
            stageAimed = true;
            if (way && !active) ask();
            destination = way;
            allowLine = lineAllowed;
            if (!way) guiding = null;
            else if ((reminder || guiding) && clock.now >= quietUntil) guiding = way;
        },
        get guidance() { return blocked(true) ? null : guiding; },
        get available() { return available(); },
        get canShowHint() { return activity.targetVisible !== false && !blocked(); },
        get offering() { return offered && this.canShowHint; },
        wantsCamera(returnMs: number) {
            return offered && clock.now + returnMs < cameraUntil;
        },
        // Give the camera a lead without starting a second reminder timer.
        wantsLine(leadMs: number) {
            if (call) return clock.now + leadMs >= due;
            return active && !!nextLineId(waitingForView) && (waitingForView ||
                clock.now + leadMs >= Math.max(quietUntil, nextLine, due));
        },
        update(facts: Activity) {
            activity = facts;
            if (clock.paused || !active) return;
            if (!facts.cameraIdle) cameraUntil = 0;
            if (call) {
                if (clock.now >= due) cue(false);
                return;
            }
            if (waitingForView && !blocked(true) && facts.speechReady !== false) cue(true);
            // Activity can defer the next hint. It must never cancel the
            // voice and caption that the player is already listening to.
            if (blocked()) return;
            if (!waitingForView && clock.now >= due) cue(false);
            offer();
        },
        mismatch() {
            if (!active || clock.paused) return;
            misses++;
            offer();
        },
        request() {
            if (!available() || !cue(true)) return false;
            accepted = true;
            offered = false;
            nextTap = clock.now + timings.help_request_gap_s * 1000;
            return true;
        },
        // Pressing the speaker is deliberate even in mid-jump. The same
        // take owns the reminder clock and cannot interrupt itself.
        askAgain() {
            return !!call && !clock.paused && !live?.busy() && cue(true);
        },
        decline() {
            if (!offered || clock.paused) return false;
            guiding = null;
            quietUntil = clock.now + timings.declined_offer_quiet_s * 1000;
            offered = false;
            stop();
            return true;
        },
        destroy() { off(); act(); }
    };
}
