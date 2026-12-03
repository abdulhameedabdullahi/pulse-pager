import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  arbAnyMessage,
  arbEmergencyDelivered,
  arbMessageWithPriority,
  arbTime,
  arbTimeout,
} from "../test-utils/escalationArbitraries";
import { MAX_RE_ALERTS, isOverdue, nextReAlertAt, pinOverdue } from "./escalation";

describe("isOverdue properties", () => {
  it("X1: routine and urgent messages are never overdue", () => {
    // **Validates: Requirements 2.5**
    const arbNonEmergency = fc
      .constantFrom("routine" as const, "urgent" as const)
      .chain(arbMessageWithPriority);
    fc.assert(
      fc.property(arbNonEmergency, arbTime, arbTimeout, (m, now, timeoutMs) => {
        expect(isOverdue(m, now, timeoutMs)).toBe(false);
      }),
    );
  });

  it("X2: acknowledged messages are never overdue", () => {
    // **Validates: Requirements 2.4, 3.2**
    const arbAcknowledged = arbAnyMessage.filter((m) => m.status === "acknowledged");
    fc.assert(
      fc.property(arbAcknowledged, arbTime, arbTimeout, (m, now, timeoutMs) => {
        expect(isOverdue(m, now, timeoutMs)).toBe(false);
      }),
    );
  });

  it("X3: an emergency becomes overdue exactly at delivered time plus timeout", () => {
    // **Validates: Requirements 2.2, 2.3**
    const arbCase = fc
      .tuple(arbTime, arbTimeout)
      .chain(([d, timeoutMs]) =>
        fc.tuple(arbEmergencyDelivered(d), fc.constant(d), fc.constant(timeoutMs)),
      );
    fc.assert(
      fc.property(arbCase, fc.nat({ max: 10_000_000 }), ([m, d, timeoutMs], offset) => {
        const boundary = d + timeoutMs;
        expect(isOverdue(m, boundary - 1 - offset, timeoutMs)).toBe(false);
        expect(isOverdue(m, boundary + offset, timeoutMs)).toBe(true);
      }),
    );
  });

  it("X4: once overdue, a message stays overdue at every later time", () => {
    // **Validates: Requirements 3.1**
    const arbDelivered = arbTime.chain((d) => arbEmergencyDelivered(d));
    const arbMessage = fc.oneof(arbDelivered, arbAnyMessage);
    fc.assert(
      fc.property(
        arbMessage,
        arbTimeout,
        arbTime,
        fc.nat({ max: 10_000_000 }),
        fc.boolean(),
        (m, timeoutMs, t1, gap, nearDelivery) => {
          const delivered = m.history.find((e) => e.status === "delivered");
          const start = nearDelivery && delivered ? delivered.at + timeoutMs - 5 + (t1 % 10) : t1;
          const t2 = start + gap;
          if (isOverdue(m, start, timeoutMs)) {
            expect(isOverdue(m, t2, timeoutMs)).toBe(true);
          }
        },
      ),
    );
  });
});

describe("nextReAlertAt properties", () => {
  it("X5: re-alerts follow a fixed schedule and stop at the maximum or on acknowledgement", () => {
    // **Validates: Requirements 4.2, 4.3, 4.5, 4.7**
    const arbCase = fc
      .tuple(arbTime, arbTimeout)
      .chain(([d, timeoutMs]) =>
        fc.tuple(arbEmergencyDelivered(d), fc.constant(d), fc.constant(timeoutMs)),
      );
    fc.assert(
      fc.property(
        arbCase,
        fc.nat({ max: 1000 }),
        fc.integer({ min: -1_000_000, max: -1 }),
        ([m, d, timeoutMs], j, negative) => {
          let previous: number | null = null;
          for (let k = 0; k < MAX_RE_ALERTS; k++) {
            const at = nextReAlertAt(m, k, timeoutMs);
            expect(at).toBe(d + timeoutMs * (k + 1));
            if (previous !== null && at !== null) {
              expect(at).toBeGreaterThan(previous);
              expect(at - previous).toBe(timeoutMs);
            }
            previous = at;
          }
          expect(nextReAlertAt(m, MAX_RE_ALERTS + j, timeoutMs)).toBeNull();

          // Below 0 is the same as 0.
          expect(nextReAlertAt(m, negative, timeoutMs)).toBe(nextReAlertAt(m, 0, timeoutMs));

          // After acknowledgement there is never another re-alert.
          const acknowledged = {
            ...m,
            status: "acknowledged" as const,
            history: [...m.history, { status: "acknowledged" as const, at: d + timeoutMs }],
          };
          for (let k = 0; k <= MAX_RE_ALERTS + 1; k++) {
            expect(nextReAlertAt(acknowledged, k, timeoutMs)).toBeNull();
          }
          expect(nextReAlertAt(acknowledged, negative, timeoutMs)).toBeNull();
        },
      ),
    );
  });
});

describe("pinOverdue properties", () => {
  it("X6: overdue messages come first, both groups keep their order, input is unchanged", () => {
    // **Validates: Requirements 5.2, 5.3, 5.4, 5.5**
    // Delivered times sit around `now` so that both groups are common.
    const arbCase = fc
      .tuple(fc.integer({ min: 100_000_000, max: 900_000_000_000 }), arbTimeout)
      .chain(([now, timeoutMs]) => {
        const arbNearDelivered = fc
          .integer({ min: now - 2 * timeoutMs, max: now })
          .chain((d) => arbEmergencyDelivered(d));
        return fc.tuple(
          fc.array(fc.oneof(arbNearDelivered, arbAnyMessage), { maxLength: 20 }),
          fc.constant(now),
          fc.constant(timeoutMs),
        );
      });
    fc.assert(
      fc.property(arbCase, ([list, now, timeoutMs]) => {
        const snapshot = [...list];
        const result = pinOverdue(list, now, timeoutMs);

        // Input is not changed.
        expect(list).toHaveLength(snapshot.length);
        list.forEach((m, i) => expect(m).toBe(snapshot[i]));
        expect(result).not.toBe(list);

        // Same elements (same objects, same counts).
        expect(result).toHaveLength(list.length);
        const counts = new Map<unknown, number>();
        for (const m of list) counts.set(m, (counts.get(m) ?? 0) + 1);
        for (const m of result) counts.set(m, (counts.get(m) ?? 0) - 1);
        for (const n of counts.values()) expect(n).toBe(0);

        // Every overdue message comes before every other message.
        const flags = result.map((m) => isOverdue(m, now, timeoutMs));
        const firstOther = flags.indexOf(false);
        if (firstOther !== -1) expect(flags.slice(firstOther).some(Boolean)).toBe(false);

        // Order inside each group is the same as in the input.
        const overdueIn = list.filter((m) => isOverdue(m, now, timeoutMs));
        const othersIn = list.filter((m) => !isOverdue(m, now, timeoutMs));
        const overdueOut = result.filter((m) => isOverdue(m, now, timeoutMs));
        const othersOut = result.filter((m) => !isOverdue(m, now, timeoutMs));
        overdueOut.forEach((m, i) => expect(m).toBe(overdueIn[i]));
        othersOut.forEach((m, i) => expect(m).toBe(othersIn[i]));
      }),
    );
  });
});