import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbMessage } from "../test-utils/arbitraries";
import { receive } from "./receive";
import type { Message, ReceiveResult, Result } from "./types";

function unwrap(result: Result<ReceiveResult>): ReceiveResult {
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`);
  return result.value;
}

describe("receive", () => {
  it("P3: receiving the same message N times equals receiving it once", () => {
    // **Validates: Requirements 4.1, 4.2, 4.3**
    fc.assert(
      fc.property(
        arbMessage,
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 10 }),
        (message, now, n) => {
          const once = receive([], message, now);
          expect(once.ok).toBe(true);
          const onceValue = unwrap(once);
          expect(onceValue.duplicate).toBe(false);

          let inbox: readonly Message[] = [];
          for (let i = 0; i < n; i++) {
            const result = receive(inbox, message, now + i);
            expect(result.ok).toBe(true);
            const value = unwrap(result);
            expect(value.duplicate).toBe(i !== 0);
            inbox = value.inbox;
          }

          expect(inbox).toEqual(onceValue.inbox);
          expect(inbox.filter((m) => m.id === message.id)).toHaveLength(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
