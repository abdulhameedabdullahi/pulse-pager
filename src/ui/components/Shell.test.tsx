import { readFileSync } from "node:fs";
import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Message } from "../../domain";
import { waitingText } from "../copy";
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

function message(id: string, status: Message["status"]): Message {
  return {
    id,
    from: "Clinic",
    to: "Ward",
    body: "Hello",
    priority: "routine",
    createdAt: 1,
    status,
    history: [{ status, at: 1 }],
  };
}

interface Seed {
  online: boolean;
  outbox?: Message[];
  sent?: Message[];
  inbox?: Message[];
}

/** Saves a device into a tab database, then renders the app on it. */
async function openReady(seed: Seed, hash = "#/inbox"): Promise<RenderAppResult> {
  const tabId = `shell-${++counter}`;
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: "Clinic" });
  await db.put("settings", { name: "online", value: seed.online });
  const areas = [
    ["outbox", seed.outbox],
    ["sent", seed.sent],
    ["inbox", seed.inbox],
  ] as const;
  for (const [area, list] of areas) {
    for (const [seq, m] of (list ?? []).entries()) {
      await db.put("messages", { ...m, area, seq });
    }
  }
  db.close();
  window.location.hash = hash;
  app = await renderApp({ tabId });
  await screen.findByRole("navigation", { name: "Main" });
  return app;
}

function currentLinks(): string[] {
  return screen
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "page")
    .map((a) => a.textContent ?? "");
}

describe("TopStrip", () => {
  it("shows the device name, ONLINE and no waiting text when nothing is queued", async () => {
    await openReady({ online: true });
    const strip = screen.getByRole("status");
    expect(strip.textContent).toContain("Clinic");
    expect(strip.textContent).toContain("ONLINE");
    expect(strip.textContent).not.toContain("OFFLINE");
    expect(strip.textContent).not.toContain("waiting");
  });

  it("shows OFFLINE and the waiting text when messages are queued", async () => {
    await openReady({
      online: false,
      outbox: [message("a", "queued"), message("b", "queued")],
      sent: [message("c", "queued"), message("d", "sent")],
    });
    const strip = screen.getByRole("status");
    expect(strip.textContent).toContain("OFFLINE");
    expect(strip.textContent).toContain(waitingText(3));
  });

  it("hides the waiting text when offline with nothing queued", async () => {
    await openReady({ online: false, sent: [message("d", "sent")] });
    const strip = screen.getByRole("status");
    expect(strip.textContent).toContain("OFFLINE");
    expect(strip.textContent).not.toContain("waiting");
  });

  it("follows the airplane switch", async () => {
    const ready = await openReady({ online: true });
    act(() => ready.getStore()?.setAirplane(true));
    expect(screen.getByRole("status").textContent).toContain("OFFLINE");
    act(() => ready.getStore()?.setAirplane(false));
    expect(screen.getByRole("status").textContent).toContain("ONLINE");
  });
});

describe("Nav", () => {
  it.each([
    ["#/inbox", "Inbox"],
    ["#/compose", "Compose"],
    ["#/sent", "Sent"],
    ["#/settings", "Settings"],
  ])("marks only one item for %s", async (hash, label) => {
    await openReady({ online: true }, hash);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(currentLinks()).toEqual([label]);
  });

  it("marks Inbox for a message that is in the inbox", async () => {
    await openReady({ online: true, inbox: [message("in-1", "delivered")] }, "#/message/in-1");
    expect(currentLinks()).toEqual(["Inbox"]);
  });

  it.each([
    ["outbox", "out-1"],
    ["sent", "sent-1"],
  ] as const)("marks Sent for a message that is in the %s", async (area, id) => {
    await openReady(
      { online: false, [area]: [message(id, area === "outbox" ? "queued" : "sent")] },
      `#/message/${id}`,
    );
    expect(currentLinks()).toEqual(["Sent"]);
  });

  it("marks no item for an unknown message", async () => {
    await openReady({ online: true }, "#/message/missing");
    expect(currentLinks()).toEqual([]);
  });
});

describe("app.css", () => {
  it("switches the nav layout at min-width: 900px", () => {
    const css = readFileSync("src/ui/styles/app.css", "utf8");
    const start = css.indexOf("@media (min-width: 900px)");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start);
    expect(block).toMatch(/\.nav\s*\{[^}]*position:\s*static/);
    expect(block).toMatch(/\.nav__list\s*\{[^}]*flex-direction:\s*column/);
    // The base nav is a bottom bar.
    expect(css.slice(0, start)).toMatch(/\.nav\s*\{[^}]*position:\s*sticky/);
  });
});
