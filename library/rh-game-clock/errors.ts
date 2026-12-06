/**
 * Why a scheduled thing stopped early.
 * - "cancelled": its handle's cancel(), or clock.cancelAll().
 * - "rewound": a rewind went back to before it was made, or it was made with onRewind "cancel".
 * - "aborted": the AbortSignal given to a wait fired.
 * - "disposed": clock.dispose().
 */
export type CancelReason = "cancelled" | "rewound" | "aborted" | "disposed";

/** Rejects a wait, or a tween's, clip's or sequence's `done`, that stopped early. */
export class ClockCancelledError extends Error {
  override readonly name = "ClockCancelledError";
  readonly reason: CancelReason;

  constructor(reason: CancelReason, label?: string) {
    super(`clock item ${label === undefined ? "" : `"${label}" `}was ${reason}`);
    this.reason = reason;
  }
}

export function isClockCancelled(error: unknown): error is ClockCancelledError {
  return error instanceof ClockCancelledError;
}

/** Reported when too many events fire at one game time, which means something reschedules itself with no delay. */
export class ClockLoopError extends Error {
  override readonly name = "ClockLoopError";
}
