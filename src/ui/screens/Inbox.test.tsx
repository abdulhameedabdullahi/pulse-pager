import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Message, Priority } from "../../domain";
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

function inboxMessage(
  id: string,
  priority: Priority,
  createdAt: number,
  body = `Body of ${id}`,
): Message {
  return {
    id,
    from: "Ward",
    to: "Clinic",
    body,
    priority,
    createdAt,
    status: "delivered",
    history: [{ status: "delivered", at: createdAt }],
  };
}

/** Saves a device with an inbox into a tab database, then renders the app on it. */
async function openInbox(inbox: Message[]): Promise<RenderAppResult> {
  const tabId = `inbox-${++counter}`;
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: "Clinic" });
  await db.put("settings", { name: "online", value: true });
  for (const [seq, m] of inbox.entries()) {
    await db.put("messages", { ...m, area: "inbox", seq });
  }
  db.close();
  window.location.hash = "#/inbox";
  app = await renderApp({ tabId });
  await screen.findByRole("navigation", { name: "Main" });
  return app;
}

function groupHeadings(): string[] {
  return screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent ?? "");
}

describe("Inbox", () => {
  it("groups EMERGENCY, URGENT, ROUTINE in order, newest first inside each group", async () => {
    await openInbox([
      inboxMessage("r-old", "routine", 10),
      inboxMessage("u-old", "urgent", 20),
      inboxMessage("e-old", "emergency", 30),
      inboxMessage("r-new", "routine", 40),
      inboxMessage("u-new", "urgent", 50),
      inboxMessage("e-new", "emergency", 60),
    ]);
    expect(groupHeadings()).toEqual(["EMERGENCY", "URGENT", "ROUTINE"]);
    const rows = Array.from(document.querySelectorAll("[data-message-id]")).map((el) =>
      el.getAttribute("data-message-id"),
    );
    expect(rows).toEqual(["e-new", "e-old", "u-new", "u-old", "r-new", "r-old"]);
  });

  it("hides the heading of an empty group", async () => {
    await openInbox([
      inboxMessage("e-1", "emergency", 10),
      inboxMessage("r-1", "routine", 20),
    ]);
    expect(groupHeadings()).toEqual(["EMERGENCY", "ROUTINE"]);
  });

  it("shows each message exactly once", async () => {
    await openInbox([
      inboxMessage("a", "urgent", 10),
      inboxMessage("b", "urgent", 20),
      inboxMessage("c", "routine", 30),
    ]);
    expect(screen.getAllByRole("link", { name: /Body of/ })).toHaveLength(3);
  });

  it('shows "No alerts yet." and no group headings when empty', async () => {
    await openInbox([]);
    expect(screen.getByText("No alerts yet.")).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
  });

  it("shows a body of exactly 60 characters in full", async () => {
    const body = "a".repeat(60);
    await openInbox([inboxMessage("m1", "routine", 10, body)]);
    expect(screen.getByText(body)).toBeTruthy();
  });

  it('cuts a body longer than 60 characters and adds "…"', async () => {
    const body = "a".repeat(60) + "TAIL";
    await openInbox([inboxMessage("m1", "routine", 10, body)]);
    expect(screen.getByText("a".repeat(60) + "…")).toBeTruthy();
    expect(screen.queryByText(/TAIL/)).toBeNull();
  });

  it("shows sender, time and status word on the row", async () => {
    await openInbox([inboxMessage("m1", "routine", 10)]);
    const row = screen.getByRole("link", { name: /Body of m1/ });
    expect(row.textContent).toContain("Ward");
    expect(row.textContent).toContain("Delivered");
    expect(row.querySelector(".inbox__time")?.textContent).toBeTruthy();
  });

  it("links each row to its message", async () => {
    await openInbox([inboxMessage("msg-42", "urgent", 10)]);
    const link = screen.getByRole("link", { name: /Body of msg-42/ });
    expect(link.getAttribute("href")).toBe("#/message/msg-42");
  });

  it("shows the emergency icon, the word and the colour class", async () => {
    await openInbox([inboxMessage("e-1", "emergency", 10)]);
    const heading = screen.getByRole("heading", { level: 2, name: "EMERGENCY" });
    const marker = heading.querySelector(".priority-marker--emergency");
    expect(marker).not.toBeNull();
    expect(marker?.classList.contains("text-alert")).toBe(true);
    const icon = marker?.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(within(heading).getByText("EMERGENCY")).toBeTruthy();
  });

  it("shows the urgent icon and word, and the routine word, without the alert colour", async () => {
    await openInbox([inboxMessage("u-1", "urgent", 10), inboxMessage("r-1", "routine", 20)]);
    const urgent = screen.getByRole("heading", { level: 2, name: "URGENT" });
    expect(urgent.querySelector("svg")).not.toBeNull();
    expect(urgent.querySelector(".text-alert")).toBeNull();
    const routine = screen.getByRole("heading", { level: 2, name: "ROUTINE" });
    expect(within(routine).getByText("ROUTINE")).toBeTruthy();
    expect(routine.querySelector(".text-alert")).toBeNull();
  });

  it("uses different icon shapes for emergency and urgent", async () => {
    await openInbox([inboxMessage("e-1", "emergency", 10), inboxMessage("u-1", "urgent", 20)]);
    const shape = (name: string) =>
      screen
        .getByRole("heading", { level: 2, name })
        .querySelector("svg")
        ?.innerHTML.replace(/\s+/g, " ");
    expect(shape("EMERGENCY")).not.toBe(shape("URGENT"));
  });
});
