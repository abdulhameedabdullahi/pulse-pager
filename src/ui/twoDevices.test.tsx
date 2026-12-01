import { act, fireEvent, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeLink, seededRng } from "../test-utils/fakeTransport";
import { openTabDb } from "./tabDb";
import { renderApp } from "./testing";
import type { RenderAppResult } from "./testing";

/** Saves a name and the online flag, so the app skips first run. */
async function seedDevice(tabId: string, name: string): Promise<void> {
  const seed = await openTabDb(tabId);
  await seed.put("settings", { name: "device", value: name });
  await seed.put("settings", { name: "online", value: true });
  seed.close();
}

let devices: RenderAppResult[] = [];

beforeEach(() => {
  sessionStorage.clear();
  window.location.hash = "#/sent";
});

afterEach(() => {
  vi.useRealTimers();
  // Restore the clocks in the reverse order they were overridden.
  for (const device of [...devices].reverse()) device.cleanup();
  devices = [];
  window.location.hash = "";
});

function goTo(hash: string): void {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

describe("two devices", () => {
  it("carries an emergency and a routine alert from Clinic to On-call and back", async () => {
    await seedDevice("two-clinic", "Clinic");
    await seedDevice("two-oncall", "On-call");
    const link = createFakeLink({ rng: seededRng(7) });

    // Only the interval timers are faked: the apps' polling and ticking.
    // setTimeout stays real so fake-indexeddb can finish loading.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const clinic = await renderApp({ endpoint: link.a, tabId: "two-clinic" });
    const onCall = await renderApp({ endpoint: link.b, tabId: "two-oncall" });
    devices = [clinic, onCall];

    const clinicView = within(clinic.container);
    const onCallView = within(onCall.container);
    for (const device of devices) {
      for (let i = 0; i < 100 && !device.container.querySelector("nav"); i++) {
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
    }
    expect(clinicView.getByRole("navigation", { name: "Main" })).toBeTruthy();
    expect(onCallView.getByRole("navigation", { name: "Main" })).toBeTruthy();

    // One step of time: advance the clock and the timers, then deliver both ways.
    const settle = (): void => {
      for (let i = 0; i < 3; i++) {
        act(() => {
          onCall.clock.advance(1000);
          vi.advanceTimersByTime(1000);
          link.a.deliver();
          link.b.deliver();
        });
      }
    };

    const clinicStore = clinic.getStore();
    const onCallStore = onCall.getStore();
    if (!clinicStore || !onCallStore) throw new Error("Stores were not created");

    // Clinic goes offline and sends two alerts.
    act(() => {
      clinicStore.setAirplane(true);
    });
    expect(link.a.isOnline()).toBe(false);
    let emergencyId = "";
    let routineId = "";
    act(() => {
      const first = clinicStore.send({ to: "On-call", body: "Patient collapsed", priority: "emergency" });
      onCall.clock.advance(1000);
      const second = clinicStore.send({ to: "On-call", body: "Fridge needs a check", priority: "routine" });
      if (!first.ok || !second.ok) throw new Error("Send was rejected");
      emergencyId = first.id;
      routineId = second.id;
    });
    settle();

    goTo("#/sent");
    // Both the top strip and the Sent screen show the count.
    expect(clinicView.getAllByText("2 waiting for signal")).toHaveLength(2);
    expect(clinicView.getByText("OFFLINE")).toBeTruthy();
    for (const id of [emergencyId, routineId]) {
      const row = clinic.container.querySelector(`[data-message-id="${id}"]`) as HTMLElement;
      expect(within(row).getByText("Waiting for signal")).toBeTruthy();
    }
    expect(onCallStore.getSnapshot().state?.inbox).toHaveLength(0);

    // Clinic goes online. The alerts leave and arrive.
    act(() => {
      clinicStore.setAirplane(false);
    });
    settle();

    expect(clinicView.queryByText(/waiting for signal/)).toBeNull();
    for (const id of [emergencyId, routineId]) {
      const row = clinic.container.querySelector(`[data-message-id="${id}"]`) as HTMLElement;
      expect(within(row).getByText("Delivered")).toBeTruthy();
    }

    // On-call sees the emergency first, and the banner.
    goTo("#/inbox");
    const headings = onCallView.getAllByRole("heading").map((h) => h.textContent);
    const emergencyAt = headings.findIndex((t) => t?.includes("EMERGENCY"));
    const routineAt = headings.findIndex((t) => t?.includes("ROUTINE"));
    expect(emergencyAt).toBeGreaterThanOrEqual(0);
    expect(routineAt).toBeGreaterThan(emergencyAt);
    const rows = Array.from(onCall.container.querySelectorAll("[data-message-id]")).map((r) =>
      r.getAttribute("data-message-id"),
    );
    expect(rows).toEqual([emergencyId, routineId]);
    expect(onCallView.getByRole("alert").textContent).toContain("EMERGENCY from Clinic");
    expect(onCall.alerter.notified.map((m) => m.id)).toEqual([emergencyId]);

    // On-call opens the emergency and presses "Got it".
    fireEvent.click(onCallView.getByRole("button", { name: "Open" }));
    settle();
    expect(window.location.hash).toBe(`#/message/${emergencyId}`);
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    fireEvent.click(onCallView.getByRole("button", { name: "Got it" }));
    settle();
    expect(onCallView.getByText("You said: Got it")).toBeTruthy();

    // Clinic shows "Got it" for the emergency and "Delivered" for the routine.
    goTo("#/sent");
    const emergencyRow = clinic.container.querySelector(
      `[data-message-id="${emergencyId}"]`,
    ) as HTMLElement;
    const routineRow = clinic.container.querySelector(
      `[data-message-id="${routineId}"]`,
    ) as HTMLElement;
    expect(within(emergencyRow).getByText("Got it")).toBeTruthy();
    expect(within(routineRow).getByText("Delivered")).toBeTruthy();
  });
});
