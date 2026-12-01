import { cleanup, render } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, it, expect } from "vitest";
import { orderInbox } from "../../domain";
import type { Message, Priority } from "../../domain";
import { arbMessages } from "../../test-utils/arbitraries";
import type { Snapshot, Store } from "../store";
import { StoreContext } from "../useStore";
import { Inbox } from "./Inbox";

afterEach(cleanup);

/** A Store that only serves one snapshot. The Inbox reads nothing else. */
function staticStore(inbox: Message[]): Store {
  const snapshot: Snapshot = {
    phase: "ready",
    state: { device: "Clinic", online: true, outbox: [], sent: [], inbox, attempts: {}, nextAt: {} },
    banner: null,
    notice: null,
  };
  const noop = () => undefined;
  return {
    getSnapshot: () => snapshot,
    subscribe: () => noop,
    start: () => Promise.resolve(),
    finishFirstRun: () => ({ ok: true }),
    send: () => ({ ok: false, message: "" }),
    markRead: noop,
    acknowledge: noop,
    setAirplane: noop,
    openBanner: () => null,
    clearNotice: noop,
    dispose: noop,
  };
}

const HEADINGS: ReadonlyArray<readonly [Priority, string]> = [
  ["emergency", "EMERGENCY"],
  ["urgent", "URGENT"],
  ["routine", "ROUTINE"],
];

describe("Inbox properties", () => {
  it("U1: shows every message once, under the right heading, in order", () => {
    // Feature: pager-ui, Property 1: The inbox shows every message once, under the right heading, in order
    // **Validates: Requirements 13.1, 13.2, 13.3, 13.6**
    fc.assert(
      fc.property(arbMessages, (messages) => {
        const ordered = orderInbox(messages);
        if (!ordered.ok) throw new Error("orderInbox failed on valid messages");

        const expectedHeadings: string[] = [];
        const expectedRows: string[] = [];
        for (const [priority, label] of HEADINGS) {
          const group = ordered.value.filter((m) => m.priority === priority);
          if (group.length === 0) continue;
          expectedHeadings.push(label);
          expectedRows.push(...group.map((m) => m.id));
        }

        const { container, unmount } = render(
          <StoreContext.Provider value={staticStore(messages)}>
            <Inbox />
          </StoreContext.Provider>,
        );
        try {
          const headings = Array.from(container.querySelectorAll("h2")).map(
            (h) => h.textContent ?? "",
          );
          expect(headings).toEqual(expectedHeadings);

          // Rows in document order, with the heading each sits under.
          const rows = Array.from(container.querySelectorAll("[data-message-id]"));
          expect(rows.map((r) => r.getAttribute("data-message-id"))).toEqual(expectedRows);
          for (const row of rows) {
            const id = row.getAttribute("data-message-id");
            const message = messages.find((m) => m.id === id);
            const heading = row.closest("section")?.querySelector("h2")?.textContent;
            const label = HEADINGS.find(([p]) => p === message?.priority)?.[1];
            expect(heading).toBe(label);
          }
        } finally {
          unmount();
        }
      }),
    );
  });
});
