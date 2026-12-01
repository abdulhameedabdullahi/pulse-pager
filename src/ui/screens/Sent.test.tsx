import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Message, Status } from "../../domain";
import { openTabDb } from "../tabDb";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";

let app: RenderAppResult | undefined;
let counter = 0;

afterEach(() => {
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

function sentMessage(id: string, status: Status, createdAt: number): Message {
  return {
    id,
    from: "Clinic",
    to: "On-call",
    body: `Body of ${id}`,
    priority: "routine",
    createdAt,
    status,
    history: [{ status, at: createdAt }],
  };
}

interface Seed {
  outbox?: Message[];
  sent?: Message[];
}

/** Saves a device that is waiting for signal, with messages, then renders the app. */
async function openSent(seed: Seed = {}): Promise<RenderAppResult> {
  const tabId = `sent-${++counter}`;
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: "Clinic" });
  await db.put("settings", { name: "online", value: false });
  for (const [seq, m] of (seed.outbox ?? []).entries()) {
    await db.put("messages", { ...m, area: "outbox", seq });
  }
  for (const [seq, m] of (seed.sent ?? []).entries()) {
    await db.put("messages", { ...m, area: "sent", seq });
  }
  db.close();
  window.location.hash = "#/sent";
  app = await renderApp({ tabId });
  await screen.findByRole("navigation", { name: "Main" });
  return app;
}

function rowIds(): (string | null)[] {
  return Array.from(document.querySelectorAll("[data-message-id]")).map((el) =>
    el.getAttribute("data-message-id"),
  );
}

function statusOf(id: string): string {
  const row = document.querySelector(`[data-message-id="${id}"]`) as HTMLElement;
  return row.querySelector(".inbox__status")?.textContent ?? "";
}

describe("Sent", () => {
  it("shows the right word for each status", async () => {
    await openSent({
      outbox: [sentMessage("q", "queued", 10)],
      sent: [
        sentMessage("s", "sent", 20),
        sentMessage("d", "delivered", 30),
        sentMessage("r", "read", 40),
        sentMessage("a", "acknowledged", 50),
      ],
    });
    expect(statusOf("q")).toBe("Waiting for signal");
    expect(statusOf("s")).toBe("Sent");
    expect(statusOf("d")).toBe("Delivered");
    expect(statusOf("r")).toBe("Seen");
    expect(statusOf("a")).toBe("Got it");
  });

  it("lists outbox and sent messages together, newest first", async () => {
    await openSent({
      outbox: [sentMessage("q-new", "queued", 40), sentMessage("q-old", "queued", 10)],
      sent: [sentMessage("s-mid", "sent", 30), sentMessage("d-mid", "delivered", 20)],
    });
    expect(rowIds()).toEqual(["q-new", "s-mid", "d-mid", "q-old"]);
  });

  it("shows how many messages are waiting for signal", async () => {
    await openSent({
      outbox: [sentMessage("q1", "queued", 10), sentMessage("q2", "queued", 20)],
      sent: [sentMessage("s1", "sent", 30)],
    });
    const section = document.querySelector(".sent") as HTMLElement;
    expect(within(section).getByText("2 waiting for signal")).toBeTruthy();
  });

  it("hides the waiting count when nothing is queued", async () => {
    await openSent({ sent: [sentMessage("s1", "sent", 30)] });
    expect(document.querySelector(".sent__waiting")).toBeNull();
  });

  it('shows "Nothing sent yet." when empty', async () => {
    await openSent();
    expect(screen.getByText("Nothing sent yet.")).toBeTruthy();
    expect(rowIds()).toEqual([]);
  });

  it('never shows "Delivered" for a message that is only sent', async () => {
    await openSent({ sent: [sentMessage("s1", "sent", 30)] });
    const row = screen.getByRole("link", { name: /Body of s1/ });
    expect(within(row).getByText("Sent")).toBeTruthy();
    expect(screen.queryByText(/Delivered/)).toBeNull();
  });

  it("shows the notice after a send and clears it after leaving the screen", async () => {
    const a = await openSent();
    window.location.hash = "#/compose";
    const to = await screen.findByLabelText("To");
    fireEvent.change(to, { target: { value: "On-call" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(window.location.hash).toBe("#/sent");
    });
    await waitFor(() => {
      expect(document.querySelector(".sent__notice")).not.toBeNull();
    });
    const notice = document.querySelector(".sent__notice") as HTMLElement;
    expect(notice.textContent).toBe("Saved. Sent when you are back online.");
    expect(a.getStore()?.getSnapshot().notice).toBe("Saved. Sent when you are back online.");

    window.location.hash = "#/inbox";
    await waitFor(() => {
      expect(a.getStore()?.getSnapshot().notice).toBeNull();
    });
    window.location.hash = "#/sent";
    await screen.findByRole("heading", { name: "Sent" });
    expect(document.querySelector(".sent__notice")).toBeNull();
  });
});
