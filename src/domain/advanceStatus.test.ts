import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbMessage, arbStatus } from "../test-utils/arbitraries";
import { advanceStatus } from "./advanceStatus";
import { STATUS_ORDER } from "./types";

describe("advanceStatus forward-only (P2)", () => {
  it("never lowers the status index and leaves the message unchanged on failure", () => {
    // **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 3.1**
    fc.assert(
      fc.property(
        arbMessage,
        fc.array(arbStatus, { maxLength: 20 }),
        fc.integer({ min: 0, max: 2_000_000 }),
        (start, nexts, now) => {
          let current = start;
          for (const next of nexts) {
            const before = structuredClone(current);
            const result = advanceStatus(current, next, now);
            // The input is never mutated.
            expect(current).toEqual(before);
            if (result.ok) {
              expect(STATUS_ORDER.indexOf(result.value.status)).toBeGreaterThan(
                STATUS_ORDER.indexOf(current.status),
              );
              expect(result.value.status).toBe(next);
              current = result.value;
            } else {
              expect(result.error).toBe("BAD_TRANSITION");
              expect(current).toEqual(before);
            }
          }
          expect(STATUS_ORDER.indexOf(current.status)).toBeGreaterThanOrEqual(
            STATUS_ORDER.indexOf(start.status),
          );
        },
      ),
      { numRuns: 100 },
    );
  });
});
