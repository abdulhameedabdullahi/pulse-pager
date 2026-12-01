import { ok } from "./types";
import type { Result } from "./types";

/** Delay in milliseconds before each retry. Index is the attempt number. */
export const RETRY_SCHEDULE_MS = [
  1000, 2000, 4000, 8000, 16000, 32000, 60000,
] as const;

/**
 * Returns `now` plus the delay for this attempt. Negative, fractional and NaN
 * attempts are floored and clamped to the schedule; NaN counts as 0. Attempts
 * past the end of the schedule use the last delay (60 seconds).
 */
export function nextRetryAt(attempt: number, now: number): Result<number> {
  const floored = Number.isNaN(attempt) ? 0 : Math.floor(attempt);
  const index = Math.min(Math.max(floored, 0), RETRY_SCHEDULE_MS.length - 1);
  // The index is always in range; the fallback only satisfies the type checker.
  return ok(now + (RETRY_SCHEDULE_MS[index] ?? 60000));
}
