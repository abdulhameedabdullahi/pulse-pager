import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message, Status } from "../../domain";
import { formatTime } from "../clock";
import { openTabDb } from "../tabDb";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";

let app: RenderAppResult | undefined;
let counter = 0;

afterEach(() => {
  vi.restoreAllMocks();
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

const ORDER: Status[] = ["queued", "sent", "delivered", "read", "acknowledged"];

function makeMessage(id: string, status: Status): Message {
  const upTo = ORDER.slice(0, ORDER.indexOf(status) + 1);
  return {
    id,
    from: "Ward",
    to: "Clinic",
    body: `Body of ${id}`,
    priority: "urgent",
    createdAt: 1000,
    status,
    history: upTo.map((s, i) => ({ status: s, at: 1_700_000_000_000 + i * 60_000 })),
  };
}

async function openDetail(
  area: "inbox" | "outbox" | "sent",
  message: Message | null,
  id = message?.id ?? "missing",
): Promise<RenderAppResult> {
  const tabId = `detail-${++counter}`;
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: "Clinic" });
  await db.put("settings", { name: "online", value: true });
  if (message) await db.put("messages", { ...message, area, seq: 0 });
  db.close();
  window.location.hash = `#/message/${id}`;
  app = await renderApp({ tabId });
  await screen.findByRole("navigation", { name: "Main" });
  return app;
}

describe("MessageDetail", () => {
  it("dispatches USER_READ once for a delivered inbox message, also after a re-render", async () => {
    const tabId = `detail-${++counter}`;
    const db = await openTabDb(tabId);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: true });
    await db.put("messages", { ...makeMessage("m1", "delivered"), area: "inbox", seq: 0 });
    db.close();
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId });
    await screen.findByRole("navigation", { name: "Main" });

    const store = app.getStore()!;
    const markRead = vi.spyOn(store, "markRead");
    act(() => {
      window.location.hash = "#/message/m1";
    });
    await screen.findByText("Body of m1");
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(markRead).toHaveBeenCalledWith("m1");
    await vi.waitFor(() => {
      expect(store.getSnapshot().state?.inbox[0]?.status).toBe("read");
    });

    // Re-render with a changed snapshot.
    act(() => store.setAirplane(true));
    act(() => store.setAirplane(false));
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(
      store.getSnapshot().state?.inbox[0]?.history.filter((h) => h.status === "read"),
    ).toHaveLength(1);
  });

  it("does not dispatch USER_READ for a read or acknowledged message", async () => {
    for (const status of ["read", "acknowledged"] as const) {
      const id = `m-${status}`;
      await openDetail("inbox", makeMessage(id, status));
      const store = app!.getStore()!;
      const before = store.getSnapshot().state?.inbox[0]?.history.length;
      await screen.findByText(`Body of ${id}`);
      expect(store.getSnapshot().state?.inbox[0]?.history.length).toBe(before);
      expect(
        store.getSnapshot().state?.inbox[0]?.history.filter((h) => h.status === "read"),
      ).toHaveLength(1);
      app!.cleanup();
      app = undefined;
    }
  });

  it('"Got it" dispatches USER_ACK and is replaced by "You said: Got it"', async () => {
    await openDetail("inbox", makeMessage("m1", "delivered"));
    const store = app!.getStore()!;
    const acknowledge = vi.spyOn(store, "acknowledge");
    fireEvent.click(await screen.findByRole("button", { name: "Got it" }));
    expect(acknowledge).toHaveBeenCalledTimes(1);
    expect(acknowledge).toHaveBeenCalledWith("m1");
    expect(await screen.findByText("You said: Got it")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
    expect(store.getSnapshot().state?.inbox[0]?.status).toBe("acknowledged");
  });

  it("shows no button on an outbox or sent message", async () => {
    await openDetail("outbox", makeMessage("o1", "queued"));
    await screen.findByText("Body of o1");
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
    app!.cleanup();
    app = undefined;

    await openDetail("sent", makeMessage("s1", "sent"));
    await screen.findByText("Body of s1");
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
  });

  it("lists each status word with a time in the history", async () => {
    await openDetail("sent", makeMessage("s1", "delivered"));
    await screen.findByText("Body of s1");
    const items = Array.from(document.querySelectorAll(".detail__history li"));
    expect(items.map((li) => li.querySelector(".detail__history-status")?.textContent)).toEqual([
      "Waiting for signal",
      "Sent",
      "Delivered",
    ]);
    items.forEach((li, i) => {
      const time = li.querySelector(".detail__history-time")?.textContent;
      expect(time).toBeTruthy();
      expect(time).toBe(formatTime(1_700_000_000_000 + i * 60_000));
    });
  });

  it("shows the not-found text and a link to the inbox for an unknown id", async () => {
    await openDetail("inbox", null, "nope");
    expect(await screen.findByText("We could not find that message.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Back to inbox" });
    expect(link.getAttribute("href")).toBe("#/inbox");
  });
});
