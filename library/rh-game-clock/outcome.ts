/**
 * A settle-once result whose promise is made only when someone asks for it, so a
 * fire-and-forget tween that gets cancelled never causes an unhandled rejection.
 * When a rewind brings a finished or cancelled item back, the clock gives it a new
 * Outcome: each run of an item has its own `done`.
 */
export class Outcome {
  private state: { readonly kind: "pending" } | { readonly kind: "done"; readonly value: number } | {
    readonly kind: "failed";
    readonly error: unknown;
  } = { kind: "pending" };
  private made: Promise<number> | undefined;
  private resolveMade: ((value: number) => void) | undefined;
  private rejectMade: ((error: unknown) => void) | undefined;

  get promise(): Promise<number> {
    if (this.made === undefined) {
      const state = this.state;
      if (state.kind === "done") this.made = Promise.resolve(state.value);
      else if (state.kind === "failed") this.made = Promise.reject(state.error);
      else {
        this.made = new Promise<number>((resolve, reject) => {
          this.resolveMade = resolve;
          this.rejectMade = reject;
        });
      }
    }
    return this.made;
  }

  get settled(): boolean {
    return this.state.kind !== "pending";
  }

  resolve(value: number): void {
    if (this.state.kind !== "pending") return;
    this.state = { kind: "done", value };
    this.resolveMade?.(value);
  }

  reject(error: unknown): void {
    if (this.state.kind !== "pending") return;
    this.state = { kind: "failed", error };
    this.rejectMade?.(error);
  }
}
