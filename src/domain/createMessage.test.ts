import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  arbBadBody,
  arbBadPriority,
  arbBody,
  arbPriority,
} from "../test-utils/arbitraries";
import { createMessage } from "./createMessage";

describe("createMessage body rule (P1)", () => {
  it("rejects empty or too-long bodies and stores the trimmed body otherwise", () => {
    // **Validates: Requirements 1.1, 1.2, 1.3, 1.5, 1.6**
    fc.assert(
      fc.property(arbBody, arbPriority, (body, priority) => {
        const result = createMessage(
          { from: "a", to: "b", body, priority },
          "id-1",
          1000,
        );
        const trimmed = body.trim();
        if (trimmed.length === 0) {
          expect(result).toEqual({ ok: false, error: "EMPTY_BODY" });
        } else if (trimmed.length > 140) {
          expect(result).toEqual({ ok: false, error: "BODY_TOO_LONG" });
        } else {
          expect(result.ok).toBe(true);
          if (result.ok) expect(result.value.body).toBe(body.trim());
        }
      }),
      { numRuns: 100 },
    );
  });

  it("P1b: reports the first failing rule when several fail", () => {
    // **Validates: Requirements 1.5, 1.6**
    fc.assert(
      fc.property(arbBadPriority, arbBadBody, (priority, body) => {
        const result = createMessage(
          { from: "a", to: "b", body, priority },
          "id-1",
          1000,
        );
        expect(result).toEqual({ ok: false, error: "BAD_PRIORITY" });
      }),
      { numRuns: 100 },
    );

    fc.assert(
      fc.property(arbPriority, arbBadBody, (priority, body) => {
        const result = createMessage(
          { from: "a", to: "b", body, priority },
          "id-1",
          1000,
        );
        const expected =
          body.trim().length === 0 ? "EMPTY_BODY" : "BODY_TOO_LONG";
        expect(result).toEqual({ ok: false, error: expected });
      }),
      { numRuns: 100 },
    );
  });
});
