import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Event } from "../../sync";
import { openTabDb } from "../tabDb";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";
import { SIMULATION_NOTE } from "./Settings";

const dispatched: Event[] = [];

// Wrap the real runner so the test can see which events the screen causes.
vi.mock("../../transport/runner", async () => {
  const actual =
    await vi.importActual<typeof import("../../transport/runner")>("../../transport/runner");
  return {
    ...actual,
    createRunner: (...args: Parameters<typeof actual.createRunner>) => {
      const runner = actual.createRunner(...args);
      return {
        ...runner,
        dispatch(event: Event) {
          dispatched.push(event);
          runner.dispatch(event);
        },
      };
    },
  };
});

let app: RenderAppResult | undefined;
let counter = 0;

beforeEach(() => {
  dispatched.length = 0;
});

afterEach(() => {
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

async function openSettings(online: boolean, tabId?: string): Promise<RenderAppResult> {
  const id = tabId ?? `settings-${++counter}`;
  if (tabId === undefined) {
    const db = await openTabDb(id);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: online });
    db.close();
  }
  window.location.hash = "#/settings";
  app = await renderApp({ tabId: id });
  await screen.findByRole("switch", { name: /Airplane mode/ });
  return app;
}

function strip(): string {
  return screen.getByRole("status").textContent ?? "";
}

describe("Settings", () => {
  it("turning Airplane mode on dispatches WENT_OFFLINE, calls setOnline(false) and shows OFFLINE", async () => {
    const a = await openSettings(true);
    const spy = vi.spyOn(a.endpoint, "setOnline");
    expect(strip()).toContain("ONLINE");
    dispatched.length = 0;

    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));

    await waitFor(() => {
      expect(strip()).toContain("OFFLINE");
    });
    expect(dispatched).toContainEqual({ type: "WENT_OFFLINE" });
    expect(spy).toHaveBeenCalledWith(false);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("turning Airplane mode off dispatches WENT_ONLINE, calls setOnline(true) and shows ONLINE", async () => {
    const a = await openSettings(false);
    const spy = vi.spyOn(a.endpoint, "setOnline");
    expect(strip()).toContain("OFFLINE");
    dispatched.length = 0;

    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));

    await waitFor(() => {
      expect(strip()).toContain("ONLINE");
    });
    expect(strip()).not.toContain("OFFLINE");
    expect(dispatched.some((e) => e.type === "WENT_ONLINE")).toBe(true);
    expect(spy).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("restores the switch and the strip from the saved setting after a reload", async () => {
    const tabId = `settings-reload-${++counter}`;
    const db = await openTabDb(tabId);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: true });
    db.close();

    await openSettings(true, tabId);
    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));
    await waitFor(() => {
      expect(strip()).toContain("OFFLINE");
    });
    // Give the save time to finish before the tab closes.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    app?.cleanup();
    app = undefined;

    await openSettings(true, tabId);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("true");
    expect(strip()).toContain("OFFLINE");
  });

  it("gives the switch the switch role and a name", async () => {
    await openSettings(true);
    const sw = screen.getByRole("switch", { name: /^Airplane mode/ });
    expect(sw.getAttribute("role")).toBe("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
  });

  it("shows the simulation note", async () => {
    await openSettings(true);
    expect(screen.getByText(SIMULATION_NOTE)).toBeTruthy();
  });
});
