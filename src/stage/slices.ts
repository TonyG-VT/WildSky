// Runs long work (src/core/slices.ts) a few milliseconds at a time.

/** Gives the page its turn: a frame, a tap, what the network brought. Works in a hidden tab too, where frames stop. */
export function breathe(): Promise<void> {
    return new Promise((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
            port1.close();
            done();
        };
        port2.postMessage(0);
    });
}

/**
 * Runs the work, giving the page its turn whenever `ms` have passed. It doesn't rest after the last step, so whatever
 * that step puts in the scene is followed by the caller's next lines with no frame in between.
 */
export async function inSlices<T>(work: Generator<void, T>, ms = 8): Promise<T> {
    let from = performance.now();
    for (;;) {
        const step = work.next();
        if (step.done) return step.value;
        if (performance.now() - from < ms) continue;
        await breathe();
        from = performance.now();
    }
}
