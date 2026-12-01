import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nextRetryAt } from "./retry";

const MAX_DELAY_MS = 60_000;

function delay(attempt: number, now: number): number {
  const result = nextRetryAt(attempt, now);
  if (!result.ok) throw new Error("nextRetryAt returned an error");
  return result.value - now;
}

const arbAttempt = fc.integer({ min: -1000, max: 1000 });
const arbNow = fc.integer({ min: 0, max: 2_000_000_000 });

describe("nextRetryAt retry delay (P6)", () => {
  it("is monotonic in attempt, positive, and never above 60 seconds", () => {
    // **Validates: Requirements 7.1, 7.2, 7.3**
    fc.assert(
      fc.property(arbAttempt, arbAttempt, arbNow, (a, b, now) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const dLo = delay(lo, now);
        const dHi = delay(hi, now);
        expect(dLo).toBeLessThanOrEqual(dHi);
        expect(dLo).toBeGreaterThan(0);
        expect(dHi).toBeLessThanOrEqual(MAX_DELAY_MS);
      }),
    );
  });

  it("treats negative attempts as 0", () => {
    // **Validates: Requirements 7.1**
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: -1 }), arbNow, (a, now) => {
        expect(nextRetryAt(a, now)).toEqual(nextRetryAt(0, now));
      }),
    );
  });

  it("follows the fixed schedule and caps at 60 seconds", () => {
    const expected = [1, 2, 4, 8, 16, 32, 60, 60, 60];
    expected.forEach((s, attempt) => {
      expect(delay(attempt, 5)).toBe(s * 1000);
    });
  });
});
