import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbMessages } from "../test-utils/arbitraries";
import { drainOrder, orderInbox } from "./ordering";
import { PRIORITY_RANK } from "./types";
import type { Message, Result } from "./types";

function unwrap(r: Result<readonly Message[]>): readonly Message[] {
  if (!r.ok) throw new Error(`unexpected error: ${r.error}`);
  return r.value;
}

/** True when `a` may directly precede `b`. `dir` is 1 for oldest first, -1 for newest first. */
function inOrder(a: Message, b: Message, dir: 1 | -1): boolean {
  const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (rank !== 0) return rank < 0;
  const time = (a.createdAt - b.createdAt) * dir;
  if (time !== 0) return time < 0;
  return a.id < b.id;
}

function isPermutation(
  input: readonly Message[],
  output: readonly Message[],
): boolean {
  if (input.length !== output.length) return false;
  const ids = (ms: readonly Message[]) => ms.map((m) => m.id).sort();
  return JSON.stringify(ids(input)) === JSON.stringify(ids(output));
}

describe("orderInbox", () => {
  it("P4: output is sorted by rank, newest first, then id, and is a permutation of the input", () => {
    // **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
    fc.assert(
      fc.property(arbMessages, (messages) => {
        const out = unwrap(orderInbox(messages));
        expect(isPermutation(messages, out)).toBe(true);
        for (let i = 1; i < out.length; i++) {
          expect(inOrder(out[i - 1] as Message, out[i] as Message, -1)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("puts emergency before urgent before routine, newest first", () => {
    const base = { from: "a", to: "b", body: "x", status: "queued" as const, history: [] };
    const input: Message[] = [
      { ...base, id: "1", priority: "routine", createdAt: 9 },
      { ...base, id: "2", priority: "urgent", createdAt: 1 },
      { ...base, id: "3", priority: "emergency", createdAt: 1 },
      { ...base, id: "4", priority: "emergency", createdAt: 5 },
    ];
    expect(unwrap(orderInbox(input)).map((m) => m.id)).toEqual(["4", "3", "2", "1"]);
  });
});

describe("drainOrder", () => {
  it("P5: output is sorted by rank, oldest first, then id, and is a permutation of the input", () => {
    // **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
    fc.assert(
      fc.property(arbMessages, (messages) => {
        const out = unwrap(drainOrder(messages));
        expect(isPermutation(messages, out)).toBe(true);
        for (let i = 1; i < out.length; i++) {
          expect(inOrder(out[i - 1] as Message, out[i] as Message, 1)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});
