import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";

let app: RenderAppResult | undefined;

afterEach(() => {
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

async function openFirstRun(): Promise<void> {
  app = await renderApp();
  await screen.findByLabelText("Device name");
}

describe("FirstRun", () => {
  it("shows the fixed lines and a Continue button", async () => {
    await openFirstRun();
    expect(screen.getByText("Pulse is not a replacement for emergency services.")).toBeTruthy();
    expect(screen.getByText("This demo link works between tabs on one device.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
  });

  it.each([
    ["   ", "Write a name first."],
    ["a".repeat(21), "Names can be up to 20 characters."],
  ])("rejects %j", async (value, message) => {
    await openFirstRun();
    fireEvent.change(screen.getByLabelText("Device name"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(app?.getStore()?.getSnapshot().phase).toBe("first-run");
    expect(await app?.db.getAll("settings")).toEqual([]);
    expect(await app?.db.getAll("messages")).toEqual([]);
  });

  it("saves the trimmed name and goes to the inbox", async () => {
    await openFirstRun();
    fireEvent.change(screen.getByLabelText("Device name"), { target: { value: "  Clinic  " } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.queryByLabelText("Device name")).toBeNull();
    });
    const snapshot = app?.getStore()?.getSnapshot();
    expect(snapshot?.phase).toBe("ready");
    expect(snapshot?.state?.device).toBe("Clinic");
    expect(snapshot?.state?.online).toBe(true);
    expect(window.location.hash).toBe("#/inbox");
    expect(screen.getByRole("heading", { name: "Inbox" })).toBeTruthy();
  });

  it("does not show first run again after a reload", async () => {
    app = await renderApp({ tabId: "first-run-reload" });
    fireEvent.change(await screen.findByLabelText("Device name"), { target: { value: " Clinic " } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Inbox" });
    await waitFor(async () => {
      expect((await app?.db.getAll("settings"))?.length).toBe(2);
    });
    app.cleanup();
    app = undefined;

    app = await renderApp({ tabId: "first-run-reload" });
    await screen.findByRole("heading", { name: "Inbox" });
    expect(screen.queryByLabelText("Device name")).toBeNull();
    const state = app.getStore()?.getSnapshot().state;
    expect(state?.device).toBe("Clinic");
    expect(state?.online).toBe(true);
  });
});
