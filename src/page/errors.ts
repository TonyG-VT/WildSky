// Every page error, unhandled rejection and console.error from the first moment, for the test hooks
// (window.__game.errors). Made from Riverheart's captureErrors (src/core/hooks.ts, build/b9-10).

export function captureErrors(): string[] {
    const errors: string[] = [];
    window.addEventListener('error', (e) => errors.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) => errors.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));
    const original = console.error.bind(console);
    console.error = (...args: unknown[]) => {
        errors.push(`console: ${args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ').slice(0, 600)}`);
        original(...args);
    };
    return errors;
}
