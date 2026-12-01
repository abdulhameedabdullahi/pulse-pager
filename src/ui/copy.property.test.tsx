import { cleanup, render } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, it, expect } from "vitest";
import type { Message, Status } from "../domain";
import { arbMessage, arbStatus } from "../test-utils/arbitraries";
import { statusWord } from "./copy";
import { Inbox } from "./screens/Inbox";
import { MessageDetail } from "./screens/MessageDetail";
import { Sent } from "./screens/Sent";
import type { Snapshot, Store } from "./store";
import { StoreContext } from "./useStore";

afterEach(cleanup);

const TABLE: Readonly<Record<Status, string>> = {
  queued: "Waiting for signal",
  sent: "Sent",
  delivered: "Delivered",
  read: "Seen",
  acknowledged: "Got it",
};

/** A Store that only serves one snapshot. */
function staticStore(parts: { inbox?: Message[]; sent?: Message[] }): Store {
  const snapshot: Snapshot = {
    phase: "ready",
    state: {
      device: "Clinic",
      online: true,
      outbox: [],
      sent: parts.sent ?? [],
      inbox: parts.inbox ?? [],
      attempts: {},
      nextAt: {},
    },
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

function shownText(
  store: Store,
  ui: React.ReactElement,
  selector: string,
): string | null {
  const { container, unmount } = render(
    <StoreContext.Provider value={store}>{ui}</StoreContext.Provider>,
  );
  try {
    return container.querySelector(selector)?.textContent ?? null;
  } finally {
    unmount();
  }
}

describe("Status word properties", () => {
  it("U2: the status word is always the right word for the status", () => {
    // Feature: pager-ui, Property 2: The status word is always the right word for the status
    // **Validates: Requirements 15.3, 7.5, 5.5**
    fc.assert(
      fc.property(arbStatus, arbMessage, (status, base) => {
        expect(statusWord(status)).toBe(TABLE[status]);

        const message: Message = { ...base, status };
        const expected = TABLE[status];

        const inboxWord = shownText(
          staticStore({ inbox: [message] }),
          <Inbox />,
          ".inbox__status",
        );
        expect(inboxWord).toBe(expected);

        const sentWord = shownText(
          staticStore({ sent: [message] }),
          <Sent />,
          ".inbox__status",
        );
        expect(sentWord).toBe(expected);

        const detailWord = shownText(
          staticStore({ inbox: [message] }),
          <MessageDetail id={message.id} />,
          ".detail__status",
        );
        expect(detailWord).toBe(expected);
      }),
    );
  });
});
