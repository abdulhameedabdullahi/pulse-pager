import { describe, expect, it } from "vitest";
import { deliveredAt, isOverdue, nextReAlertAt, pinOverdue } from "./escalation";
import type { HistoryEntry, Message, Priority, Status } from "./types";

function msg(history: readonly HistoryEntry[]): Message {
  return {
    id: "m1",
    from: "Ana",
    to: "Ben",
    body: "Help",
    priority: "emergency",
    createdAt: 1000,
    status: "delivered",
    history,
  };
}

describe("deliveredAt", () => {
  it("returns null when there is no delivered entry", () => {
    const m = msg([
      { status: "queued", at: 1000 },
      { status: "sent", at: 2000 },
    ]);
    expect(deliveredAt(m)).toBeNull();
  });

  it("returns null for an empty history", () => {
    expect(deliveredAt(msg([]))).toBeNull();
  });

  it("returns the time of a single delivered entry", () => {
    const m = msg([
      { status: "queued", at: 1000 },
      { status: "delivered", at: 3000 },
    ]);
    expect(deliveredAt(m)).toBe(3000);
  });

  it("returns the later time when there are two delivered entries", () => {
    const later = msg([
      { status: "delivered", at: 3000 },
      { status: "delivered", at: 5000 },
    ]);
    const earlier = msg([
      { status: "delivered", at: 5000 },
      { status: "delivered", at: 3000 },
    ]);
    expect(deliveredAt(later)).toBe(5000);
    expect(deliveredAt(earlier)).toBe(5000);
  });

  it("ignores entries with other statuses, even if they are later", () => {
    const m = msg([
      { status: "sent", at: 2000 },
      { status: "delivered", at: 3000 },
      { status: "read", at: 9000 },
      { status: "acknowledged", at: 10000 },
    ]);
    expect(deliveredAt(m)).toBe(3000);
  });
});

describe("isOverdue", () => {
  const D = 3000;
  const T = 120_000;

  function make(
    status: Status,
    priority: Priority = "emergency",
    history: readonly HistoryEntry[] = [
      { status: "queued", at: 1000 },
      { status: "delivered", at: D },
    ],
  ): Message {
    return { ...msg(history), status, priority };
  }

  it("is overdue at the exact boundary", () => {
    expect(isOverdue(make("delivered"), D + T, T)).toBe(true);
  });

  it("is not overdue one millisecond below the boundary", () => {
    expect(isOverdue(make("delivered"), D + T - 1, T)).toBe(false);
  });

  it("is overdue when the status is read", () => {
    expect(isOverdue(make("read"), D + T, T)).toBe(true);
  });

  it.each(["sent", "queued", "acknowledged"] as const)(
    "is not overdue when the status is %s",
    (status) => {
      expect(isOverdue(make(status), D + T * 10, T)).toBe(false);
    },
  );

  it.each(["routine", "urgent"] as const)("is not overdue for %s priority", (priority) => {
    expect(isOverdue(make("delivered", priority), D + T * 10, T)).toBe(false);
  });

  it("is not overdue when the history has no delivered entry", () => {
    const m = make("delivered", "emergency", [{ status: "queued", at: 1000 }]);
    expect(isOverdue(m, 1_000_000_000, T)).toBe(false);
  });
});

describe("nextReAlertAt", () => {
  const D = 3000;
  const T = 120_000;
  const history: readonly HistoryEntry[] = [
    { status: "queued", at: 1000 },
    { status: "delivered", at: D },
  ];

  function make(
    status: Status = "delivered",
    priority: Priority = "emergency",
    h: readonly HistoryEntry[] = history,
  ): Message {
    return { ...msg(h), status, priority };
  }

  it("returns the first slot when 0 alerts were shown", () => {
    expect(nextReAlertAt(make(), 0, T)).toBe(D + T);
  });

  it("returns the last slot when 4 alerts were shown", () => {
    expect(nextReAlertAt(make(), 4, T)).toBe(D + T * 5);
  });

  it.each([5, 6, Infinity])("returns null when %s alerts were shown", (n) => {
    expect(nextReAlertAt(make(), n, T)).toBeNull();
  });

  it.each([-1, NaN])("treats %s as 0", (n) => {
    expect(nextReAlertAt(make(), n, T)).toBe(D + T);
  });

  it("rounds a fraction down", () => {
    expect(nextReAlertAt(make(), 1.5, T)).toBe(D + T * 2);
  });

  it.each(["routine", "urgent"] as const)("returns null for %s priority", (priority) => {
    expect(nextReAlertAt(make("delivered", priority), 0, T)).toBeNull();
  });

  it("returns null for an acknowledged message", () => {
    expect(nextReAlertAt(make("acknowledged"), 0, T)).toBeNull();
  });

  it("returns null when there is no delivered entry", () => {
    const m = make("delivered", "emergency", [{ status: "queued", at: 1000 }]);
    expect(nextReAlertAt(m, 0, T)).toBeNull();
  });
});

describe("pinOverdue", () => {
  const D = 3000;
  const T = 120_000;
  const NOW = D + T;

  function overdue(id: string): Message {
    return {
      ...msg([
        { status: "queued", at: 1000 },
        { status: "delivered", at: D },
      ]),
      id,
    };
  }

  function notOverdue(id: string): Message {
    return { ...overdue(id), priority: "routine" };
  }

  it("returns an empty list for an empty list", () => {
    expect(pinOverdue([], NOW, T)).toEqual([]);
  });

  it("keeps the order when no message is overdue", () => {
    const input = [notOverdue("a"), notOverdue("b"), notOverdue("c")];
    expect(pinOverdue(input, NOW, T).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps the order when all messages are overdue", () => {
    const input = [overdue("a"), overdue("b"), overdue("c")];
    expect(pinOverdue(input, NOW, T).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("puts overdue messages first and keeps the order inside each group", () => {
    const input = [notOverdue("a"), overdue("b"), notOverdue("c"), overdue("d")];
    expect(pinOverdue(input, NOW, T).map((m) => m.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("does not change the input array", () => {
    const input = [notOverdue("a"), overdue("b")];
    const copy = [...input];
    const result = pinOverdue(input, NOW, T);
    expect(input).toEqual(copy);
    expect(input.map((m) => m.id)).toEqual(["a", "b"]);
    expect(result).not.toBe(input);
  });
});
