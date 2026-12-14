// Long work in short turns. Work that takes hundreds of milliseconds (a place's physics, its grass, its sight tests)
// is a generator that yields wherever it can be put down. The game runs it in slices (src/stage/slices.ts), so the
// page keeps its turn. Tests and probes run it in one go with `finish`.

/** Runs the work to its end in one go. */
export function finish<T>(work: Generator<void, T>): T {
    let step = work.next();
    while (!step.done) step = work.next();
    return step.value;
}
